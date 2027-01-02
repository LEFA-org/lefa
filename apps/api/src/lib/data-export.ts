// 내 데이터 내보내기 (Figma A01 · Account & privacy, Data download ready).
// 요청하면 워커가 zip을 만든다: lefa-data.json(계정 · 프로필 · 작품 · 버전 · 게시물 · 댓글 · 팔로우 · 저장 · 컬렉션 · 부품 목록 · 주문 · Media Lab 프로젝트 ·
// 문의와 답장 · 내 신고 · 이의 제기 · 피드백 · Founding 신청 · 알림) + 사진 · 원본 파일.
// 남의 정보는 넣지 않는다: 답장 · 결정한 운영자의 이름, 알림을 일으킨 사람, 알림에 담긴 남의 댓글 글, 내부 처리 메모는 뺀다
// Media Lab 프로젝트는 설정 · 장면 그래프(snapshot) · 들어온 길(entry) · 파일 목록(이름 · 종류 · 크기 — 사진 · 동영상 · 음원) · 내보낸 기록만 — 결과 영상 · 이미지는 만든 기기에만 있다.
// 작품 · 게시물 · 브랜드 로고로 담고 남은 내 media 파일(다듬기 전 원본 등)은 other-files/에, 파생 사진의 원본 · 만든 방법은 derivedMedia에 (0064)
// 주인이 계정에 보관한 결과(media_outputs)는 목록(mediaOutputs: 이름 · 종류 · 크기 · 기한)으로 — 파일은 Studio › Media에서 받는다
// 다 되면 메일로 알리고 7일 동안 Settings에서 받는다. 워커도 이 파일을 쓰므로 상대 경로만 쓴다
import { and, desc, eq, gt, lt, sql } from 'drizzle-orm';
import { Zip, ZipPassThrough, strToU8 } from 'fflate';
import { MEDIA_LAB_EVENT_KINDS, PHOTO_EVENT_KINDS, dataExports, users } from '@lefa/db';
import { enqueue } from '@lefa/pipeline/enqueue';
import { db } from './db';
import { sendMailSoft } from './outbox';
import { exists, put, remove, stream } from './storage';
import { receiptNo } from './user-feedback-config';
import { MEDIA_LAB_ORIGIN, SAMPLE_COPY_TAG } from './visibility';

export const EXPORT_DAYS = 7;
type Row = Record<string, unknown>;

export type ExportState = { id: string; status: 'preparing' | 'ready' | 'failed'; bytes: number | null; readyAt: Date | null; expiresAt: Date | null; error: string | null };

/** Settings에 보일 가장 최근 내보내기 (지난 것은 없는 것으로) */
export async function latestExport(userId: string): Promise<ExportState | null> {
  const [e] = await db.select().from(dataExports).where(eq(dataExports.userId, userId)).orderBy(desc(dataExports.createdAt)).limit(1);
  if (!e || (e.expiresAt && e.expiresAt.getTime() < Date.now())) return null;
  return { id: e.id, status: e.status as ExportState['status'], bytes: e.bytes, readyAt: e.readyAt, expiresAt: e.expiresAt, error: e.error };
}

/** 내보내기를 요청한다. 만드는 중이면 그것을, 하루 안에 만든 것이 있으면 그것을 돌려준다 */
export async function requestExport(userId: string): Promise<ExportState> {
  const now = await latestExport(userId);
  if (now && (now.status === 'preparing' || (now.status === 'ready' && now.readyAt && now.readyAt.getTime() > Date.now() - 86_400_000))) return now;
  const id = await db.transaction(async (tx) => {
    const [e] = await tx.insert(dataExports).values({ userId }).returning({ id: dataExports.id });
    await enqueue(tx, 'data_export', { exportId: e!.id }); // 작업 행을 넣고, 깨우기는 커밋 뒤에 (pipeline/enqueue)
    return e!.id;
  });
  return (await latestExport(userId)) ?? { id, status: 'preparing', bytes: null, readyAt: null, expiresAt: null, error: null };
}

/** 받을 파일 (내 것 · 준비됨 · 기한 안) */
export async function exportFile(userId: string, id: string): Promise<{ key: string; bytes: number; name: string } | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const [e] = await db.select().from(dataExports).where(and(eq(dataExports.id, id), eq(dataExports.userId, userId), eq(dataExports.status, 'ready'), gt(dataExports.expiresAt, new Date())));
  if (!e?.storageKey) return null;
  return { key: e.storageKey, bytes: e.bytes ?? 0, name: `lefa-data-${e.readyAt!.toISOString().slice(0, 10)}.zip` };
}

/** 알림의 data를 그대로 담는 종류 (남의 글이 들지 않는 것) */
const OWN_NOTICE_KINDS = ['moderation', 'support', 'founding', 'feedback', 'import_done', 'import_failed', 'quote_ready', 'quote_rejected'];
const safe = (s: string) => s.replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 80) || 'file';
const q = async (query: ReturnType<typeof sql>) => (await db.execute(query)) as unknown as Row[];

/** 워커: zip을 만들고 메일로 알린다 */
export async function buildExport(exportId: string): Promise<void> {
  const [e] = await db.select().from(dataExports).where(eq(dataExports.id, exportId));
  if (!e || e.status !== 'preparing') return;
  const [u] = await db.select().from(users).where(eq(users.id, e.userId));
  if (!u || u.deletedAt) { await db.delete(dataExports).where(eq(dataExports.id, exportId)); return; }
  const uid = u.id;
  try {
    const files: { path: string; key: string }[] = [];
    const [profile] = await q(sql`select handle, display_name, bio, location, links from profiles where user_id = ${uid}`);
    // Media Lab에 올린 모델 파일(숨은 작품, origin media_lab)은 작품과 따로 — mediaLabUploads · media-lab-uploads/ 폴더
    const all = await q(sql`select id, title, description, category, tags, production_method, topics, design_diff_note, design_reference, content_published_at, kind, status, showcase, permissions, origin, created_at, published_at from projects where owner_id = ${uid} and not exists (select 1 from unnest(tags) sc where sc like ${SAMPLE_COPY_TAG + '%'}) order by created_at`); // 샘플 복사본(Photo Mode로 찍으려고 가져온 공식 샘플)은 내 자료가 아니라 담지 않는다 — 찍은 사진 · 설정은 photoResults에
    for (const p of all) {
      const dir = `${p.origin === MEDIA_LAB_ORIGIN ? 'media-lab-uploads' : 'projects'}/${safe(String(p.title))}-${String(p.id).slice(0, 8)}`;
      const revs = await q(sql`select number, label, status, created_at, source_file_key, source_file_name from revisions where project_id = ${p.id} order by number`);
      p.versions = revs.map((r) => { const path = `${dir}/v${r.number}-${safe(String(r.source_file_name ?? 'model'))}`; files.push({ path, key: String(r.source_file_key) }); return { number: r.number, label: r.label, status: r.status, createdAt: r.created_at, file: path }; });
      const photos = await q(sql`select m.id, m.storage_key from project_media pm join media m on m.id = pm.media_id where pm.project_id = ${p.id} order by pm.position`);
      p.photos = photos.map((m) => { const path = `${dir}/photos/${m.id}.${String(m.storage_key).split('.').pop()}`; files.push({ path, key: String(m.storage_key) }); return path; });
    }
    const projects = all.filter((p) => p.origin !== MEDIA_LAB_ORIGIN).map(({ origin: _o, ...p }) => p);
    const mediaLabUploads = all.filter((p) => p.origin === MEDIA_LAB_ORIGIN).map(({ id, title, versions, created_at }) => ({ id, title, versions, created_at }));
    const posts = await q(sql`select id, kind, body, visibility, project_id, created_at from posts where author_id = ${uid} order by created_at`);
    for (const p of posts) {
      const photos = await q(sql`select m.id, m.storage_key from post_media pm join media m on m.id = pm.media_id where pm.post_id = ${p.id} order by pm.position`);
      p.photos = photos.map((m) => { const path = `posts/${String(p.id).slice(0, 8)}/${m.id}.${String(m.storage_key).split('.').pop()}`; files.push({ path, key: String(m.storage_key) }); return path; });
    }
    const mediaProjects = await q(sql`select id, title, kind, template, aspect, mode, duration_s, source_kind, status, work_id, entry, brand, photo_result_id, photo_mode, photo_reason, source_project_id, source_revision, created_at, updated_at, snapshot from media_projects where owner_id = ${uid} order by created_at`);
    for (const m of mediaProjects) {
      m.files = await q(sql`select name, kind, bytes::float8 as bytes, status, created_at, meta->'beats' as beats, meta->>'from' as origin, meta->>'date' as date from media_project_assets where project_id = ${m.id} order by position`);
      // snapshot = 그 내보내기에 얼린 프로젝트 판 (0061 — 예전 작업은 null) · carousel = Photo carousel 내보내기의 슬라이드 수 · 크기 (실물 창작자 P3, 아니면 null) · outro = 엔딩 크레딧 설정(엔딩 켬/끔 · 내 로고 · 더한 초, 예전 작업은 null)
      m.exports = await q(sql`select kind, format, aspect, status, width, height, bytes, created_at, finished_at, settings->'v2'->'carousel' as carousel, settings->'v2'->'outro' as outro, snapshot from media_jobs where media_project_id = ${m.id} and user_id = ${uid} order by created_at`);
    }
    // 브랜드 프리셋 (ML-105): 내용 + 로고 파일 (media-lab-brands/)
    const brandPresets = await q(sql`select b.id, b.name, b.data, b.created_at, b.updated_at, m.storage_key from brand_presets b left join media m on m.id = b.logo_media_id where b.owner_id = ${uid} order by b.position, b.created_at`);
    for (const b of brandPresets) {
      const key = b.storage_key; delete b.storage_key;
      b.logo = key ? `media-lab-brands/${safe(String(b.name))}-${String(b.id).slice(0, 8)}/logo.${String(key).split('.').pop()}` : null;
      if (key) files.push({ path: String(b.logo), key: String(key) });
    }
    // 작품 · 게시물 · 브랜드 로고로 담고 남은 내 파일 전부 (0064): 다듬기 전 원본 · 밀려난 파생본 · 갤러리에서 뺀 사진 · Media Lab에 올린 파일 · 프로필 사진 · 적용한 결과 등 → other-files/
    // derivedMedia = 다듬거나 만든 파일이 어디서 왔는지 (원본 파일 · 만든 방법)
    const packed = new Map(files.map((f) => [f.key, f.path]));
    const mine = await q(sql`select id, kind, storage_key, source_media_id, derivation, created_at from media where owner_id = ${uid} order by created_at`);
    const pathOf = new Map<string, string>();
    const otherFiles: Row[] = [];
    for (const m of mine) {
      const key = String(m.storage_key);
      let path = packed.get(key);
      if (!path) {
        path = `other-files/${m.id}.${key.split('.').pop()}`;
        files.push({ path, key }); packed.set(key, path);
        otherFiles.push({ file: path, kind: m.kind, created_at: m.created_at });
      }
      pathOf.set(String(m.id), path);
    }
    const derivedMedia = mine.filter((m) => m.source_media_id || m.derivation).map((m) => ({ file: pathOf.get(String(m.id)), source_file: m.source_media_id ? pathOf.get(String(m.source_media_id)) ?? null : null, derivation: m.derivation }));
    // Photo Mode 촬영 결과 (0066): 촬영 설정(카메라 · 환경 · 초점 부품) + 사진 파일(위 pathOf — 작품에 안 쓴 것은 other-files/)
    const photoResults = (await q(sql`select r.id, r.project_id, (select substr(sc, ${SAMPLE_COPY_TAG.length + 1}) from projects w, unnest(w.tags) sc where w.id = r.project_id and sc like ${SAMPLE_COPY_TAG + '%'} limit 1) as sample_work_id, rv.number as model_version, r.media_id, r.snapshot, r.width, r.height, r.source, r.created_at from photo_results r left join revisions rv on rv.id = r.revision_id where r.owner_id = ${uid} order by r.created_at`))
      .map(({ media_id, ...r }) => ({ ...r, file: media_id ? pathOf.get(String(media_id)) ?? null : null }));
    // 웹 투어 (0073): 상태 · 게시한 내용. 공개용 사진 사본은 위 pathOf(other-files/)
    const webTours = (await q(sql`select w.work_id, pr.title as work_title, w.media_project_id, w.status, w.published, w.published_at, w.created_at from web_tours w join projects pr on pr.id = w.work_id where w.owner_id = ${uid} order by w.created_at`))
      .map(({ published, ...w }) => {
        const c = published as { images: { media: string }[]; points: { title: string; description: string; image: number }[] } | null;
        return { ...w, points: c?.points.map((p) => ({ title: p.title, description: p.description, photo: pathOf.get(c.images[p.image]?.media ?? '') ?? null })) ?? [] };
      });
    // 컬렉션: 담긴 것은 저장(saved)처럼 작품 id만 — 남의 작품 제목은 그 뒤에 비공개가 됐을 수 있다
    const collections = await q(sql`select c.name, c.description, c.visibility, c.created_at, c.updated_at,
      coalesce((select jsonb_agg(jsonb_build_object('project_id', ci.project_id, 'added_at', ci.added_at) order by ci.added_at) from collection_items ci where ci.collection_id = c.id), '[]') as items
      from collections c where c.owner_id = ${uid} order by c.created_at`);
    // 문의와 답장: 답장한 운영자는 'lefa'
    const supportRequests = await q(sql`select r.topic, r.subject, r.link, r.status, r.created_at, r.updated_at,
      coalesce((select jsonb_agg(jsonb_build_object('from', case when m.staff then 'lefa' else 'you' end, 'body', m.body, 'created_at', m.created_at) order by m.created_at) from support_messages m where m.request_id = r.id), '[]') as messages
      from support_requests r where r.user_id = ${uid} order by r.created_at`);
    const reports = await q(sql`select target_kind, target_id, reason, note, status, created_at, resolved_at from reports where reporter_id = ${uid} order by created_at`);
    const appeals = await q(sql`select target_kind, target_id, decision_at, body, status, created_at, decided_at from appeals where user_id = ${uid} order by created_at`);
    // 피드백: 내가 쓴 것과 Lefa의 답 · 상태 기록 (운영자의 내부 메모 · 중요도는 뺀다). 첨부한 파일은 feedback/에
    const feedback = await q(sql`select f.id, f.type, f.category, f.title, f.description, f.expected, f.actual, f.steps, f.status, f.context, f.created_at,
      coalesce((select jsonb_agg(r.url) from feedback_references r where r.feedback_id = f.id), '[]') as links,
      coalesce((select jsonb_agg(jsonb_build_object('from', case when c.staff then 'lefa' else 'you' end, 'body', c.content, 'kind', c.kind, 'created_at', c.created_at) order by c.created_at) from feedback_comments c where c.feedback_id = f.id and not c.is_internal), '[]') as comments,
      coalesce((select jsonb_agg(jsonb_build_object('from', h.previous_status, 'to', h.new_status, 'reason', h.reason, 'at', h.created_at) order by h.created_at) from feedback_status_history h where h.feedback_id = f.id), '[]') as history
      from feedbacks f where f.user_id = ${uid} order by f.created_at`);
    for (const f of feedback) {
      f.receipt = receiptNo(String(f.id));
      const attached = await q(sql`select a.id, a.file_path from feedback_attachments a left join feedback_comments c on c.id = a.comment_id where a.feedback_id = ${String(f.id)} and a.uploader_id = ${uid} and coalesce(c.is_internal, false) = false order by a.created_at`);
      f.attachments = attached.map((a) => { const path = `feedback/${String(a.id)}.${String(a.file_path).split('.').pop()}`; files.push({ path, key: String(a.file_path) }); return path; });
    }
    // reason(반려 · 중복 사유 코드)은 내부 기록이라 뺀다 — 신청한 사람에게 보낸 말은 message_to_applicant
    const foundingApplications = await q(sql`select number, round, status, builds, links, work_ids, message, own_builds, email_news, message_to_applicant, apply_again_after, created_at, updated_at, decided_at from creator_applications where user_id = ${uid} order by created_at`);
    // 알림: data는 Lefa가 나에게 한 말 · 내 것에 대한 종류만 그대로. 댓글 · 설명서 신고 등은 남의 글이 담겨 있어 뺀다
    const notifications = (await q(sql`select kind, target_kind, target_id, data, created_at, read_at, emailed_at from notifications where user_id = ${uid} order by created_at`))
      .map(({ data: d, ...n }) => (OWN_NOTICE_KINDS.includes(String(n.kind)) ? { ...n, data: d } : n));
    // 창작자 공간 (0076): 담긴 작품은 컬렉션처럼 id만(남의 작품일 수 있다), 표지 · 전시 사진은 위 pathOf의 파일
    const [portfolio] = await q(sql`select draft, published, published_at, updated_at from portfolios where user_id = ${uid}`);
    const seriesList = (await q(sql`select s.title, s.intro, s.cover_media_id, s.world, s.characters, s.timeline, s.visibility, s.created_at, s.updated_at,
      coalesce((select jsonb_agg(jsonb_build_object('project_id', w.project_id, 'note', w.note) order by w.position) from series_works w where w.series_id = s.id), '[]') as works
      from series s where s.owner_id = ${uid} order by s.created_at`))
      .map(({ cover_media_id, ...s }) => ({ ...s, cover: cover_media_id ? pathOf.get(String(cover_media_id)) ?? null : null }));
    const exhibitionList = (await q(sql`select e.title, e.starts_on::text, e.ends_on::text, e.venue, e.role, e.intro, e.links, to_jsonb(e.photo_media_ids) as photo_media_ids, e.mode, e.visibility, e.ended_behavior, e.created_at, e.updated_at,
      coalesce((select jsonb_agg(jsonb_build_object('project_id', x.project_id, 'label_text', x.label_text) order by x.position) from exhibits x where x.exhibition_id = e.id), '[]') as exhibits
      from exhibitions e where e.owner_id = ${uid} order by e.created_at`))
      .map(({ photo_media_ids, ...e }) => ({ ...e, photos: (photo_media_ids as string[]).flatMap((m) => pathOf.get(m) ?? []) }));
    // 스토리 쇼케이스: 내 작품의 초안 · 게시본. 블록이 가리키는 media id의 파일은 위 pathOf(media에)
    const workStories = (await q(sql`select s.work_id, pr.title as work_title, s.draft, s.version, s.published, to_jsonb(s.published_media_ids) as published_media_ids, s.published_at, s.updated_at
      from work_stories s join projects pr on pr.id = s.work_id where pr.owner_id = ${uid} order by pr.created_at`))
      .map(({ published_media_ids, ...s }) => ({ ...s, published_files: (published_media_ids as string[]).flatMap((m) => pathOf.has(m) ? [{ media_id: m, file: pathOf.get(m) }] : []) }));
    // 작업실 (0078): 아직 게시하지 않은 글 · 설정 고침(patch)과 제작 일지(비공개 메모 포함). 일지의 사진은 위 pathOf의 파일
    const projectDrafts = await q(sql`select d.project_id, d.patch, d.updated_at from project_drafts d join projects pr on pr.id = d.project_id where pr.owner_id = ${uid} order by d.updated_at`);
    const filesFor = (ids: unknown) => (ids as string[]).flatMap((m) => pathOf.get(m) ?? []);
    const journalEntries = (await q(sql`select j.project_id, j.title, j.made_on::text as made_on, j.stage, j.body, j.private_memo, to_jsonb(j.media_ids) as media_ids, j.revision_id, j.position,
      j.excerpt_text, to_jsonb(j.excerpt_media_ids) as excerpt_media_ids, j.selected, j.created_at, j.updated_at
      from journal_entries j join projects pr on pr.id = j.project_id where pr.owner_id = ${uid} order by pr.created_at, j.position, j.created_at`))
      .map(({ media_ids, excerpt_media_ids, ...j }) => ({ ...j, files: filesFor(media_ids), excerpt_files: filesFor(excerpt_media_ids) }));
    // CBT · OBT (0080): 내 공개 승인 기록(검토한 운영자는 뺀다. 파일은 위 pathOf) · 참여 권한 (운영 메모 · 처리자는 뺀다)
    const publicationRecords = (await q(sql`select target_kind, target_id, status, selection, snapshot, consent, to_jsonb(media_ids) as media_ids, submitted_at, reviewed_at, reject_reason, withdrawn_at, external_action_at, external_done_at
      from publications where owner_id = ${uid} order by submitted_at`)).map(({ media_ids, ...p }) => ({ ...p, files: filesFor(media_ids) }));
    const cbtAccessRecords = await q(sql`select status, email_key, granted_at, claimed_at, revoked_at from cbt_access where user_id = ${uid} or email_key = ${u.email.trim().toLowerCase()} order by granted_at`);
    // CBT 참여 신청 (0081): 이 메일로 낸 신청 — 내가 적은 것과 처리 결과(승인 · 거절)만. 운영자 · 거절 사유 · 유입 정보는 뺀다
    const cbtApplicationRecords = await q(sql`select status, creator_type, note, locale, consent_version, consented_at, created_at, decided_at from cbt_applications
      where email_hash = encode(sha256(convert_to(${u.email.trim().toLowerCase()}, 'UTF8')), 'hex') order by created_at`);
    const data = {
      exportedAt: new Date().toISOString(),
      account: { email: u.email, createdAt: u.createdAt, emailConfirmed: !!u.emailVerifiedAt, googleConnected: !!u.googleSub, notificationPrefs: u.notificationPrefs },
      profile, projects, posts,
      comments: await q(sql`select target_kind, target_id, parent_id, body, story_block_id, point_id, created_at from comments where author_id = ${uid} and deleted_at is null order by created_at`),
      following: await q(sql`select p.handle, p.display_name, f.created_at from follows f join profiles p on p.user_id = f.followee_id where f.follower_id = ${uid}`),
      followers: await q(sql`select p.handle, p.display_name, f.created_at from follows f join profiles p on p.user_id = f.follower_id where f.followee_id = ${uid}`),
      saved: await q(sql`select target_kind, target_id, created_at from saves where user_id = ${uid}`),
      blocked: await q(sql`select p.handle, p.display_name, b.created_at from blocks b join profiles p on p.user_id = b.blocked_id where b.blocker_id = ${uid}`),
      buildRecords: await q(sql`select project_id, review, is_public, created_at from build_records where user_id = ${uid} order by created_at`),
      instructionReports: await q(sql`select project_id, kind, step, pdf_page, body, status, creator_note, created_at from instruction_reports where reporter_id = ${uid} order by created_at`),
      myParts: await q(sql`select part, color, condition, qty, source, created_at from inventory_items where user_id = ${uid}`),
      wantedLists: await q(sql`select l.name, l.created_at, coalesce((select jsonb_agg(jsonb_build_object('part', w.part, 'color', w.color, 'qty', w.qty, 'received', w.received, 'requiredQty', w.required, 'condition', w.cond, 'blItem', w.bl_item, 'blColor', w.bl_color)) from wanted_lines w where w.list_id = l.id), '[]') as lines, l.basis as price_basis
        from wanted_lists l where l.owner_id = ${uid}`),
      orders: await q(sql`select order_no, state, parts_krw, shipping_krw, total_krw, ship_name, ship_phone, ship_address, created_at, paid_at,
        coalesce((select jsonb_agg(jsonb_build_object('type', ev.type, 'to', ev.to_state, 'at', ev.created_at) order by ev.created_at) from order_events ev where ev.order_id = o.id), '[]') as history
        from customer_orders o where o.buyer_id = ${uid} order by created_at`),
      mediaProjects, mediaLabUploads, brandPresets,
      collections, supportRequests, reports, appeals, feedback, foundingApplications, notifications,
      // 부품 목록의 가격 계산 설정 (0068 · 0069): 작품마다 전체 상태(new · any) · 가격 기준(price_basis)과 줄마다 따로 고른 상태 (부품 · LDraw 색). 시세 값은 담지 않는다 — 계산하는 값이라서.
      // 저장된 'used'는 "새것과 중고 포함"이라(새것과 중고 매물 중 싼 것부터) 내려받는 파일에는 'any'로 적는다 — 중고만이라고 읽히지 않게
      partsPricePlans: await q(sql`select w.id as project_id, w.title, case coalesce(pl.cond, 'new') when 'used' then 'any' else 'new' end as overall, pl.basis as price_basis, coalesce((select jsonb_agg(jsonb_build_object('part', c.part, 'color', c.color, 'condition', case c.cond when 'used' then 'any' else 'new' end) order by c.part, c.color) from part_conditions c where c.project_id = w.id), '[]') as lines
        from projects w left join work_price_plans pl on pl.project_id = w.id
        where w.owner_id = ${uid} and (pl.cond <> 'new' or pl.basis is distinct from 'lowest' and pl.basis is not null or exists (select 1 from part_conditions c where c.project_id = w.id)) order by w.created_at`),
      // Media Lab 퍼널 이벤트 (0059): 내가 한 일의 기록 — 종류 · 날(UTC) · 짧은 보충(형식 · 코드 · 들어온 곳) · 기기/브라우저 묶음. 익명 키 · 유입처는 넣지 않는다
      mediaLabActivity: await q(sql`select kind, day, detail, client from analytics_events where owner_id = ${uid} and kind in (${sql.join(MEDIA_LAB_EVENT_KINDS.map((k) => sql`${k}`), sql`, `)}) order by id`),
      mediaOutputs: await q(sql`select file_name as name, kind, format, bytes::float8 as bytes, created_at, expires_at from media_outputs where owner_id = ${uid} and deleted_at is null and expires_at > now() order by created_at`),
      otherFiles, derivedMedia, photoResults, webTours,
      // Photo Mode 활동 (0066): 종류 · 날(UTC) · 짧은 보충(단계 · 걸린 시간 · 기기 등급 · 부품 수 구간 · 오류 코드) · 기기/브라우저 묶음. 사진 · 작품명은 없다
      photoActivity: await q(sql`select kind, day, detail, client from analytics_events where owner_id = ${uid} and kind in (${sql.join(PHOTO_EVENT_KINDS.map((k) => sql`${k}`), sql`, `)}) order by id`),
      // 영상 엔딩의 짧은 주소 (ML-106): slug · 작품 · 만든 때 (누른 기록은 없다 — 남기지 않는다)
      shortLinks: await q(sql`select sl.slug, sl.target_kind, sl.target_id, sl.work_id, w.title as work_title, sl.created_at from short_links sl left join projects w on w.id = sl.work_id where sl.owner_id = ${uid} order by sl.created_at`),
      portfolio: portfolio ?? null, series: seriesList, exhibitions: exhibitionList, workStories, projectDrafts, journalEntries, publications: publicationRecords, cbtAccess: cbtAccessRecords, cbtApplications: cbtApplicationRecords,
    };

    const key = `exports/${uid}/${exportId}.zip`;
    // zip을 만드는 대로 저장소로 흘려 보낸다 — 전체를 메모리에 두지 않고, 로컬 디스크 · S3 · R2 어디든 같다
    const sink = new TransformStream<Uint8Array, Uint8Array>();
    const writer = sink.writable.getWriter();
    let wrote: Promise<void> = Promise.resolve();
    const enqueue = (fn: () => Promise<void>) => { wrote = wrote.then(fn); wrote.catch(() => {}); };
    const upload = put(key, sink.readable, { contentType: 'application/zip' }); upload.catch(() => {});
    const zip = new Zip((err, chunk, final) => {
      if (err) { enqueue(() => writer.abort(err)); return; }
      enqueue(() => writer.write(chunk)); if (final) enqueue(() => writer.close());
    });
    try {
      const text = new ZipPassThrough('lefa-data.json'); zip.add(text); text.push(strToU8(JSON.stringify(data, null, 2)), true);
      const readme = new ZipPassThrough('README.txt'); zip.add(readme);
      readme.push(strToU8('Your data from Lefa.\n\nlefa-data.json has your account, profile, projects (with their versions and photos), posts, comments, follows, saves, collections, parts lists (and each work’s price settings: new, or new and used (any), overall and per line, and the price basis; each parts list also keeps the quantity it needed before your own parts, the new or used choice and the BrickLink part and colour picked in Studio), orders and Media Lab projects (settings, scenes, the list of files, what you exported and the project version each export was made from; the finished videos and images stay on the device that made them). mediaOutputs lists the videos and images you saved to your account (name, kind, size and when they expire); download them from Studio › Media. mediaLabUploads lists the model files you uploaded in Media Lab, and brandPresets your Media Lab saved kits.\nThe folders hold the original files: projects/<project>/v<N>-<file> are the model files you uploaded, photos/ the pictures, media-lab-uploads/ the model files you uploaded in Media Lab, and media-lab-brands/ the logos of your brand presets.\n' +
        'supportRequests lists what you sent to Lefa support and the replies; reports, appeals, feedback and foundingApplications are the reports you filed, your appeals, the feedback you sent (with its replies and status; files you attached are in feedback/) and your Founding Creators applications. notifications lists your notifications; what other people wrote is left out, and so are their names.\n' +
        'mediaLabActivity lists what you did in Media Lab (opened it, made a project, added files, played the preview, exported) by day, with the kind of device and browser for exports. Lefa uses it only for its own totals.\n' +
        'shortLinks lists the short addresses (/r/<slug>) that the endings of your Media Lab videos and your QR labels and creator cards show, with what each one opens (a work, your profile, a series or an exhibition). Lefa does not record who opens them.\n' +
        'portfolio is your creator portfolio (the draft and what is published), series lists your series and exhibitions your exhibition records, with the works in each and the file of their cover or photos. workStories is the story of each of your works (the draft and what is published).\n' +
        'projectDrafts holds changes to published works that you haven’t published yet, and journalEntries your build journal, including your private notes and the files of each entry.\n' +
        'other-files/ holds your other files that no project or post uses now, such as the originals of photos you cropped, photos you removed from a gallery and files you uploaded to Media Lab (listed in otherFiles). derivedMedia says where each cropped picture, 3D view and Media Lab image you added to a work came from: the original file and how it was made. In mediaProjects, entry says what you started a project for when you opened it from a work, and kind says whether it is an image or a video project.\n' +
        'webTours lists the web tours you put on your works, with what is published now (titles, descriptions and the public copies of the photos). photoResults lists the photos you took of your 3D models in Photo Mode, with the settings of each shot (camera, lighting, background, the part you focused on), the model version and the file. photoActivity lists what you did in Photo Mode by day. Lefa uses it only for its own totals. In photoResults, sample_work_id is set when the photo is of one of the official sample models (the sample itself isn’t part of your data). In mediaProjects, photo_result_id, photo_mode (rebuild = redrawn from the shot settings, backdrop = the photo is the background) and photo_reason say which Photo Mode photo an image project started from. source_project_id and source_revision say which project (and which saved version) viewing points were copied from.\n'), true);
      for (const f of files) {
        if ((await exists(f.key)) === null) continue; // 지워졌거나 폴더 — 건너뛴다
        const entry = new ZipPassThrough(f.path); zip.add(entry);
        const reader = (await stream(f.key)).getReader();
        try {
          for (;;) { const { done, value } = await reader.read(); if (done) break; entry.push(value); await wrote; } // 저장소가 받는 만큼만 읽는다
        } finally { reader.releaseLock(); }
        entry.push(new Uint8Array(0), true);
      }
      zip.end();
      await Promise.all([wrote, upload]);
    } catch (e) { await writer.abort(e).catch(() => {}); await upload.catch(() => {}); throw e; } // 올리던 것을 멈춘다 (바깥 catch가 남은 파일을 지운다)
    const bytes = (await exists(key)) ?? 0;
    const readyAt = new Date();
    await db.update(dataExports).set({ status: 'ready', storageKey: key, bytes, readyAt, expiresAt: new Date(readyAt.getTime() + EXPORT_DAYS * 86_400_000) }).where(eq(dataExports.id, exportId));
    const app = process.env.APP_URL ?? 'http://localhost:3000';
    await sendMailSoft(u.email, 'Your Lefa data is ready', `Your download is ready. Get it from Settings › Account & privacy within ${EXPORT_DAYS} days: ${app}/settings/account`);
  } catch (err) {
    await remove(`exports/${uid}/${exportId}.zip`).catch(() => {});
    await db.update(dataExports).set({ status: 'failed', error: (err as Error).message.slice(0, 300) }).where(eq(dataExports.id, exportId));
    throw err;
  }
}

/** 기한이 지난 내보내기 파일 · 기록을 지운다 (워커 정리 작업) */
export async function sweepExports(): Promise<number> {
  const old = await db.delete(dataExports).where(lt(dataExports.expiresAt, new Date())).returning({ key: dataExports.storageKey });
  for (const o of old) if (o.key) await remove(o.key).catch(() => {});
  return old.length;
}
