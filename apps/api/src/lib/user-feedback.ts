// 피드백: 사용자가 Lefa에 보내는 오류 · 의견 · 요청과 그 답변 · 처리 상태. 3D 핀 피드백(lib/feedback, Studio › Feedback)과는 다른 것.
// 여기 함수는 쓰는 사람 id를 인자로 받는다 — 누구인지는 actions · loaders가 확인한다.
// 사용자는 자기 것만 본다. 내부 메모(is_internal)는 운영자에게만. 첨부는 비공개 (media/ 밖에 두고 routes/feedback-file로만 내보낸다)
import { createHash, randomUUID } from 'node:crypto';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { feedbackAttachments, feedbackComments, feedbackReferences, feedbacks, feedbackStatusHistory, notifications } from '@lefa/db';
import { db } from './db';
import { imageSize } from './image';
import { dayKey } from './analytics-normalize';
import { ipBucket } from './client-ip';
import { rateLimited, refundHit, requestIp, SLOW_DOWN } from './limits';
import { audit } from './moderation';
import { put, remove } from './storage';
import { stripImageMetadata } from './strip-meta';
import { stripVideoMetadata } from './strip-video';
import {
  browserOf, categoryForPath, cleanLink, cleanStage, maskIds, FEEDBACK_CATEGORIES, FEEDBACK_LIMITS as L, FEEDBACK_OPEN, FEEDBACK_PRIORITIES, FEEDBACK_STATUSES, FEEDBACK_TYPES, receiptNo, receiptPrefix, redactLog, safePage, titleFrom,
  type FeedbackCategory, type FeedbackCommentKind, type FeedbackContext, type FeedbackPriority, type FeedbackStatus, type FeedbackType,
} from './user-feedback-config';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: unknown): s is string => typeof s === 'string' && UUID.test(s);
type Fail = { error: string; field?: string; code?: 'daily_limit' | 'gone' };
export type CreateResult = { ok: true; id: string; receipt: string } | Fail;
export type FeedbackActionResult = { ok: true } | Fail;

const str = (form: FormData, k: string) => { const v = form.get(k); return typeof v === 'string' ? v : ''; };

// ── 첨부
type Checked = { name: string; mime: string; ext: string; bytes: Buffer };
/** 확장자 · 브라우저가 말한 형식은 믿지 않고 내용으로 본다. 위치 · 기기 정보는 지운다 */
async function checkFiles(form: FormData): Promise<{ files: Checked[] } | Fail> {
  const given = form.getAll('file').filter((f): f is File => f instanceof File && f.size > 0);
  if (given.length > L.filesPerSend) return { error: 'You can attach up to 5 files at a time.', field: 'files' };
  if (given.reduce((n, f) => n + f.size, 0) > L.sendMaxBytes) return { error: 'Attachments can add up to 100 MB at a time.', field: 'files' };
  const files: Checked[] = [];
  for (const f of given) {
    const name = (f.name || 'file').replace(/[\u0000-\u001f/\\]+/g, '_').slice(-120);
    if (f.size > L.videoMaxBytes) return { error: 'A video can be up to 100 MB.', field: 'files' };
    const bytes = Buffer.from(await f.arrayBuffer());
    const image = imageSize(bytes);
    if (image?.width && image.height) {
      if (bytes.length > L.imageMaxBytes) return { error: 'An image can be up to 20 MB.', field: 'files' };
      const clean = stripImageMetadata(bytes, image.mime);
      if (!clean) return { error: 'Attach images (JPEG, PNG, WebP, GIF) or videos (MP4, MOV, WebM) only.', field: 'files' };
      files.push({ name, mime: image.mime, ext: image.ext, bytes: clean });
      continue;
    }
    const mp4 = bytes.subarray(4, 8).toString('latin1') === 'ftyp';
    const webm = bytes.length >= 4 && bytes.readUInt32BE(0) === 0x1a45dfa3;
    if (!mp4 && !webm) return { error: 'Attach images (JPEG, PNG, WebP, GIF) or videos (MP4, MOV, WebM) only.', field: 'files' };
    const ext = mp4 ? 'mp4' : 'webm';
    files.push({ name, mime: `video/${ext}`, ext, bytes: stripVideoMetadata(bytes, ext) });
  }
  return { files };
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
/** 파일은 올린 사람이 아니라 피드백 주인의 폴더에 둔다 — 주인의 계정을 지우면 운영자가 붙인 것까지 함께 지워진다 */
async function storeFiles(tx: Tx, files: Checked[], feedbackId: string, ownerId: string | null, uploaderId: string, commentId: string | null, stored: string[]) {
  for (const f of files) {
    const key = `feedback/${ownerId ?? 'anonymous'}/${randomUUID()}.${f.ext}`;
    await put(key, f.bytes);
    stored.push(key);
    await tx.insert(feedbackAttachments).values({ feedbackId, commentId, uploaderId, filePath: key, fileName: f.name, mimeType: f.mime, fileSize: f.bytes.length });
  }
}
/** 저장한 파일은 트랜잭션이 되돌려지면 함께 지운다 */
async function withFiles<T>(run: (stored: string[]) => Promise<T>): Promise<T> {
  const stored: string[] = [];
  try { return await run(stored); } catch (e) { await Promise.all(stored.map((k) => remove(k).catch(() => {}))); throw e; }
}

// ── 맥락: 늘 버전. 화면 · 작업 단계 · 브라우저 · 오류 · 작품 정보는 보낸 사람이 켠 것(include)만. 모델 · 사진 · 영상은 여기 담지 않는다
function diagnosticsFrom(raw: string, include: ReadonlySet<string>): FeedbackContext['diagnostics'] {
  const browser = include.has('browser'); const errors = include.has('errors');
  if (!raw || (!browser && !errors)) return undefined;
  let d: Record<string, unknown>;
  try { d = JSON.parse(raw.slice(0, 40_000)) as Record<string, unknown>; } catch { return undefined; }
  if (!d || typeof d !== 'object') return undefined;
  const s = (v: unknown, n: number) => (typeof v === 'string' && v ? redactLog(v).slice(0, n) : undefined);
  const ua = typeof d.userAgent === 'string' ? d.userAgent.slice(0, 400) : '';
  const logs = errors && Array.isArray(d.logs) ? d.logs.filter((x): x is string => typeof x === 'string').slice(-L.logLines).map(redactLog) : [];
  return { ...(browser ? { userAgent: ua, ...browserOf(ua), viewport: s(d.viewport, 20), language: s(d.language, 20) } : {}), errorCode: errors ? s(d.errorCode, 80) : undefined, logs };
}

/** 지금 화면의 작품 · Media Lab 프로젝트. 설정은 서버가 읽는다 — 내 것만 (남의 것은 id만) */
async function projectFrom(userId: string, page: string): Promise<FeedbackContext['project']> {
  const media = /^\/studio\/media\/projects\/([0-9a-f-]{36})(?:\/|$)/i.exec(page)?.[1];
  if (media && isUuid(media)) {
    const [p] = await db.execute(sql`select title, kind, aspect, duration_s, template, mode, work_id from media_projects where id = ${media} and owner_id = ${userId}`) as unknown as
      { title: string; kind: string; aspect: string; duration_s: number; template: string; mode: string | null; work_id: string | null }[];
    return p ? { mediaProjectId: media, title: p.title, projectId: p.work_id ?? undefined, settings: { kind: p.kind, aspect: p.aspect, seconds: p.duration_s, template: p.template, mode: p.mode } } : undefined;
  }
  const work = /^\/(?:studio\/)?projects\/([0-9a-f-]{36})(?:\/|$)/i.exec(page)?.[1];
  if (work && isUuid(work)) {
    const [p] = await db.execute(sql`select title, owner_id from projects where id = ${work}`) as unknown as { title: string; owner_id: string }[];
    return p ? { projectId: work, title: p.owner_id === userId ? p.title : undefined } : undefined;
  }
  return undefined;
}

// ── 보내기. userId가 null이면 로그인하지 않은 사람: 첨부 · 작품 정보 없이, IP마다 횟수를 센다
const ANON_ALL = 'feedback-anon-all';
const sentResult = (id: string): CreateResult => ({ ok: true, id, receipt: receiptNo(id) });

export async function createFeedback(userId: string | null, form: FormData): Promise<CreateResult> {
  const description = str(form, 'description').trim();
  if (!description) return { error: 'Write something first.', field: 'description' };
  if (description.length > L.descriptionMax) return { error: 'The description is too long.', field: 'description' };
  // 유형 · 제목 · 관련 기능은 안 골라도 된다. 틀린 값은 거절
  const type = FEEDBACK_TYPES.find(([k]) => k === (str(form, 'type') || 'other'))?.[0] as FeedbackType | undefined;
  if (!type) return { error: 'Choose a feedback type.', field: 'type' };
  // 끈 항목은 값이 와도 받지 않는다. 화면 주소를 끄면 관련 기능도 화면에서 짐작하지 않는다
  const include = new Set(form.getAll('include').filter((x): x is string => typeof x === 'string'));
  const page = include.has('page') && str(form, 'page') ? safePage(str(form, 'page')) : '';
  const category = FEEDBACK_CATEGORIES.find(([k]) => k === (str(form, 'category') || categoryForPath(page)))?.[0] as FeedbackCategory | undefined;
  if (!category) return { error: 'Choose the related feature.', field: 'category' };
  const title = str(form, 'title').trim() || titleFrom(description);
  if (title.length > L.titleMax) return { error: 'The title is too long.', field: 'title' };
  const detail = { expected: str(form, 'expected').trim(), actual: str(form, 'actual').trim(), steps: str(form, 'steps').trim() };
  for (const [field, v] of Object.entries(detail)) if (v.length > L.detailMax) return { error: 'The description is too long.', field };
  const raw = form.getAll('link').filter((x): x is string => typeof x === 'string' && !!x.trim());
  if (raw.length > L.linksMax) return { error: 'You can add up to 5 links.', field: 'links' };
  const links = raw.map(cleanLink);
  if (links.some((x) => !x)) return { error: 'Links must start with http:// or https://.', field: 'links' };
  if (!userId && form.getAll('file').some((f) => f instanceof File && f.size > 0)) return { error: 'Log in to attach files.', field: 'files' };
  const clientKey = isUuid(str(form, 'clientKey')) ? str(form, 'clientKey') : null;
  const owned = userId ? eq(feedbacks.userId, userId) : isNull(feedbacks.userId);
  // 이미 받은 것이면 (응답을 못 받고 다시 보냄) 그 건을
  const sent = async (q: Pick<typeof db, 'select'>) => (clientKey ? (await q.select({ id: feedbacks.id }).from(feedbacks).where(and(owned, eq(feedbacks.clientKey, clientKey))))[0] : undefined);
  const before = await sent(db);
  if (before) return sentResult(before.id);

  const checked = await checkFiles(form);
  if ('error' in checked) return checked;
  const share = !!userId && include.has('project');
  // 프로젝트 정보에 동의하지 않았으면 화면 주소에 든 id도 남기지 않는다
  const context: FeedbackContext = {
    page: page ? (share ? page : maskIds(page)) : undefined,
    version: str(form, 'version').slice(0, 40) || undefined,
    stage: include.has('stage') ? cleanStage(str(form, 'stage')) : undefined,
  };
  context.diagnostics = diagnosticsFrom(str(form, 'diagnostics'), include);
  if (share) context.project = await projectFrom(userId!, safePage(str(form, 'projectPage')));

  // IP는 저장하지 않는다 — 그날의 해시로만 센다 (rate_hits는 하루 뒤 치운다)
  const anonKey = userId ? null : `feedback-anon:${createHash('sha256').update(`${process.env.STATS_SALT ?? 'lefa-stats'}:${dayKey()}:${ipBucket(await requestIp())}`).digest('hex').slice(0, 24)}`;
  // 한 IP(IPv6는 /64)의 한도를 먼저 보고, 그다음 로그인하지 않은 사람 전체의 뚜껑. 로그인한 사람은 어느 쪽도 거치지 않는다
  if (anonKey) {
    if (await rateLimited(anonKey, L.anonPerIpPerDay, 86_400_000)) return { error: SLOW_DOWN, code: 'daily_limit' };
    if (await rateLimited(ANON_ALL, L.anonAllPerDay, 86_400_000)) { await refundHit(anonKey); return { error: SLOW_DOWN, code: 'daily_limit' }; }
  }

  return withFiles((stored) => db.transaction(async (tx): Promise<CreateResult> => {
    // 한도와 중복은 잠그고 본다 (동시에 여러 번 눌러도)
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`user-feedback:${userId ?? clientKey ?? 'anonymous'}`}, 0))`);
    const again = await sent(tx);
    if (again) { if (anonKey) { await refundHit(anonKey); await refundHit(ANON_ALL); } return sentResult(again.id); }
    if (userId) {
      const [n] = await tx.execute(sql`select count(*)::int as n from feedbacks where user_id = ${userId} and created_at > now() - interval '1 day'`) as unknown as { n: number }[];
      if ((n?.n ?? 0) >= L.perDay) return { error: 'You’ve sent a lot of feedback today. You can send more tomorrow.', code: 'daily_limit' };
    }
    const [f] = await tx.insert(feedbacks).values({ userId, type, category, title, description, ...detail, context: context as Record<string, unknown>, clientKey }).returning({ id: feedbacks.id });
    if (links.length) await tx.insert(feedbackReferences).values(links.map((url) => ({ feedbackId: f!.id, url: url! })));
    if (userId) await storeFiles(tx, checked.files, f!.id, userId, userId, null, stored);
    return sentResult(f!.id);
  }));
}

// ── 댓글 · 재테스트 결과 · 추가 첨부 · 내부 메모
export async function addComment(actor: { id: string; staff: boolean }, id: string, form: FormData): Promise<FeedbackActionResult> {
  if (!isUuid(id)) return { error: 'That feedback is gone.', code: 'gone' };
  const [f] = await db.select({ userId: feedbacks.userId, status: feedbacks.status, title: feedbacks.title }).from(feedbacks).where(eq(feedbacks.id, id));
  // 내 것이 아니면 없는 것처럼
  if (!f || (!actor.staff && f.userId !== actor.id)) return { error: 'That feedback is gone.', code: 'gone' };
  const content = str(form, 'content').trim();
  if (content.length > L.commentMax) return { error: 'The comment is too long.', field: 'content' };
  const internal = actor.staff && str(form, 'internal') === 'true';
  const wanted = str(form, 'kind');
  const kind: FeedbackCommentKind = !actor.staff && f.status === 'done' && (wanted === 'retest_ok' || wanted === 'retest_fail') ? wanted : 'comment';
  const checked = await checkFiles(form);
  if ('error' in checked) return checked;
  if (!content && !checked.files.length && kind === 'comment') return { error: 'Write something first.', field: 'content' };
  if (await rateLimited(`feedback-comment:${actor.id}`, L.commentsPerHour, 3_600_000)) return { error: 'You’re commenting very fast — wait a minute and try again.' };

  const done = await withFiles((stored) => db.transaction(async (tx): Promise<FeedbackActionResult> => {
    await tx.execute(sql`select 1 from feedbacks where id = ${id} for update`);
    const [n] = await tx.execute(sql`select count(*)::int as n from feedback_attachments where feedback_id = ${id}`) as unknown as { n: number }[];
    if ((n?.n ?? 0) + checked.files.length > L.filesPerFeedback) return { error: 'This feedback already has too many files.', field: 'files' };
    const [c] = await tx.insert(feedbackComments).values({ feedbackId: id, authorId: actor.id, content, kind, staff: actor.staff, isInternal: internal }).returning({ id: feedbackComments.id });
    await storeFiles(tx, checked.files, id, f.userId, actor.id, c!.id, stored);
    if (!internal) {
      await tx.update(feedbacks).set({ updatedAt: new Date(), lastActor: actor.staff ? 'staff' : 'user' }).where(eq(feedbacks.id, id));
      if (actor.staff && f.userId && f.userId !== actor.id) await tx.insert(notifications).values({ userId: f.userId, kind: 'feedback', actorId: null, data: { feedbackId: id, excerpt: (content || f.title).slice(0, 140) } });
    }
    return { ok: true };
  }));
  if ('ok' in done && internal) await audit(actor.id, 'feedback.note', 'feedback', id);
  return done;
}

// ── 운영자: 상태 · 중요도
export async function setStatus(staffId: string, id: string, status: string, reason: string): Promise<FeedbackActionResult> {
  if (!isUuid(id)) return { error: 'That feedback is gone.', code: 'gone' };
  const next = FEEDBACK_STATUSES.find(([k]) => k === status)?.[0] as FeedbackStatus | undefined;
  if (!next) return { error: 'Choose a status.', field: 'status' };
  const why = reason.trim().slice(0, L.commentMax);
  const changed = await db.transaction(async (tx) => {
    const [f] = await tx.execute(sql`select user_id, status, title from feedbacks where id = ${id} for update`) as unknown as { user_id: string | null; status: string; title: string }[];
    if (!f) return null;
    if (f.status === next && !why) return false;
    await tx.insert(feedbackStatusHistory).values({ feedbackId: id, previousStatus: f.status, newStatus: next, changedBy: staffId, reason: why });
    await tx.update(feedbacks).set({ status: next, updatedAt: new Date(), lastActor: 'staff' }).where(eq(feedbacks.id, id));
    if (f.user_id && f.user_id !== staffId) await tx.insert(notifications).values({ userId: f.user_id, kind: 'feedback', actorId: null, data: { feedbackId: id, feedbackStatus: next, excerpt: f.title.slice(0, 140) } });
    return true;
  });
  if (changed === null) return { error: 'That feedback is gone.', code: 'gone' };
  if (changed) await audit(staffId, 'feedback.status', 'feedback', id);
  return { ok: true };
}

export async function setPriority(staffId: string, id: string, priority: string): Promise<FeedbackActionResult> {
  const next = FEEDBACK_PRIORITIES.find(([k]) => k === priority)?.[0] as FeedbackPriority | undefined;
  if (!isUuid(id) || !next) return { error: 'Choose a priority.', field: 'priority' };
  const r = await db.update(feedbacks).set({ priority: next }).where(eq(feedbacks.id, id)).returning({ id: feedbacks.id });
  if (!r.length) return { error: 'That feedback is gone.', code: 'gone' };
  await audit(staffId, 'feedback.priority', 'feedback', id);
  return { ok: true };
}

// ── 읽기
type ListRow = { user_id: string | null; id: string; type: FeedbackType; category: FeedbackCategory; title: string; status: FeedbackStatus; priority: FeedbackPriority; last_actor: 'user' | 'staff'; created_at: string; updated_at: string; replies: number; handle: string | null; display_name: string };
const iso = (v: string | Date) => new Date(v).toISOString();
const listItem = (r: ListRow) => ({ id: r.id, receipt: receiptNo(r.id), type: r.type, category: r.category, title: r.title, status: r.status, createdAt: iso(r.created_at), updatedAt: iso(r.updated_at), replies: r.replies });

export async function myFeedbacks(userId: string) {
  const rows = await db.execute(sql`select f.*, (select count(*)::int from feedback_comments c where c.feedback_id = f.id and c.staff and not c.is_internal) as replies
    from feedbacks f where f.user_id = ${userId} order by f.updated_at desc limit 200`) as unknown as ListRow[];
  return rows.map(listItem);
}

export type AdminFilters = { q?: string; type?: string; category?: string; status?: string; priority?: string; user?: string };
export async function adminFeedbacks(f: AdminFilters) {
  const has = (list: readonly (readonly unknown[])[], v?: string) => !!v && list.some(([k]) => k === v);
  const like = (s: string) => `%${s.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const where = [sql`true`];
  if (has(FEEDBACK_TYPES, f.type)) where.push(sql`f.type = ${f.type}`);
  if (has(FEEDBACK_CATEGORIES, f.category)) where.push(sql`f.category = ${f.category}`);
  if (f.status === 'open') where.push(sql`f.status in (${sql.join(FEEDBACK_OPEN.map((s) => sql`${s}`), sql`, `)})`);
  else if (has(FEEDBACK_STATUSES, f.status)) where.push(sql`f.status = ${f.status}`);
  if (has(FEEDBACK_PRIORITIES, f.priority)) where.push(sql`f.priority = ${f.priority}`);
  const user = f.user?.trim().replace(/^@/, '');
  if (user) where.push(sql`p.handle ilike ${like(user)}`);
  const q = f.q?.trim();
  const no = q ? receiptPrefix(q) : null;
  if (no) where.push(sql`f.id::text like ${`${no}%`}`);
  else if (q) where.push(sql`(f.title ilike ${like(q)} or f.description ilike ${like(q)} or p.handle ilike ${like(q.replace(/^@/, ''))})`);
  const rows = await db.execute(sql`select f.*, p.handle, p.display_name, (select count(*)::int from feedback_comments c where c.feedback_id = f.id and not c.is_internal) as replies
    from feedbacks f left join profiles p on p.user_id = f.user_id where ${sql.join(where, sql` and `)} order by f.updated_at desc limit 200`) as unknown as ListRow[];
  const [c] = await db.execute(sql`select count(*)::int as total,
    count(*) filter (where status in (${sql.join(FEEDBACK_OPEN.map((s) => sql`${s}`), sql`, `)}))::int as open,
    count(*) filter (where status = 'in_progress')::int as in_progress, count(*) filter (where status = 'done')::int as done from feedbacks`) as unknown as { total: number; open: number; in_progress: number; done: number }[];
  return {
    rows: rows.map((r) => ({ ...listItem(r), priority: r.priority, handle: r.handle, name: r.display_name, anonymous: !r.user_id, userReplied: r.last_actor === 'user' && r.replies > 0 })),
    counts: { total: c!.total, open: c!.open, inProgress: c!.in_progress, done: c!.done },
  };
}

/** 상세. admin이 아니면 내 것만이고 내부 메모 · 중요도 · 운영자 이름은 담지 않는다 */
export async function feedbackDetail(viewerId: string, id: string, admin: boolean) {
  if (!isUuid(id)) return null;
  const [f] = await db.select().from(feedbacks).where(admin ? eq(feedbacks.id, id) : and(eq(feedbacks.id, id), eq(feedbacks.userId, viewerId)));
  if (!f) return null;
  const [links, files, comments, history, [who]] = await Promise.all([
    db.select({ url: feedbackReferences.url }).from(feedbackReferences).where(eq(feedbackReferences.feedbackId, id)),
    db.select().from(feedbackAttachments).where(eq(feedbackAttachments.feedbackId, id)).orderBy(feedbackAttachments.createdAt),
    db.select().from(feedbackComments).where(admin ? eq(feedbackComments.feedbackId, id) : and(eq(feedbackComments.feedbackId, id), eq(feedbackComments.isInternal, false))).orderBy(feedbackComments.createdAt),
    db.select().from(feedbackStatusHistory).where(eq(feedbackStatusHistory.feedbackId, id)).orderBy(feedbackStatusHistory.createdAt),
    db.execute(sql`select handle, display_name from profiles where user_id = ${f.userId}`) as unknown as Promise<{ handle: string | null; display_name: string }[]>,
  ]);
  const file = (a: (typeof files)[number]) => ({ id: a.id, name: a.fileName, mime: a.mimeType, size: a.fileSize, url: `/api/feedback/files/${a.id}` });
  return {
    id: f.id, receipt: receiptNo(f.id), expected: f.expected, actual: f.actual, steps: f.steps, type: f.type as FeedbackType, category: f.category as FeedbackCategory, title: f.title, description: f.description, status: f.status as FeedbackStatus,
    createdAt: f.createdAt.toISOString(),
    links: links.map((l) => l.url),
    files: files.filter((a) => !a.commentId).map(file),
    comments: comments.map((c) => ({ id: c.id, content: c.content, kind: c.kind as FeedbackCommentKind, staff: c.staff, internal: c.isInternal, at: c.createdAt.toISOString(), files: files.filter((a) => a.commentId === c.id).map(file) })),
    history: history.map((h) => ({ id: h.id, from: h.previousStatus as FeedbackStatus, to: h.newStatus as FeedbackStatus, reason: h.reason, at: h.createdAt.toISOString() })),
    admin: admin ? { priority: f.priority as FeedbackPriority, context: f.context as FeedbackContext, userId: f.userId, handle: who?.handle ?? null, name: who?.display_name ?? '' } : null,
  };
}
export type FeedbackDetail = NonNullable<Awaited<ReturnType<typeof feedbackDetail>>>;

/** 첨부 하나: 그 피드백을 보낸 사람이나 운영자만. 내부 메모에 붙은 것은 운영자만 */
export async function attachmentFor(viewer: { id: string; role: string }, id: string) {
  if (!isUuid(id)) return null;
  const [a] = await db.execute(sql`select a.file_path, a.file_name, a.mime_type from feedback_attachments a join feedbacks f on f.id = a.feedback_id left join feedback_comments c on c.id = a.comment_id
    where a.id = ${id} and (${viewer.role === 'staff'} or (f.user_id = ${viewer.id} and coalesce(c.is_internal, false) = false))`) as unknown as { file_path: string; file_name: string; mime_type: string }[];
  return a ? { key: a.file_path, name: a.file_name, mime: a.mime_type } : null;
}
