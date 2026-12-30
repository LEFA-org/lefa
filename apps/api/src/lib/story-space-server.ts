// 선택형 3D 스토리의 서버 쪽 (STORY_3D_ENABLED): 대상 버전 · 패키지 읽기와 검증 · 게시 때 고정 · 저장 때 확인 · 장면 캡처.
// 방문자 응답의 모양은 lib/story-space의 publicSpace, 저장 · 게시 흐름은 lib/story
import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { media } from '@lefa/db';
import { parsePackageFile, type PartsFile } from '@lefa/model-package';
import { isUuid } from './analytics-events';
import { story3dOn } from './creator-space';
import { db } from './db';
import { rateLimited, SLOW_DOWN } from './limits';
import { checkImage } from './media';
import { inUse } from './media-derive';
import { ownedWork } from './media-projects';
import { revisionAccess } from './queries/revisions';
import { isNotFound, mediaUrl, put, readText, remove } from './storage';
import { stripImageMetadata } from './strip-meta';
import type { StoryFile, StoryResult } from './story';
import { parseStory, visibleStory, type StoryDoc } from './story-config';
import { STORY_SPACE_LIMITS as SPACE, SPACE_BLOCK_ID, type PointStatus, type SpacePoint, type SpacePublishReport, type SpaceTarget } from './story-space-config';
import { verifyPoint, type PointSource } from './story-space-verify';
import { ownRow, workDraft, type Project, type Tx } from './work-draft';

type Exec = typeof db | Tx;
const inList = (ids: string[]) => sql.join(ids.map((i) => sql`${i}`), sql`, `);

// ── 대상 버전
/** 이 작품의 ready 버전 하나. 없으면 null */
async function readyRevision(x: Exec, workId: string, revisionId: string): Promise<SpaceTarget | null> {
  if (!isUuid(revisionId)) return null;
  const [r] = await x.execute(sql`select number from revisions where id = ${revisionId} and project_id = ${workId} and status = 'ready' and package_key is not null`) as unknown as { number: number }[];
  return r ? { revisionId, number: r.number } : null;
}

/** 스토리만 게시할 때의 대상: 현재 버전 */
export async function currentTarget(x: Exec, workId: string): Promise<SpaceTarget | null> {
  const [r] = await x.execute(sql`select rv.id, rv.number from projects pr join revisions rv on rv.id = pr.current_revision_id and rv.project_id = pr.id
    where pr.id = ${workId} and rv.status = 'ready' and rv.package_key is not null`) as unknown as { id: string; number: number }[];
  return r ? { revisionId: r.id, number: r.number } : null;
}

/** 작품 게시의 대상: 초안의 대기 버전(ready일 때) 아니면 현재 버전 */
export async function workTarget(x: Exec, userId: string, workId: string, row?: Project): Promise<SpaceTarget | null> {
  const project = row ?? await ownRow(x, userId, workId);
  if (!project) return null;
  const d = await workDraft(project, x);
  const pending = d.changed.includes('currentRevisionId') ? await readyRevision(x, workId, d.values.currentRevisionId as string) : null;
  return pending ?? await currentTarget(x, workId);
}

// ── 검증
/**
 * 버전 하나의 부품 목록. 이 작품의 ready 버전이 아니거나 패키지 파일이 없거나 깨졌으면 null.
 * 그 밖의 읽기 오류(저장소 일시 장애)는 던진다 — 게시가 모르는 채 캡처 전용이 되지 않게
 */
async function pointSource(workId: string, revisionId: string): Promise<PointSource | null> {
  if (!isUuid(revisionId)) return null;
  const [r] = await db.execute(sql`select package_key as key from revisions where id = ${revisionId} and project_id = ${workId} and status = 'ready' and package_key is not null`) as unknown as { key: string }[];
  if (!r) return null;
  const missing = (e: unknown) => { if (isNotFound(e)) return null; throw e; };
  const [manifest, parts] = await Promise.all([readText(`${r.key}/manifest.json`).catch(missing), readText(`${r.key}/parts.json`).catch(missing)]);
  if (manifest === null || parts === null) return null;
  try {
    // id_source를 모르면 안정 id가 아닌 것으로 본다
    const idSource = (JSON.parse(manifest) as { id_source?: string }).id_source === 'litor' ? 'litor' : 'file_order';
    return { revisionId, idSource, parts: parsePackageFile('parts', JSON.parse(parts)) as PartsFile };
  } catch {
    return null;
  }
}

export async function verifyPoints(workId: string, points: SpacePoint[], target: string | null): Promise<PointStatus[]> {
  const ids = [...new Set([...points.map((p) => p.source.revisionId), ...(target ? [target] : [])])];
  const sources = new Map<string, PointSource | null>();
  if (points.length) for (const id of ids) sources.set(id, await pointSource(workId, id));
  const to = target ? sources.get(target) ?? null : null;
  return points.map((p) => verifyPoint(p, sources.get(p.source.revisionId) ?? null, to));
}

/** 게시 때 고정: 장면마다 gate(ok → live, 그 밖 → capture)와 대상 버전. 초안의 source · use는 그대로 둔다. 미리보기도 같은 함수 */
export async function gateStory(workId: string, story: StoryDoc, target: string | null): Promise<StoryDoc> {
  if (!story.points?.length) return story;
  const status = await verifyPoints(workId, story.points, target);
  return {
    ...story,
    points: story.points.map((p, i) => ({ ...p, gate: status[i]!.status === 'ok' ? 'live' as const : 'capture' as const })),
    ...(target ? { model: { revisionId: target } } : {}),
  };
}

/** 방문자가 이 작품의 이 버전을 3D로 볼 수 있는지 (요청마다) */
export const canViewModel = (viewerId: string | null, workId: string) => async (revisionId: string): Promise<boolean> => {
  const a = await revisionAccess(viewerId, revisionId);
  return !!a && a.projectId === workId && a.status === 'ready' && !!a.packageKey && a.canView;
};

// ── 저장 때 확인
/** 표식 space: 1 저장: source.revisionId는 이 작품의 ready 버전, 캡처는 이 작품의 장면 캡처(scene-<workId>-). 내 파일인지는 checkRefs가 본다. null = 괜찮다 */
export async function spaceRefError(userId: string, workId: string, story: StoryDoc): Promise<string | null> {
  const points = story.points ?? [];
  if (!points.length) return null;
  const revisions = [...new Set(points.map((p) => p.source.revisionId))];
  const ready = await db.execute(sql`select id from revisions where project_id = ${workId} and status = 'ready' and id in (${inList(revisions)})`) as unknown as unknown[];
  if (ready.length !== revisions.length) return 'That 3D model version can’t be used. Reload the page and try again.';
  const captures = [...new Set(points.flatMap((p) => (p.capture ? [p.capture.mediaId] : [])))];
  if (!captures.length) return null;
  const rows = await db.execute(sql`select id from media where owner_id = ${userId} and mime like 'image/%' and storage_key like ${`${capturePrefix(userId, workId)}%`} and id in (${inList(captures)})`) as unknown as unknown[];
  return rows.length === captures.length ? null : 'A scene image is missing. Capture that scene again.';
}

// ── 장면 캡처: 작품 갤러리 · 표지 · 게시물에 넣지 않는다. 파일 이름의 작품 id로 찾아 지운다
export const capturePrefix = (userId: string, workId: string) => `media/${userId}/scene-${workId}-`;
const CAPTURE_MIME = new Set(['image/png', 'image/jpeg', 'image/webp']);

export async function uploadSceneCapture(userId: string, workId: unknown, file: unknown): Promise<StoryResult<{ file: StoryFile }>> {
  if (!isUuid(workId) || !(await ownedWork(userId, workId))) return { error: 'That work wasn’t found.', code: 'NOT_FOUND' };
  const bad = { error: 'That scene image couldn’t be saved. Capture the scene again.', code: 'BAD_INPUT' as const };
  if (!(file instanceof File) || !file.size || file.size > SPACE.captureBytes) return bad;
  if (await rateLimited(`scene-capture:${userId}`, ...SPACE.captureUpload)) return { error: SLOW_DOWN, code: 'RATE_LIMITED' };
  const checked = await checkImage(file);
  if (!checked.ok || !CAPTURE_MIME.has(checked.image.mime) || Math.max(checked.image.width, checked.image.height) > SPACE.captureEdge) return bad;
  const { image } = checked;
  const bytes = stripImageMetadata(image.bytes, image.mime);
  if (!bytes) return bad;
  // 게시하지 않아도 정리한다. 한도를 세기 전에 — 지울 수 있는 것 때문에 막히지 않게
  await sweepCaptures(userId, workId);
  const key = `${capturePrefix(userId, workId)}${randomUUID()}.${image.ext}`;
  await put(key, bytes);
  const id = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`scene-capture:${workId}`}, 0))`); // 함께 올려도 한도를 넘지 않게
    const [r] = await tx.execute(sql`select count(*)::int as n from media where owner_id = ${userId} and storage_key like ${`${capturePrefix(userId, workId)}%`}`) as unknown as { n: number }[];
    if (r!.n >= SPACE.capturesPerWork) return null;
    const [m] = await tx.insert(media).values({ ownerId: userId, kind: 'snapshot', storageKey: key, mime: image.mime, width: image.width, height: image.height, bytes: bytes.length }).returning({ id: media.id });
    return m!.id;
  });
  if (!id) { await remove(key).catch(() => {}); return { error: 'This work has too many scene images. Try again tomorrow.', code: 'BAD_INPUT' }; }
  return { ok: true, file: { id, url: mediaUrl(key), width: image.width, height: image.height, video: false, poster: null } };
}

/** 어디에도 안 쓰는 이 작품의 캡처를 지운다. keepHours 안에 올린 것은 남긴다 (찍고 아직 저장하지 않은 것) */
async function dropCaptures(userId: string, workId: string, keepHours: number) {
  if (!isUuid(workId)) return;
  const rows = await db.execute(sql`delete from media m where m.owner_id = ${userId} and m.storage_key like ${`${capturePrefix(userId, workId)}%`}
    and m.created_at <= now() - make_interval(hours => ${keepHours}) and not ${inUse(sql`m.id`)} returning m.storage_key`) as unknown as { storage_key: string }[];
  for (const r of rows) await remove(r.storage_key).catch(() => {});
}
/** 게시 뒤 · 캡처를 올릴 때의 정리. 실패해도 하던 일은 그대로 간다 */
export const sweepCaptures = (userId: string, workId: string) =>
  dropCaptures(userId, workId, SPACE.captureKeepHours).catch((e) => console.error('[story-space] could not sweep captures', workId, e));
/** 작품을 지운 뒤 (스토리 줄이 함께 지워져 캡처를 쓰는 곳이 없다) */
export const dropWorkCaptures = (userId: string, workId: string) => dropCaptures(userId, workId, 0);

// ── 화면이 쓰는 것. 주인인지는 checkStorySpace만 여기서 보고, 나머지는 부르는 쪽이 먼저 본다
export type SpaceCheck = { target: SpaceTarget | null; points: PointStatus[]; comments: Record<string, number> };

const draftOf = async (workId: string): Promise<StoryDoc | null> => {
  const [r] = await db.execute(sql`select draft from work_stories where work_id = ${workId}`) as unknown as { draft: unknown }[];
  const p = r ? parseStory(r.draft) : null;
  return p?.ok ? p.story : null;
};

/** 초안의 장면마다: 게시하면 쓸 버전에서의 상태와 감상 수 (지우기 전에 보여 준다) */
export async function checkStorySpace(userId: string, workId: unknown): Promise<StoryResult<SpaceCheck>> {
  if (!isUuid(workId) || !(await ownedWork(userId, workId))) return { error: 'That work wasn’t found.', code: 'NOT_FOUND' };
  const target = await workTarget(db, userId, workId);
  const points = (await draftOf(workId))?.points ?? [];
  const counts = await db.execute(sql`select point_id, count(*)::int as n from comments where target_kind = 'project' and target_id = ${workId} and story_block_id = ${SPACE_BLOCK_ID} and deleted_at is null group by point_id`) as unknown as { point_id: string; n: number }[];
  return { ok: true, target, points: await verifyPoints(workId, points, target?.revisionId ?? null), comments: Object.fromEntries(counts.map((c) => [c.point_id, c.n])) };
}

/** 편집 화면: 장면을 찍을 버전과 지금(게시하면 적용될) 3D 공개 설정 */
export async function spaceEditor(userId: string, workId: string, row: Project): Promise<{ target: SpaceTarget | null; viewModel: SpacePublishReport['viewModel'] }> {
  const d = await workDraft(row);
  return { target: await workTarget(db, userId, workId, row), viewModel: d.values['permissions.viewModel'] as SpacePublishReport['viewModel'] };
}

/** 게시 확인: 장면마다 3D로 · 캡처로 나가는지, 빠지는지 (게시가 쓰는 visibleStory · 검증 그대로). 장면이 없거나 꺼져 있으면 null */
export async function publishReport(workId: string, viewModel: SpacePublishReport['viewModel'], target: SpaceTarget | null): Promise<SpacePublishReport | null> {
  const draft = story3dOn() ? await draftOf(workId) : null;
  if (!draft?.points?.length) return null;
  const out = visibleStory(draft);
  const shown = new Set((out.points ?? []).map((p) => p.id));
  const status = await verifyPoints(workId, draft.points, target?.revisionId ?? null);
  const display3d = draft.display3d ?? 'capture';
  return {
    scenes: draft.points.map((p, i) => ({
      pointId: p.id, title: p.title,
      out: !shown.has(p.id) ? 'omitted' : display3d === 'live' && viewModel !== 'nobody' && p.use === 'live' && status[i]!.status === 'ok' ? 'live' : 'capture',
      ...(shown.has(p.id) ? {} : { omitted: p.hidden ? 'hidden' as const : p.capture ? 'hidden_block' as const : 'no_capture' as const }),
      status: status[i]!.status, ...(status[i]!.reason ? { reason: status[i]!.reason } : {}),
    })),
    display3d, viewModel, target, tour: out.tour?.steps.length ?? 0,
  };
}
