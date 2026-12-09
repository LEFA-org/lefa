// 완성 기록 "I built this" (10-08): 다른 사람이 설명서대로 만든 것. 만든 사람의 원작(프로젝트 사진 · 표지 · 갤러리)과 따로 둔다 —
// 사진은 build_record_media에만 있고 project_media에는 들어가지 않는다. 공개 여부는 쓴 사람이 고르고, 비공개는 쓴 사람만 본다.
// 숨김 · 정지 · 차단은 댓글과 같은 규칙 (queries/shared의 suspended · blockedBetween, hidden_at)
import { and, eq, inArray, sql } from 'drizzle-orm';
import { buildRecordMedia, buildRecords, media, notifications, type ProjectPermissions } from '@lefa/db';
import { visibleTarget } from '../access';
import { contentError } from '../content-filter';
import { db } from '../db';
import { LIMITS, rateLimited, SLOW_DOWN } from '../limits';
import { checkImage, storeImage } from '../media';
import { reasonLabel } from '../reports';
import { blockedBetween, creatorJson, mediaJson, suspended, toCreator, toMedia } from '../queries/shared';
import { remove } from '../storage';
import type { CreatorRef, MediaRef } from '../view';
import { MAX_BUILD_PHOTOS, MAX_BUILD_REVIEW } from './kinds';

export type BuildInput = { projectId: string; /** 만든 버전 번호 (없으면 현재 버전) */ version?: number | null; review?: string; isPublic: boolean; keep?: string[]; photos?: File[] };
export type BuildResult = { ok: true; id: string; notified: boolean } | { ok: false; error: string };
const uuid = (s: unknown): s is string => typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

/**
 * 내 완성 기록을 만들거나 고친다 (프로젝트마다 한 사람에 하나). 내 프로젝트에는 안 된다 — 원작이 곧 내 것이다.
 * 만든 사람이 "Others may build and show it"를 껐으면 공개로는 못 둔다 (비공개 기록은 된다). 공개가 되는 첫 순간에 만든 사람에게 알린다
 */
export async function saveBuild(userId: string, input: BuildInput): Promise<BuildResult> {
  if (!uuid(input.projectId)) return { ok: false, error: 'This isn’t available.' };
  const target = await visibleTarget(userId, 'project', input.projectId);
  if (!target) return { ok: false, error: 'This isn’t available.' };
  if (target.ownerId === userId) return { ok: false, error: 'This is your own project — the creator’s work is the project itself.' };
  const [pr] = await db.execute(sql`select permissions, status from projects where id = ${input.projectId}`) as unknown as { permissions: ProjectPermissions; status: string }[];
  if (input.isPublic && pr?.permissions.allowBuilds === false) return { ok: false, error: 'The creator asks to be asked first, so this record can only stay private.' };
  const review = (input.review ?? '').trim();
  if (review.length > MAX_BUILD_REVIEW) return { ok: false, error: `Keep the review under ${MAX_BUILD_REVIEW.toLocaleString('en')} characters.` };
  const rude = contentError(review);
  if (rude) return { ok: false, error: rude };

  // 만든 버전: 남에게 공개된 버전 중에서 (없으면 현재 버전, 모델이 없는 프로젝트는 없음)
  const [rv] = await db.execute(sql`select rv.id from revisions rv join projects pr on pr.id = rv.project_id
    where rv.project_id = ${input.projectId} and rv.status = 'ready' and rv.published_at is not null
      and ${input.version ? sql`rv.number = ${input.version}` : sql`rv.id = pr.current_revision_id`}`) as unknown as { id: string }[];
  if (input.version && !rv) return { ok: false, error: 'That version isn’t available.' };

  const [mine] = await db.select().from(buildRecords).where(and(eq(buildRecords.projectId, input.projectId), eq(buildRecords.userId, userId)));
  const have = mine ? (await db.select({ id: buildRecordMedia.mediaId }).from(buildRecordMedia).where(eq(buildRecordMedia.recordId, mine.id)).orderBy(buildRecordMedia.position)).map((x) => x.id) : [];
  const keep = (input.keep ?? have).filter((m) => have.includes(m));
  const files = (input.photos ?? []).filter((f) => f instanceof File && f.size > 0);
  if (keep.length + files.length > MAX_BUILD_PHOTOS) return { ok: false, error: `Up to ${MAX_BUILD_PHOTOS} photos per record.` };
  if (await rateLimited(`build-record:${userId}`, ...LIMITS.buildRecordsPerUser)) return { ok: false, error: SLOW_DOWN };
  // 사진을 먼저 모두 확인한다 — 하나라도 안 되면 아무것도 바꾸지 않는다
  const checked = [];
  for (const f of files) { const c = await checkImage(f); if (!c.ok) return c; checked.push(c.image); }
  if (checked.length && await rateLimited(`upload:${userId}`, ...LIMITS.uploadsPerUser)) return { ok: false, error: SLOW_DOWN };
  const stored: { id: string; key: string }[] = []; for (const img of checked) stored.push(await storeImage(userId, img));

  const values = { revisionId: rv?.id ?? mine?.revisionId ?? null, review, isPublic: input.isPublic, updatedAt: new Date() };
  const id = await db.transaction(async (t) => {
    let rid = mine?.id;
    if (rid) await t.update(buildRecords).set(values).where(eq(buildRecords.id, rid));
    else [{ id: rid }] = await t.insert(buildRecords).values({ projectId: input.projectId, userId, ...values }).returning({ id: buildRecords.id }) as [{ id: string }];
    const gone = have.filter((m) => !keep.includes(m));
    if (gone.length) await t.delete(buildRecordMedia).where(and(eq(buildRecordMedia.recordId, rid!), inArray(buildRecordMedia.mediaId, gone)));
    const order = [...keep, ...stored.map((s) => s.id)];
    for (const [position, mediaId] of order.entries()) await t.insert(buildRecordMedia).values({ recordId: rid!, mediaId, position }).onConflictDoUpdate({ target: [buildRecordMedia.recordId, buildRecordMedia.mediaId], set: { position } });
    return rid!;
  });
  // 빠진 사진은 파일까지 지운다
  const dropped = have.filter((m) => !keep.includes(m));
  if (dropped.length) await dropMedia(dropped);

  let notified = false;
  if (input.isPublic && !mine?.notifiedAt) {
    await db.insert(notifications).values({ userId: target.ownerId, kind: 'build_record', actorId: userId, targetKind: 'project', targetId: input.projectId,
      data: { excerpt: review.slice(0, 140) || undefined, revisionId: rv?.id, guide: { buildId: id } } });
    await db.update(buildRecords).set({ notifiedAt: new Date() }).where(eq(buildRecords.id, id));
    notified = true;
  }
  return { ok: true, id, notified };
}

async function dropMedia(ids: string[]) {
  const rows = await db.delete(media).where(inArray(media.id, ids)).returning({ key: media.storageKey });
  for (const r of rows) await remove(r.key).catch(() => {});
}

/** 내 완성 기록 지우기 (사진 파일까지). 만든 사람에게 간 알림은 남는다 */
export async function deleteBuild(userId: string, projectId: string): Promise<boolean> {
  const [r] = await db.select({ id: buildRecords.id }).from(buildRecords).where(and(eq(buildRecords.projectId, projectId), eq(buildRecords.userId, userId)));
  if (!r) return false;
  const photos = (await db.select({ id: buildRecordMedia.mediaId }).from(buildRecordMedia).where(eq(buildRecordMedia.recordId, r.id))).map((x) => x.id);
  await db.delete(buildRecords).where(eq(buildRecords.id, r.id));
  if (photos.length) await dropMedia(photos);
  return true;
}

export type BuildItem = {
  id: string; author: CreatorRef; mine: boolean; isPublic: boolean; review: string; photos: MediaRef[]; createdAt: string; updatedAt: string;
  /** 만든 버전 번호 · 지금 현재 버전인지 */
  revision: number | null; isCurrent: boolean;
  /** 운영자가 숨긴 내 기록: 나에게만 보이고, 왜 숨겼는지 */
  hidden: { reason: string; message: string } | null;
};
export type BuildsSummary = { /** 남에게 보이는 공개 기록 수 (나를 차단했거나 내가 차단한 사람 · 숨긴 것 · 정지된 사람은 뺀다) */ count: number; mine: { id: string; isPublic: boolean } | null };

/** 볼 수 있는 기록 (댓글과 같은 규칙): 공개이고 숨기지 않았고 쓴 사람이 정지되지 않았고 서로 차단하지 않은 것 + 내 것(숨겼거나 비공개여도) */
const visible = (viewerId: string | null) => viewerId
  ? sql`(br.user_id = ${viewerId} or (br.is_public and br.hidden_at is null and not ${suspended(sql`br.user_id`)} and not ${blockedBetween(viewerId, sql`br.user_id`)}))`
  : sql`(br.is_public and br.hidden_at is null and not ${suspended(sql`br.user_id`)})`;

export async function buildsSummary(viewerId: string | null, projectId: string): Promise<BuildsSummary> {
  const [r] = await db.execute(sql`select
      (select count(*)::int from build_records br where br.project_id = ${projectId} and br.is_public and br.hidden_at is null and not ${suspended(sql`br.user_id`)}
        ${viewerId ? sql`and not ${blockedBetween(viewerId, sql`br.user_id`)}` : sql``}) as n,
      ${viewerId ? sql`(select jsonb_build_object('id', br.id, 'isPublic', br.is_public) from build_records br where br.project_id = ${projectId} and br.user_id = ${viewerId})` : sql`null`} as mine`) as unknown as { n: number; mine: { id: string; isPublic: boolean } | null }[];
  return { count: r?.n ?? 0, mine: r?.mine ?? null };
}

export async function buildsFor(viewerId: string | null, projectId: string): Promise<BuildItem[]> {
  const rows = await db.execute(sql`select br.id, br.user_id, br.review, br.is_public, br.created_at, br.updated_at, br.moderation, rv.number, (rv.id is not null and rv.id = pr.current_revision_id) as is_current,
      ${creatorJson(sql`br.user_id`)} as author,
      coalesce((select jsonb_agg(${mediaJson(sql`bm.media_id`)} order by bm.position) from build_record_media bm where bm.record_id = br.id), '[]') as photos
    from build_records br join projects pr on pr.id = br.project_id left join revisions rv on rv.id = br.revision_id
    where br.project_id = ${projectId} and ${visible(viewerId)}
    order by (br.user_id is not distinct from ${viewerId}::uuid) desc, br.created_at desc limit 60`) as unknown as Record<string, unknown>[];
  return rows.map((r) => ({
    id: r.id as string, author: toCreator(r.author as Parameters<typeof toCreator>[0]), mine: r.user_id === viewerId, isPublic: !!r.is_public, review: r.review as string,
    photos: (r.photos as Parameters<typeof toMedia>[0][]).map((m) => toMedia(m)!).filter(Boolean), createdAt: new Date(r.created_at as string).toISOString(), updatedAt: new Date(r.updated_at as string).toISOString(),
    revision: (r.number as number | null) ?? null, isCurrent: !!r.is_current,
    hidden: r.moderation && r.user_id === viewerId ? { reason: reasonLabel((r.moderation as { reason: string }).reason), message: (r.moderation as { message: string }).message } : null,
  }));
}
