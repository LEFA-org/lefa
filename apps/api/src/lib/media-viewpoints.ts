// "다른 형식 만들기" · 원본에서 다시 가져오기 (Media Lab v3.1 R02 · 0072). 주인만 — 남의 · 없는 작업은 똑같이 NOT_FOUND.
// - 복사: 저장된 버전의 고른 포인트를 새 작업(카드뉴스 = 이미지 · 영상)에 담는다. 사진은 같은 파일(media)을 가리키는 새 파일 행. 그 뒤 두 작업은 따로 편집한다
// - 같은 requestId를 다시 보내면 처음 만든 작업을 돌려준다 (두 번 눌러도 하나)
// - 다시 가져오기: 고른 포인트만 바꾼다. 이 작업의 revision을 맞춰야 한다
import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { mediaProjectAssets, mediaProjects } from '@lefa/db';
import { isUuid } from './analytics-events';
import { db } from './db';
import { flowOfProject, recordFlow } from './media-events';
import { LIMITS, rateLimited, SLOW_DOWN } from './limits';
import { cleanTitle, PROJECTS_FULL, STILL_SECONDS } from './media-project-config';
import { saveProjectSnapshot } from './media-project-save';
import { projectsFull } from './media-projects';
import { REQUEST_ID } from './photo-results-config';
import {
  diffViewpoints, invalidViewpointIds, isPhotoViewpoint, reimportViewpoints, validateSnapshot, viewpointHash, viewpointsOf, viewpointSnapshot, MAX_VIEWPOINTS,
  MEDIA_ASPECTS, type ConvertFormat, type MediaAspect, type PhotoViewpoint, type ProjectSnapshot, type ViewpointChange,
} from './media-scene';

export type ViewpointError = { error: string; code: 'NOT_FOUND' | 'BAD_INPUT' | 'LIMIT' | 'RATE_LIMITED' | 'REVISION_CONFLICT' };
export type CopyViewpointsInput = { format: ConvertFormat; pointIds: string[]; requestId: string; title?: string; aspect?: MediaAspect; /** "전체 보기"를 넣는다 (기본 넣음) */ includeWhole?: boolean };

const NOT_FOUND: ViewpointError = { error: 'That project wasn’t found.', code: 'NOT_FOUND' };
const NO_POINTS: ViewpointError = { error: 'Choose at least one viewing point.', code: 'BAD_INPUT' };
const RELOCATE: ViewpointError = { error: 'Place that point on the photo again first.', code: 'BAD_INPUT' };
type Row = Record<string, unknown>;
type Exec = Pick<typeof db, 'execute'>;

const goodIds = (v: unknown): v is string[] => Array.isArray(v) && v.length > 0 && v.length <= MAX_VIEWPOINTS && v.every((x) => typeof x === 'string');

/** 저장된 스냅샷 (지금 규칙에 맞는 것만) */
async function stored(userId: string, id: string, x: Exec, lock = false) {
  const [r] = await x.execute(sql`select id, title, snapshot, revision, work_id, source_project_id, source_revision from media_projects where id = ${id} and owner_id = ${userId} ${lock ? sql`for update` : sql``}`) as unknown as Row[];
  if (!r) return null;
  const v = r.snapshot == null ? null : validateSnapshot(r.snapshot);
  return { row: r, snapshot: v?.ok ? v.snapshot : null };
}

export async function copyViewpoints(userId: string, sourceId: unknown, input: CopyViewpointsInput): Promise<{ ok: true; id: string; replayed: boolean } | ViewpointError> {
  if (!isUuid(sourceId)) return NOT_FOUND;
  const { format, pointIds, requestId } = input ?? ({} as CopyViewpointsInput);
  const { aspect, includeWhole } = input ?? ({} as CopyViewpointsInput);
  if (!['card-news', 'video', 'photo'].includes(format) || typeof requestId !== 'string' || !REQUEST_ID.test(requestId) || (aspect !== undefined && !MEDIA_ASPECTS.includes(aspect))) return { error: 'Reload the page and try again.', code: 'BAD_INPUT' };
  // 사진 한 장은 전체 보기 하나 또는 포인트 하나. 전체 보기만 고르면 포인트 없이 온다
  const whole = format === 'photo' && includeWhole === true;
  if (whole ? !Array.isArray(pointIds) || pointIds.length > 0 : !goodIds(pointIds) || (format === 'photo' && pointIds.length !== 1)) return NO_POINTS;
  if (await rateLimited(`media-copy:${userId}`, ...LIMITS.mediaCopiesPerUser)) return { error: SLOW_DOWN, code: 'RATE_LIMITED' };
  const made = await db.transaction(async (tx): Promise<{ ok: true; id: string; replayed: boolean } | ViewpointError> => {
    const full = await projectsFull(userId, tx, true); // 잠금: 같은 사람의 만들기를 한 번에 하나씩
    const [done] = await tx.execute(sql`select id from media_projects where owner_id = ${userId} and source_request_id = ${requestId}`) as unknown as { id: string }[];
    if (done) return { ok: true, id: done.id, replayed: true };
    const src = await stored(userId, sourceId, tx);
    if (!src) return NOT_FOUND;
    if (!src.snapshot) return NO_POINTS;
    if (full) return { error: PROJECTS_FULL, code: 'LIMIT' };
    // 순서는 원본 목록의 순서
    // 전체 보기 한 장은 첫 포인트의 사진을 쓴다
    const picked = viewpointsOf(src.snapshot).filter((p): p is PhotoViewpoint => (whole || pointIds.includes(p.id)) && isPhotoViewpoint(p)).slice(0, whole ? 1 : undefined);
    if (!picked.length) return NO_POINTS;
    const invalid = new Set(invalidViewpointIds(src.snapshot));
    if (picked.some((p) => invalid.has(p.id))) return RELOCATE;
    const fileIds = [...new Set(picked.map((p) => p.source.fileId))];
    if (!fileIds.every(isUuid)) return RELOCATE;
    const assets = await tx.select().from(mediaProjectAssets).where(sql`${mediaProjectAssets.projectId} = ${sourceId} and ${mediaProjectAssets.kind} = 'image' and ${mediaProjectAssets.id} in (${sql.join(fileIds.map((v) => sql`${v}`), sql`, `)})`);
    if (assets.length !== fileIds.length) return RELOCATE;
    const ids = new Map(assets.map((a) => [a.id, randomUUID()]));
    const points = picked.map(({ origin: _o, ...p }) => ({ ...p, source: { ...p.source, fileId: ids.get(p.source.fileId)! }, origin: { pointId: p.id, hash: viewpointHash(p) } }));
    const built = viewpointSnapshot({ format, points, title: src.snapshot.work.title, creator: src.snapshot.work.creator, ...(aspect ? { aspect } : {}), includeWhole: format === 'photo' ? whole : includeWhole !== false });
    // 사진 편집(자르기 · 밝기)은 사진의 것 — 새 파일 id로 함께 옮긴다
    const edits = Object.fromEntries([...ids].flatMap(([from, to]) => { const e = src.snapshot!.photoEdits?.[from]; return e ? [[to, e] as const] : []; }));
    const snapshot = Object.keys(edits).length ? { ...built, photoEdits: edits } : built;
    const v = validateSnapshot(snapshot);
    if (!v.ok) return { error: 'These points can’t be used in that format.', code: 'BAD_INPUT' };
    const still = format !== 'video';
    const [n] = await tx.insert(mediaProjects).values({
      ownerId: userId, title: cleanTitle(input.title) ?? (src.row.title as string), aspect: snapshot.aspect, durationS: still ? STILL_SECONDS : Math.max(1, Math.round(snapshot.durationFrames / snapshot.fps)),
      template: 'blank', sourceKind: 'photos', workId: (src.row.work_id as string | null) ?? null, snapshot, kind: still ? 'image' : 'video', mode: still ? null : 'quick',
      sourceProjectId: sourceId, sourceRevision: src.row.revision as number, sourceRequestId: requestId,
    }).returning({ id: mediaProjects.id });
    await tx.insert(mediaProjectAssets).values(assets.map(({ id: old, createdAt: _c, ...a }) => ({ ...a, id: ids.get(old)!, projectId: n!.id })));
    return { ok: true, id: n!.id, replayed: false };
  });
  // format_copied (0074): 처음 만든 때만. 자료 종류는 원본 작업의 것
  if ('ok' in made && !made.replayed) await recordFlow(userId, 'format_copied', { material: (await flowOfProject(userId, sourceId))?.material ?? null, format });
  return made;
}

export type ViewpointSourceInfo = { ok: true; source: null | { id: string; title: string; changed: boolean; changes: ViewpointChange[] } };

/** 이 작업이 복사해 온 원본과 달라진 점. 원본이 없으면(직접 만든 작업 · 원본 삭제) source null */
export async function viewpointSource(userId: string, projectId: unknown): Promise<ViewpointSourceInfo | ViewpointError> {
  if (!isUuid(projectId)) return NOT_FOUND;
  const me = await stored(userId, projectId, db);
  if (!me) return NOT_FOUND;
  const srcId = me.row.source_project_id as string | null;
  const src = srcId ? await stored(userId, srcId, db) : null;
  if (!src?.snapshot || !me.snapshot) return { ok: true, source: null };
  const changes = diffViewpoints(viewpointsOf(src.snapshot), viewpointsOf(me.snapshot));
  return { ok: true, source: { id: srcId!, title: src.row.title as string, changed: (src.row.revision as number) !== (me.row.source_revision as number | null), changes } };
}

class Rollback extends Error { constructor(readonly result: ViewpointError) { super(result.code); } }

export async function reimportFromSource(userId: string, projectId: unknown, pointIds: unknown, baseRevision: unknown): Promise<{ ok: true; revision: number } | ViewpointError> {
  if (!isUuid(projectId)) return NOT_FOUND;
  if (!goodIds(pointIds)) return NO_POINTS;
  try {
    return await db.transaction(async (tx) => {
      const me = await stored(userId, projectId, tx, true);
      const srcId = me?.row.source_project_id as string | null | undefined;
      const src = srcId ? await stored(userId, srcId, tx) : null;
      if (!me?.snapshot || !src?.snapshot) throw new Rollback(NOT_FOUND);
      if (me.row.revision !== baseRevision) throw new Rollback({ error: 'This project changed somewhere else. Reload the page.', code: 'REVISION_CONFLICT' });
      const source = viewpointsOf(src.snapshot);
      const invalid = new Set(invalidViewpointIds(src.snapshot));
      const picked = source.filter((p) => pointIds.includes(p.id) && isPhotoViewpoint(p) && !invalid.has(p.id)) as PhotoViewpoint[];
      if (!picked.length) throw new Rollback(RELOCATE);
      // 원본의 파일 → 이 작업의 파일 (같은 media). 없으면 파일 행을 더한다
      const theirs = await tx.select().from(mediaProjectAssets).where(sql`${mediaProjectAssets.projectId} = ${srcId} and ${mediaProjectAssets.kind} = 'image'`);
      const mine = await tx.select().from(mediaProjectAssets).where(sql`${mediaProjectAssets.projectId} = ${projectId} and ${mediaProjectAssets.kind} = 'image'`);
      const map = new Map<string, string>();
      let assets = me.snapshot.assets;
      for (const id of new Set(picked.map((p) => p.source.fileId))) {
        const a = theirs.find((x) => x.id === id);
        if (!a) throw new Rollback(RELOCATE);
        let to = mine.find((x) => x.mediaId && x.mediaId === a.mediaId)?.id;
        if (!to) {
          to = randomUUID();
          const { id: _i, createdAt: _c, ...rest } = a;
          await tx.insert(mediaProjectAssets).values({ ...rest, id: to, projectId });
        }
        map.set(id, to);
        if (!assets.some((x) => x.id === to)) assets = [...assets, { id: to, kind: 'image' }];
      }
      // 새 파일도 "지금 쓰는 사진"이 되게 이미지 작업의 장면은 그대로 두고 자산만 더한다
      const base: ProjectSnapshot = { ...me.snapshot, assets };
      const next = reimportViewpoints(base, source, picked.map((p) => p.id), (id) => map.get(id)!);
      if (!next.ok) throw new Rollback({ error: 'These points can’t be used in that format.', code: 'BAD_INPUT' });
      const saved = await saveProjectSnapshot(userId, projectId, next.snapshot, baseRevision, tx);
      if (!saved.ok) throw new Rollback({ error: 'These points can’t be used in that format.', code: saved.code === 'conflict' ? 'REVISION_CONFLICT' : 'BAD_INPUT' });
      await tx.execute(sql`update media_projects set source_revision = ${src.row.revision as number} where id = ${projectId} and owner_id = ${userId}`);
      return { ok: true as const, revision: saved.revision };
    });
  } catch (e) {
    if (e instanceof Rollback) return e.result;
    throw e;
  }
}
