// D06: 작품 스토리의 3D 장면(초안)으로 Media Lab 작업을 만든다. 주인만 — 남의 · 없는 작품은 똑같이 NOT_FOUND.
// - 장면의 시점(캡처) · 제목 · 설명 · 순서를 옮긴 독립 사본이다. 작업을 고쳐도 스토리 · 공개 투어는 그대로다
// - 캡처 파일은 복사하지 않고 같은 media를 가리킨다 (쓰는 곳이 있으면 지우지 않는다 — media-derive inUse)
// - 같은 requestId를 다시 보내면 처음 만든 작업을 돌려준다
import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { mediaProjectAssets, mediaProjects } from '@lefa/db';
import { isUuid } from './analytics-events';
import { contentError } from './content-filter';
import { db } from './db';
import { LIMITS, rateLimited, SLOW_DOWN } from './limits';
import { recordMedia } from './media-events';
import { PROJECTS_FULL, STILL_SECONDS } from './media-project-config';
import { ownedWork, projectsFull } from './media-projects';
import { validateSnapshot, viewpointSnapshot, type PhotoViewpoint } from './media-scene';
import { REQUEST_ID } from './photo-results-config';
import { mediaUrl } from './storage';
import { parseStory } from './story-config';
import { REUSE_ASPECTS, REUSE_FORMATS, REUSE_HOLD_S, REUSE_SCENES_MAX, REUSE_TITLE_MAX, type ReuseError, type ReuseInput, type ReuseScene } from './story-reuse-config';
import { capturePrefix } from './story-space-server';
import type { SpacePoint } from './story-space-config';

type Exec = Pick<typeof db, 'execute'>;
type Capture = { id: string; key: string; bytes: number | null };

const NOT_FOUND: ReuseError = { error: 'That work wasn’t found.', code: 'NOT_FOUND' };
const BAD: ReuseError = { error: 'Reload the page and try again.', code: 'BAD_INPUT' };
const NO_SCENES: ReuseError = { error: 'Choose at least one scene.', code: 'BAD_INPUT' };
const TOO_MANY: ReuseError = { error: 'Choose fewer scenes.', code: 'BAD_INPUT' };
const NO_IMAGE: ReuseError = { error: 'A scene image is missing. Capture that scene again.', code: 'BAD_INPUT' };
const LONG_TITLE: ReuseError = { error: 'Shorten the scene titles that are too long.', code: 'BAD_INPUT' };

/** 저장된 초안의 장면 (투어 순서 먼저, 나머지는 장면 목록 순서) */
async function draftScenes(x: Exec, workId: string): Promise<{ point: SpacePoint; inTour: boolean }[]> {
  const [r] = await x.execute(sql`select draft from work_stories where work_id = ${workId}`) as unknown as { draft: unknown }[];
  const parsed = r ? parseStory(r.draft) : null;
  if (!parsed?.ok) return [];
  const points = parsed.story.points ?? [];
  const byId = new Map(points.map((p) => [p.id, p]));
  const toured = [...new Set((parsed.story.tour?.steps ?? []).map((s) => s.pointId))].flatMap((id) => byId.get(id) ?? []);
  const seen = new Set(toured.map((p) => p.id));
  return [...toured.map((point) => ({ point, inTour: true })), ...points.filter((p) => !seen.has(p.id)).map((point) => ({ point, inTour: false }))];
}

/** 이 작품의 내 장면 캡처만 (mediaId → 파일) */
async function captures(x: Exec, userId: string, workId: string, ids: string[], lock = false): Promise<Map<string, Capture>> {
  if (!ids.length) return new Map();
  const rows = await x.execute(sql`select id, storage_key as key, bytes from media where owner_id = ${userId} and mime like 'image/%'
    and storage_key like ${`${capturePrefix(userId, workId)}%`} and id in (${sql.join(ids.map((i) => sql`${i}`), sql`, `)}) ${lock ? sql`for share` : sql``}`) as unknown as Capture[];
  return new Map(rows.map((c) => [c.id, c]));
}

/** Media Lab의 작품 필터 화면에 "이 장면으로 만들기"를 둘지: 저장한 초안에 캡처가 있는 장면이 있는 작품 (주인인지는 부르는 쪽이 본다) */
export async function hasReuseScenes(workId: string): Promise<boolean> {
  const [r] = await db.execute(sql`select 1 from work_stories where work_id = ${workId} and jsonb_path_exists(draft, '$.points[*].capture.mediaId')`) as unknown as unknown[];
  return !!r;
}

export async function storyReuseScenes(userId: string, workId: unknown): Promise<{ ok: true; work: { id: string; title: string }; scenes: ReuseScene[] } | ReuseError> {
  const work = await ownedWork(userId, workId);
  if (!work) return NOT_FOUND;
  const list = await draftScenes(db, work.id);
  const files = await captures(db, userId, work.id, [...new Set(list.flatMap(({ point }) => (point.capture ? [point.capture.mediaId] : [])))]);
  return { ok: true, work, scenes: list.map(({ point: p, inTour }) => {
    const file = p.capture ? files.get(p.capture.mediaId) : null;
    return { pointId: p.id, title: p.title, description: p.description, hidden: p.hidden, inTour, image: file ? mediaUrl(file.key) : null };
  }) };
}

export async function makeFromScenes(userId: string, workId: unknown, input: ReuseInput): Promise<{ ok: true; id: string; replayed: boolean } | ReuseError> {
  const { format, aspect, pointIds, titles = {}, requestId } = input ?? ({} as ReuseInput);
  if (!REUSE_FORMATS.includes(format) || !REUSE_ASPECTS[format].includes(aspect) || typeof requestId !== 'string' || !REQUEST_ID.test(requestId) || !titles || typeof titles !== 'object') return BAD;
  if (!Array.isArray(pointIds) || !pointIds.length) return NO_SCENES;
  if (pointIds.length > REUSE_SCENES_MAX) return TOO_MANY;
  if (!pointIds.every((x) => typeof x === 'string') || new Set(pointIds).size !== pointIds.length) return BAD;
  const work = await ownedWork(userId, workId);
  if (!work) return NOT_FOUND;
  if (await rateLimited(`media-copy:${userId}`, ...LIMITS.mediaCopiesPerUser)) return { error: SLOW_DOWN, code: 'RATE_LIMITED' };
  const [profile] = await db.execute(sql`select display_name as name from profiles where user_id = ${userId}`) as unknown as { name: string | null }[];
  const made = await db.transaction(async (tx): Promise<{ ok: true; id: string; replayed: boolean } | ReuseError> => {
    const full = await projectsFull(userId, tx, true); // 잠금: 같은 사람의 만들기를 한 번에 하나씩
    const [done] = await tx.execute(sql`select id from media_projects where owner_id = ${userId} and source_request_id = ${requestId}`) as unknown as { id: string }[];
    if (done) return { ok: true, id: done.id, replayed: true };
    if (full) return { error: PROJECTS_FULL, code: 'LIMIT' };
    const byId = new Map((await draftScenes(tx, work.id)).map(({ point }) => [point.id, point]));
    const picked = pointIds.flatMap((id) => byId.get(id) ?? []);
    if (picked.length !== pointIds.length) return BAD;
    const named = picked.map((p) => {
      const own = Object.hasOwn(titles, p.id) ? titles[p.id] : undefined;
      return { p, title: typeof own === 'string' ? own.replace(/\s+/g, ' ').trim() : p.title };
    });
    if (named.some((n) => n.title.length > REUSE_TITLE_MAX)) return LONG_TITLE;
    const rejected = contentError(...named.map((n) => n.title));
    if (rejected) return { error: rejected, code: 'BAD_INPUT' };
    if (picked.some((p) => !p.capture)) return NO_IMAGE;
    const files = await captures(tx, userId, work.id, [...new Set(picked.map((p) => p.capture!.mediaId))], true);
    if (picked.some((p) => !files.has(p.capture!.mediaId))) return NO_IMAGE;
    // 같은 캡처를 쓰는 장면은 파일 행 하나
    const assets = new Map([...files.keys()].map((mediaId) => [mediaId, randomUUID()]));
    const points: PhotoViewpoint[] = named.map(({ p, title }) => ({
      id: p.id, title, description: p.description, ...(p.alt ? { alt: p.alt } : {}),
      source: { kind: 'photo', fileId: assets.get(p.capture!.mediaId)!, cx: 0.5, cy: 0.5, zoom: 1, whole: true },
    }));
    const video = format === 'detail' || format === 'story';
    const snapshot = viewpointSnapshot({
      format: video ? 'video' : format === 'cards' ? 'card-news' : 'photo', points, title: work.title, creator: profile?.name ?? null, aspect, includeWhole: false,
      ...(format === 'detail' || format === 'story' ? { holdS: REUSE_HOLD_S[format], titleOnly: format === 'detail' } : {}),
    });
    const v = validateSnapshot(snapshot);
    if (!v.ok) return { error: 'These points can’t be used in that format.', code: 'BAD_INPUT' };
    const [n] = await tx.insert(mediaProjects).values({
      ownerId: userId, title: work.title, aspect: snapshot.aspect, durationS: video ? Math.max(1, Math.round(snapshot.durationFrames / snapshot.fps)) : STILL_SECONDS,
      template: 'blank', sourceKind: 'photos', workId: work.id, snapshot, kind: video ? 'video' : 'image', mode: video ? 'quick' : null, sourceRequestId: requestId,
    }).returning({ id: mediaProjects.id });
    // 파일 행의 순서 = 장면의 순서
    const order = [...new Set(points.map((p) => p.source.fileId))];
    await tx.insert(mediaProjectAssets).values([...assets].map(([mediaId, id]) => ({
      id, projectId: n!.id, kind: 'image' as const, name: points.find((p) => p.source.fileId === id)!.title, mediaId, bytes: files.get(mediaId)!.bytes, status: 'ready' as const, position: order.indexOf(id), meta: { from: 'story' },
    })));
    return { ok: true, id: n!.id, replayed: false };
  });
  if ('ok' in made && !made.replayed) await recordMedia(userId, 'media_project_created', { project: made.id, detail: 'work' });
  return made;
}
