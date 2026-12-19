// Photo Mode → Media Lab 이미지 프로젝트 (D30 · 0067): 촬영한 사진(photo_results)으로 이미지 프로젝트를 만들고, 편집기에서 다시 촬영한 사진으로 바꾼다.
// - 만들기(createImageProject): mode 'rebuild' = 같은 촬영 설정(ShotSnapshot)으로 3D 장면을 다시 그린다(조명 · 시점을 고칠 수 있다) · 'backdrop' = 촬영한 PNG를 배경 사진으로 쓴다.
//   모델 버전이 바뀌었거나(model_changed) 접근할 수 없거나(unavailable) Media Lab 장면으로 재현할 수 없거나(not_reproducible) 설정이 꺼져 있으면 backdrop으로 자동 대체하고 까닭(reason)을 남긴다.
// - 촬영 설정은 복사하지 않는다: media_projects.photo_result_id가 photo_results를 가리키고 로더가 거기서 읽는다. 장면 그래프에는 그 설정에서 계산한 카메라 · 환경이 들어간다.
// - 다시 촬영(replaceProjectPhoto): 장면의 글자 · 보정 · 후처리는 그대로 두고 사진(카메라 · 환경 또는 배경 사진)과 연결만 바꾼다.
// 주인만(남의 것은 NOT_FOUND). 이 파일의 타입은 웹도 읽는다 (타입만 — DB · node 모듈을 가져오지 않는 import type으로).
import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { mediaProjectAssets, mediaProjects } from '@lefa/db';
import { isUuid, recordEvent } from './analytics-events';
import { db } from './db';
import { rateLimited, SLOW_DOWN } from './limits';
import { recordMedia } from './media-events';
import { projectsFull } from './media-projects';
import { cleanTitle, PROJECTS_FULL, PROJECTS_MAX, STILL_SECONDS, TITLE_MAX } from './media-project-config';
import { loadProjectSnapshot, saveProjectSnapshot } from './media-project-save';
import { checkStill, stillNormalize, validateSnapshot, type MediaAspect, type ProjectSnapshot } from './media-scene';
import { decideMode, exactAspect, nearestAspect, photoSnapshot, swapPhoto } from './photo/photo-rebuild';
import { parseShotSnapshot, type ShotSnapshot } from './photo';
import type { PhotoError } from './photo-results';
import { PHOTO_IMAGE_PROJECT_CONFIG, REQUEST_ID, type PhotoSourceMode, type PhotoSourceReason } from './photo-results-config';
import { mediaUrl } from './storage';
import { SAMPLE_COPY_TAG, shootable } from './visibility';

export type { PhotoSourceMode, PhotoSourceReason };

/** 만들기 입력: requestId = 브라우저가 누를 때 만든 멱등 키 (같은 값을 다시 보내면 처음 프로젝트를 돌려준다) */
export type CreateImageProjectInput = { resultId: string; requestId: string };
export type CreateImageProjectOutcome = { ok: true; projectId: string; mode: PhotoSourceMode; reason?: PhotoSourceReason; /** 같은 요청의 다시 보내기 — 새로 만들지 않았다 */ replayed: boolean } | PhotoError;
export type ReplaceProjectPhotoOutcome = { ok: true; mode: PhotoSourceMode; reason?: PhotoSourceReason; /** 새 프로젝트 revision (다음 저장의 기준) */ revision: number; /** 이미 그 사진이었다 */ replayed: boolean } | PhotoError;

/**
 * 편집기의 "3D 촬영에서 가져왔어요" 카드가 읽는 요약 (로더 photoSource). 촬영에서 온 프로젝트가 아니면 null.
 * thumbUrl = 촬영한 사진(파일이 사라졌으면 null) · modelVersion = 찍은 모델 버전 번호 · modelVersionNow = 작품의 지금 버전 번호 (둘이 다르면 "이전 버전에서 찍은 사진")
 */
export type PhotoSourceSummary = {
  resultId: string; mode: PhotoSourceMode; reason: PhotoSourceReason | null; thumbUrl: string | null; width: number | null; height: number | null;
  modelVersion: number | null; modelVersionNow: number | null;
  /** 찍은 작품 (다시 촬영 · 작품에 사용이 이 작품으로 열린다) */ workId: string | null;
  /** 샘플 모델을 찍은 것이면 그 샘플 작품 id — 가져온 숨은 작품에는 "작품에 사용"이 없다 */ sampleId: string | null;
};


const fail = (code: PhotoError['code'], error: string, more: Partial<PhotoError> = {}): PhotoError => ({ error, code, ...more });
const NOT_FOUND = fail('NOT_FOUND', 'We couldn’t find that photo.');
const BAD = fail('BAD_INPUT', 'That photo can’t be opened in Media. Try again.');
type Row = Record<string, unknown>;
type Exec = Pick<typeof db, 'execute'>;

/** 촬영 결과 하나와 그 작품의 지금 모델 — 주인만 (남의 것 · 작품이 아닌 것은 null) */
type Source = {
  resultId: string; workId: string; workTitle: string; shot: ShotSnapshot; width: number; height: number; mediaId: string | null; mediaBytes: number | null; hasFile: boolean;
  revisionId: string | null; revisionNumber: number | null; revisionReady: boolean; currentRevisionId: string | null; currentNumber: number | null;
  /** 샘플 복사본(media-sample-copy)에서 찍었다 — 원작자 표기(CC BY)가 프로젝트에 따라 붙는다. sampleId = 원래 샘플 작품 */
  sampleId: string | null;
};
async function sourceOf(userId: string, resultId: unknown, x: Exec): Promise<Source | null> {
  if (!isUuid(resultId)) return null;
  const [r] = await x.execute(sql`select r.id, r.project_id, r.snapshot, r.width, r.height, r.media_id, m.bytes::float8 as bytes, m.storage_key, r.revision_id, pr.title, pr.current_revision_id,
      rv.number as rv_number, (rv.status = 'ready' and rv.package_key is not null and coalesce((rv.capabilities->>'view3d')::boolean, true)) as rv_ready, cur.number as cur_number,
      (select substr(sc, ${SAMPLE_COPY_TAG.length + 1}) from unnest(pr.tags) sc where sc like ${SAMPLE_COPY_TAG + '%'} limit 1) as sample_id
    from photo_results r join projects pr on pr.id = r.project_id and pr.owner_id = r.owner_id and ${shootable('pr')}
    left join media m on m.id = r.media_id left join revisions rv on rv.id = r.revision_id left join revisions cur on cur.id = pr.current_revision_id
    where r.id = ${resultId} and r.owner_id = ${userId}`) as unknown as Row[];
  if (!r) return null;
  const parsed = parseShotSnapshot(r.snapshot);
  if (!parsed.ok) return null;
  return { resultId: r.id as string, workId: r.project_id as string, workTitle: r.title as string, shot: parsed.snapshot, width: Number(r.width), height: Number(r.height), mediaId: (r.media_id as string | null) ?? null,
    mediaBytes: r.bytes == null ? null : Number(r.bytes), hasFile: !!r.storage_key, revisionId: (r.revision_id as string | null) ?? null, revisionNumber: r.rv_number == null ? null : Number(r.rv_number), revisionReady: !!r.rv_ready,
    currentRevisionId: (r.current_revision_id as string | null) ?? null, currentNumber: r.cur_number == null ? null : Number(r.cur_number),
    sampleId: typeof r.sample_id === 'string' && r.sample_id ? r.sample_id : null };
}

/** 프로젝트의 비율: rebuild는 촬영의 비율(4종에 들어야 한다), backdrop은 사진 비율에 가장 가까운 4종 */
const aspectFor = (s: Source, mode: PhotoSourceMode): MediaAspect => (mode === 'rebuild' ? exactAspect(s.shot) : null) ?? nearestAspect(s.width / s.height);

/**
 * 새 파일 행 (프로젝트 파일 목록): rebuild = 작품의 모델 버전 하나 · backdrop = 촬영한 PNG (같은 파일을 가리킨다 — 복사 없음).
 * 샘플 복사본에서 찍었으면 원작자 표기(CC BY)가 따라간다: 모델 행에 sample 표시(프로젝트의 model.credit이 읽는다). backdrop은 장면에 모델이 없으니
 * 장면에 쓰이지 않는 모델 행(creditOnly)을 하나 더 둔다 — 표기 줄은 미리보기 · 내보내기에 늘 그려진다
 */
function assetRows(s: Source, mode: PhotoSourceMode, id: string): Omit<typeof mediaProjectAssets.$inferInsert, 'projectId'>[] {
  const sample = s.sampleId ? { sample: true, sampleWorkId: s.sampleId } : {};
  if (mode === 'rebuild') return [{ id, kind: 'model', name: s.workTitle, revisionId: s.revisionId, status: 'ready', meta: { version: s.revisionNumber, from: 'work', ...sample }, position: 0 }];
  const photo = { id, kind: 'image' as const, name: '', mediaId: s.mediaId, bytes: s.mediaBytes, status: 'ready' as const, meta: { from: 'photo', resultId: s.resultId }, position: 0 };
  return s.sampleId ? [photo, { kind: 'model', name: s.workTitle, revisionId: s.revisionId, status: 'ready', meta: { version: s.revisionNumber, from: 'work', ...sample, creditOnly: true }, position: 1 }] : [photo];
}

/** 장면 그래프 (검증까지) — 만들 수 없으면 null */
async function snapshotFor(userId: string, s: Source, mode: PhotoSourceMode, assetId: string, aspect: MediaAspect, x: Exec): Promise<ProjectSnapshot | null> {
  const [who] = await x.execute(sql`select display_name from profiles where user_id = ${userId}`) as unknown as { display_name: string | null }[];
  const snap = photoSnapshot({ shot: s.shot, mode, aspect, assetId, photoRatio: s.width / s.height, title: s.workTitle, creator: who?.display_name ?? null });
  if (!snap) return null;
  const clean = stillNormalize(snap);
  if (checkStill(clean).length) return null;
  const v = validateSnapshot(clean);
  return v.ok ? v.snapshot : null;
}

class SaveFailed extends Error { constructor(readonly code: string) { super(`replaceProjectPhoto: ${code}`); } }
const eventDetail = (d: { mode: PhotoSourceMode; reason?: PhotoSourceReason }) => (d.reason ? `${d.mode}.${d.reason}` : d.mode);

/**
 * 촬영한 사진으로 이미지 프로젝트를 만든다. 순서: 입력 → (같은 요청이면 처음 프로젝트) → 내 촬영 → 시작 방식 → 한도 → tx(프로젝트 수 잠금 → 프로젝트 · 파일 · 장면).
 * 프로젝트는 작품 소속(work_id), 이름은 작품 제목. 촬영 설정은 복사하지 않고 photo_result_id로 가리킨다
 */
export async function createImageProject(userId: string, raw: unknown): Promise<CreateImageProjectOutcome> {
  const i = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  if (!isUuid(i.resultId)) return NOT_FOUND;
  if (typeof i.requestId !== 'string' || !REQUEST_ID.test(i.requestId)) return fail('BAD_INPUT', BAD.error, { field: 'requestId' });
  const requestId = i.requestId;
  const [prev] = await db.execute(sql`select id, photo_result_id, photo_mode, photo_reason from media_projects where owner_id = ${userId} and photo_request_id = ${requestId}`) as unknown as Row[];
  if (prev) {
    if (prev.photo_result_id !== i.resultId) return fail('BAD_INPUT', BAD.error, { field: 'requestId' });
    return { ok: true, projectId: prev.id as string, mode: prev.photo_mode as PhotoSourceMode, ...(prev.photo_reason ? { reason: prev.photo_reason as PhotoSourceReason } : {}), replayed: true };
  }
  const src = await sourceOf(userId, i.resultId, db);
  if (!src) return NOT_FOUND;
  const decided = decideMode(src);
  if (!decided) return fail('IMAGE_MISSING', 'This photo’s image is gone, so it can’t be opened in Media. Take it again.');
  if (await rateLimited(`photo-ml:${userId}`, PHOTO_IMAGE_PROJECT_CONFIG.createsPerWindow, PHOTO_IMAGE_PROJECT_CONFIG.createWindowMs)) return fail('RATE_LIMITED', SLOW_DOWN);
  const aspect = aspectFor(src, decided.mode);
  const assetId = randomUUID();
  const snapshot = await snapshotFor(userId, src, decided.mode, assetId, aspect, db);
  // 장면을 못 만들면(설정이 이 판의 Media Lab과 맞지 않는다) 사진으로
  const final = snapshot ? { ...decided, snapshot, assetId, aspect } : src.hasFile ? await (async () => {
    const aid = randomUUID(); const a = aspectFor(src, 'backdrop'); const sn = await snapshotFor(userId, src, 'backdrop', aid, a, db);
    return sn ? { mode: 'backdrop' as const, reason: 'not_reproducible' as const, snapshot: sn, assetId: aid, aspect: a } : null;
  })() : null;
  if (!final) return fail('BAD_INPUT', BAD.error);
  const title = cleanTitle(src.workTitle) ?? cleanTitle(src.workTitle.slice(0, TITLE_MAX)) ?? PHOTO_IMAGE_PROJECT_CONFIG.fallbackTitle;
  let id: string | null = null;
  try {
    id = await db.transaction(async (tx) => {
      if (await projectsFull(userId, tx, true)) return null;
      const [p] = await tx.insert(mediaProjects).values({ ownerId: userId, title, aspect: final.aspect, durationS: STILL_SECONDS, template: 'blank', sourceKind: 'work', workId: src.workId,
        modelRevisionId: final.mode === 'rebuild' ? src.revisionId : null, kind: 'image', mode: 'quick', snapshot: final.snapshot,
        photoResultId: src.resultId, photoMode: final.mode, photoReason: 'reason' in final && final.reason ? final.reason : null, photoRequestId: requestId }).returning({ id: mediaProjects.id });
      await tx.insert(mediaProjectAssets).values(assetRows(src, final.mode, final.assetId).map((a) => ({ ...a, projectId: p!.id })));
      return p!.id;
    });
  } catch (e) {
    // 같은 요청 id가 동시에 들어갔다 (주인마다 유일 인덱스) — 먼저 들어간 프로젝트를 돌려준다
    const err = e as { code?: string; cause?: { code?: string } };
    if (err.code === '23505' || err.cause?.code === '23505') {
      const [again] = await db.execute(sql`select id, photo_result_id, photo_mode, photo_reason from media_projects where owner_id = ${userId} and photo_request_id = ${requestId}`) as unknown as Row[];
      if (again && again.photo_result_id === src.resultId) return { ok: true, projectId: again.id as string, mode: again.photo_mode as PhotoSourceMode, ...(again.photo_reason ? { reason: again.photo_reason as PhotoSourceReason } : {}), replayed: true };
    }
    throw e;
  }
  if (!id) return fail('LIMIT', PROJECTS_FULL, { params: { n: PROJECTS_MAX } });
  const reason = 'reason' in final ? final.reason : undefined;
  await recordMedia(userId, 'media_project_created', { project: id, detail: 'work' });
  await recordEvent({ kind: 'photo_to_medialab', ownerId: userId, viewerId: userId, target: { kind: 'project', id: src.workId }, detail: eventDetail({ mode: final.mode, ...(reason ? { reason } : {}) }) });
  return { ok: true, projectId: id, mode: final.mode, ...(reason ? { reason } : {}), replayed: false };
}

/**
 * 편집기의 "다시 촬영"이 끝났을 때: 이 이미지 프로젝트의 사진을 새 촬영 결과로. 촬영에서 온 내 이미지 프로젝트와 같은 작품의 내 촬영만 (아니면 NOT_FOUND).
 * 장면의 글자 · 보정 · 후처리는 그대로, 사진 장면(모델 또는 배경 사진)과 프로젝트 비율은 그대로 두고 새 촬영의 카메라 · 환경(또는 새 사진)으로. 같은 사진이면 아무것도 쓰지 않는다 (replayed)
 */
export async function replaceProjectPhoto(userId: string, projectId: unknown, resultId: unknown): Promise<ReplaceProjectPhotoOutcome> {
  if (!isUuid(projectId)) return NOT_FOUND;
  const [mp] = await db.execute(sql`select id, kind, work_id, photo_result_id, photo_mode, photo_reason, revision from media_projects where id = ${projectId} and owner_id = ${userId}`) as unknown as Row[];
  if (!mp || mp.kind !== 'image') return NOT_FOUND;
  if (!mp.photo_result_id) return fail('BAD_INPUT', BAD.error, { field: 'projectId' });
  const src = await sourceOf(userId, resultId, db);
  if (!src || mp.work_id !== src.workId) return NOT_FOUND;
  if (mp.photo_result_id === src.resultId) return { ok: true, mode: mp.photo_mode as PhotoSourceMode, ...(mp.photo_reason ? { reason: mp.photo_reason as PhotoSourceReason } : {}), revision: Number(mp.revision), replayed: true };
  const loaded = await loadProjectSnapshot(userId, projectId);
  if (!loaded) return NOT_FOUND;
  const current = loaded.snapshot; const aspect = current.aspect;
  let decided = decideMode(src, { projectAspect: aspect });
  if (!decided) return fail('IMAGE_MISSING', 'This photo’s image is gone, so it can’t be used. Take it again.');
  const build = async (mode: PhotoSourceMode) => { const aid = randomUUID(); const sn = await snapshotFor(userId, src, mode, aid, aspect, db); return sn ? { aid, sn } : null; };
  let made = await build(decided.mode);
  if (!made && src.hasFile) { decided = { mode: 'backdrop', reason: 'not_reproducible' }; made = await build('backdrop'); }
  if (!made) return fail('BAD_INPUT', BAD.error);
  const next = swapPhoto(current, made.sn);
  const mode = decided.mode; const reason = decided.reason ?? null;
  const out = await db.transaction(async (tx): Promise<ReplaceProjectPhotoOutcome> => {
    const [lock] = await tx.execute(sql`select revision, photo_result_id from media_projects where id = ${projectId} and owner_id = ${userId} for update`) as unknown as Row[];
    if (!lock) return NOT_FOUND;
    // 파일 행: 새것을 넣고, 바뀐 장면이 더는 쓰지 않는 옛 사진 · 모델 행은 뺀다 (사진 파일 자체는 촬영 결과가 가진다 — 지우지 않는다)
    const oldRefs = current.scenes[0]!.assetRefs;
    await tx.execute(sql`delete from media_project_assets where project_id = ${projectId} and kind = 'model' and coalesce((meta->>'creditOnly')::boolean, false)`); // 샘플의 원작자 표기용 모델 행은 새 것으로
    await tx.insert(mediaProjectAssets).values(assetRows(src, mode, made!.aid).map((a) => ({ ...a, projectId: projectId as string })));
    const saved = await saveProjectSnapshot(userId, projectId, next, Number(lock.revision), tx);
    if (!saved.ok) throw new SaveFailed(saved.code);
    if (oldRefs.length) await tx.execute(sql`delete from media_project_assets where project_id = ${projectId} and id in (${sql.join(oldRefs.map((a) => sql`${a}`), sql`, `)})`);
    await tx.execute(sql`update media_projects set photo_result_id = ${src.resultId}, photo_mode = ${mode}, photo_reason = ${reason}, model_revision_id = ${mode === 'rebuild' ? src.revisionId : null} where id = ${projectId} and owner_id = ${userId}`);
    return { ok: true, mode, ...(reason ? { reason } : {}), revision: saved.revision, replayed: false };
  }).catch((e) => {
    if (!(e instanceof SaveFailed)) throw e;
    // 열려 있던 편집기가 먼저 저장했다 (conflict) · 만든 장면이 검증을 못 넘었다 (invalid) · 그 사이 지워졌다
    return e.code === 'conflict' ? fail('GALLERY_CHANGED', 'This project changed somewhere else. Reload the page to see the latest.') : e.code === 'not_found' ? NOT_FOUND : fail('BAD_INPUT', BAD.error);
  });
  if ('ok' in out) await recordEvent({ kind: 'photo_reshoot_from_editor', ownerId: userId, viewerId: userId, target: { kind: 'project', id: src.workId }, detail: eventDetail({ mode, ...(reason ? { reason } : {}) }) });
  return out;
}

/** 편집기 카드의 요약 (로더 photoSource). 촬영에서 온 내 프로젝트가 아니면 null */
export async function photoSourceOf(userId: string, projectId: string, x: Exec = db): Promise<PhotoSourceSummary | null> {
  const [r] = await x.execute(sql`select mp.photo_result_id, mp.photo_mode, mp.photo_reason, r.width, r.height, r.project_id as work_id, m.storage_key, rv.number as rv_number, cur.number as cur_number,
      (select substr(sc, ${SAMPLE_COPY_TAG.length + 1}) from unnest(pr.tags) sc where sc like ${SAMPLE_COPY_TAG + '%'} limit 1) as sample_id
    from media_projects mp join photo_results r on r.id = mp.photo_result_id left join media m on m.id = r.media_id left join revisions rv on rv.id = r.revision_id
    left join projects pr on pr.id = r.project_id left join revisions cur on cur.id = pr.current_revision_id
    where mp.id = ${projectId} and mp.owner_id = ${userId} and r.owner_id = ${userId}`) as unknown as Row[];
  if (!r || !r.photo_mode) return null;
  return { resultId: r.photo_result_id as string, mode: r.photo_mode as PhotoSourceMode, reason: (r.photo_reason as PhotoSourceReason | null) ?? null, thumbUrl: r.storage_key ? mediaUrl(r.storage_key as string) : null,
    width: r.width == null ? null : Number(r.width), height: r.height == null ? null : Number(r.height), modelVersion: r.rv_number == null ? null : Number(r.rv_number), modelVersionNow: r.cur_number == null ? null : Number(r.cur_number), workId: (r.work_id as string | null) ?? null,
    sampleId: typeof r.sample_id === 'string' && r.sample_id ? r.sample_id : null };
}
