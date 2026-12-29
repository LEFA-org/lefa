// Media Lab v2 내보내기 (D4 MLX01 · MLX02 · MLS06a ~ d · MLS05): 프로젝트 스냅샷으로 만드는 이미지 · 영상의 자리(media_jobs) · 다시 하기 · 지우기.
// 그리기는 지금 Media Lab처럼 브라우저가 한다 (apps/web lib/media/scene-render) — 서버는 한도 · 한 번에 하나 · 상태만 (lib/media-jobs reserveJob을 그대로 쓴다).
// 작품의 회전 영상(startJob)과 다른 점: 작품이 없어도 된다(샘플 · 사진만), 모델은 프로젝트가 고정한 버전, 설정은 settings.v2 (화질 · fps · 길이 · 프로젝트 revision).
// 지우기는 목록에서만 뺀다 (settings.removed) — 이번 달 사용량은 그대로 (지워서 한도를 돌려받지 않는다). 파일은 기본으로 서버에 없고, 계정에 보관한 사본(lib/media-outputs)은 함께 지운다
// 얼린 스냅샷 (API-08 · D-06): 시작할 때 그릴 스냅샷(검증 · 크기 한도)을 작업 줄의 snapshot 열에 그대로 둔다 — 그리는 탭은 결과로 받은 그 스냅샷을 그리고,
// Try again은 지금 프로젝트가 아니라 그 스냅샷으로 다시 그린다. 얼린 것이 없는 예전 작업은 지금 프로젝트로 (예전과 같다)
// 예외 하나 (PRD R14): 쓸 수 없게 된 파일의 자리에는 지금 프로젝트의 같은 자리에 있는 파일을 넣는다 (media-scene/swap-failed)
import { createHash } from 'node:crypto';
import { unconfirmedParts } from './media-scene/film';
import { loadProjectSnapshot, tooLarge } from './media-project-save';
import { sql } from 'drizzle-orm';
import { isUuid } from './analytics-events';
import { db } from './db';
import { EXPORT_FPS, EXPORT_LIMITS, EXPORT_QUALITIES, exportMaxSecondsFor, type ExportQuality } from './media-export/config';
import { cleanSettings, reserveJob, type ActiveJob, type MediaSettings } from './media-jobs';
import type { MediaUsage } from './media-limits';
import { dropJobOutputs } from './media-outputs';
import { formatFits, isAspect, isFormat, isKind, type MediaAspect, type MediaFormat, type MediaKind } from './media-config';
import type { ProjectDetail } from './media-projects';
import { STILL_FRAME, checkStill, failedAssetOf, swapFailedFiles, usedFileIds, validateSnapshot, type ProjectSnapshot } from './media-scene';
import { outroFrames, outroLogoOf, outroOptsOf, withOutro } from './media-scene/outro';
import { closingLineState } from './media-scene/closing-line';
import { carouselSize, carouselSlides, isCarouselAspect, type CarouselAspect } from './media-scene/photo-p3';
import { isPhotoTemplate } from './media-scene/photo-templates';

type Exec = Pick<typeof db, 'execute'>;

/** 그리는 쪽이 알아야 할 파일: 스냅샷의 자산 id(= media_project_assets 줄 id) → 모델 버전 · 파일 주소 */
export type ExportAsset = { id: string; kind: 'model' | 'image' | 'video' | 'audio'; name: string; status: 'ready' | 'pending' | 'failed'; revisionId: string | null; url: string | null;
  /** 샘플 모델의 원작자 표기 — 이 모델이 나오는 파일에 늘 그린다 (scene-render) */
  credit?: string | null;
  /** 장면에 쓰이지 않아도 표기 줄을 그린다 (project.model.creditOnly) */
  creditOnly?: boolean;
  /** 영상이면 코덱 · 크기 · 길이(초) — 내보내기 확인 · 되풀이 계산 */
  codec?: string | null; width?: number | null; height?: number | null; durationS?: number | null };
/** creator = 표시 이름 · handle = 공개 핸들(@ 없이, 첫 게시 전에는 null) — 엔딩 카드의 "Designed by" */
export type ExportSource = { project: ProjectDetail; snapshot: ProjectSnapshot; revision: number; stored: boolean; assets: ExportAsset[]; creator: string | null; handle: string | null };

/** 내보낼 프로젝트 · 스냅샷 · 파일. 주인 것만 (아니면 null) */
export async function exportSource(userId: string, id: unknown, x: Exec = db): Promise<ExportSource | null> {
  const loaded = await loadProjectSnapshot(userId, id, x); // 편집기와 같은 스냅샷 (저장된 것, 없으면 처음 모습)
  if (!loaded) return null;
  const project = loaded.project;
  const [[m], [who]] = await Promise.all([
    x.execute(sql`select a.id, a.revision_id from media_project_assets a where a.project_id = ${project.id} and a.kind = 'model' order by a.position limit 1`) as unknown as Promise<{ id: string; revision_id: string | null }[]>,
    x.execute(sql`select display_name, handle from profiles where user_id = ${userId}`) as unknown as Promise<{ display_name: string | null; handle: string | null }[]>,
  ]);
  const creator = who?.display_name ?? null;
  const model: ExportAsset[] = m && project.model ? [{ id: m.id, kind: 'model', name: project.model.title, revisionId: project.model.revisionId,
    status: project.model.state === 'ready' ? 'ready' : project.model.state === 'converting' ? 'pending' : 'failed', url: null, credit: project.model.credit, ...(project.model.creditOnly ? { creditOnly: true } : {}) }] : [];
  const assets: ExportAsset[] = [...model, ...project.assets.map((a) => ({ id: a.id, kind: a.kind, name: a.name, status: a.status, revisionId: null, url: a.url,
    ...(a.kind === 'video' ? { codec: a.codec ?? null, width: a.width ?? null, height: a.height ?? null, durationS: a.durationS } : {}),
    ...(a.kind === 'image' && a.width && a.height ? { width: a.width, height: a.height } : {}) }))];
  return { project, snapshot: loaded.snapshot, revision: loaded.revision, stored: loaded.stored, assets, creator, handle: who?.handle?.trim() || null };
}

/** settings.v2: 이 내보내기를 만든 설정 (Try again · "This export" 표) */
export type ExportSettingsV2 = { quality: ExportQuality; fps: number; frames: number; seconds: number; projectRevision: number; frame: number | null;
  /** Photo carousel (실물 창작자 P3): 장면마다 이미지 한 장을 이 탭에서 그려 zip으로 묶는다. 한 번 = 이미지 1개 (kind는 image · frames = 슬라이드 수). 없으면 한 장짜리 스틸 · 영상 */
  carousel?: { slides: number; width: number; height: number };
  /** 브랜드 엔딩 크레딧 (영상만 · 없으면 엔딩 옵션을 보내지 않은 작업): 켬 · 끔, 내 로고 사용, 덧붙은 초 (끄면 0). 카드 장면은 이 작업에 얼린 스냅샷 안에 있다 */
  outro?: { lefa: boolean; logo: boolean; seconds: number } };
export type ExportJobSettings = MediaSettings & { v2: ExportSettingsV2; removed?: boolean };
export const exportSettingsOf = (s: unknown): ExportSettingsV2 | null => {
  const v = (s as { v2?: ExportSettingsV2 } | null)?.v2;
  return v && typeof v === 'object' && typeof v.frames === 'number' ? v : null;
};

export type ExportStartInput = { mediaProjectId: string; kind: MediaKind; format: MediaFormat; aspect: MediaAspect; quality: ExportQuality; fps: number; frame?: number | null;
  /** true면 Photo carousel: kind image · 비율 4:5 또는 1:1 · 장면마다 한 장 (최대 10장) — 월 이미지 한도는 1개만 쓴다 */
  carousel?: boolean;
  /** 영상 끝에 브랜드 엔딩 카드(3초)를 덧붙인다 — lefa: "Made with LEFA" 엔딩, logo: 내 로고(브랜드 프리셋의 로고)도 카드에. 없으면 엔딩 없이 (예전 큐 · 앱 호환). 영상만 */
  outro?: { lefa: boolean; logo: boolean };
  /** 대기열: 걸어 둔 때의 판. 차례가 늦게 와도 그때의 스냅샷 · 모델 버전으로 만든다 (PRD v3.1 R06). 파일 · 권한은 지금 다시 확인한다 */
  requested?: { snapshot: unknown; projectRevision: number; modelRevisionId: string | null } };
export type ExportStartResult =
  | { ok: true; jobId: string; token: string; revisionId: string | null; usage: MediaUsage; settings: ExportJobSettings;
      /** 이 작업에 얼린 스냅샷 — 그리는 탭은 이것을 그린다 (편집기 · 화면이 들고 있던 것이 아니라) */
      snapshot: ProjectSnapshot;
      /** Try again만: 그 스냅샷이 쓸 파일 (바꿔 넣은 새 파일 · 고정한 모델 버전 — 화면이 들고 있던 목록은 예전 것일 수 있다) */
      assets?: ExportAsset[] }
  | { error: string; code: 'not_found' | 'no_model' | 'bad_input' | 'busy' | 'limit'; active?: ActiveJob; same?: boolean; usage?: MediaUsage };

const BAD: ExportStartResult = { error: 'Some of those settings can’t be used. Check them and try again.', code: 'bad_input' };
const OUTRO_TOO_LONG: ExportStartResult = { error: 'This video is too long for the ending. Turn it off or shorten the video.', code: 'bad_input' };
const OUTRO_NO_LOGO: ExportStartResult = { error: 'Add a logo in Saved kits to use this.', code: 'bad_input' };

/** 얼릴 스냅샷: 검증(예전 판은 지금 판으로) · 크기 한도(편집기 저장과 같은 EDITOR_CONFIG.maxSnapshotBytes) · 해시. 안 되면 사람에게 보일 말 */
export function freezeSnapshot(x: unknown): { ok: true; snapshot: ProjectSnapshot; json: string; hash: string } | { ok: false; error: string } {
  const v = validateSnapshot(x);
  if (!v.ok) return { ok: false, error: 'Something in this project can’t be exported. Open it in the editor and check it.' };
  const json = JSON.stringify(v.snapshot);
  if (tooLarge(json)) return { ok: false, error: 'This project is too large to export.' };
  return { ok: true, snapshot: v.snapshot, json, hash: createHash('sha256').update(json).digest('hex') };
}

/** 얼린 스냅샷으로 (Try again · 대기열): 그 스냅샷, 그때의 프로젝트 revision과 모델 버전 */
type Frozen = { snapshot: unknown; projectRevision: number; modelRevisionId: string | null };

/** 얼릴 때의 모델 버전으로 맞춘다 (그 뒤에 프로젝트의 모델 버전을 바꿨어도). trusted = 서버의 작업 줄에서 읽은 값, 아니면 내 작품의 버전이어야 한다 */
async function pinModel(userId: string, assets: ExportAsset[], revisionId: string | null, trusted: boolean): Promise<ExportAsset[]> {
  if (!revisionId || !isUuid(revisionId)) return assets;
  const m = assets.find((a) => a.kind === 'model');
  if (!m || m.revisionId === revisionId) return assets;
  const [ok] = await db.execute(sql`select 1 from revisions rv join projects p on p.id = rv.project_id where rv.id = ${revisionId}
    and rv.status = 'ready' and rv.package_key is not null and coalesce((rv.capabilities->>'view3d')::boolean, true) ${trusted ? sql`` : sql`and p.owner_id = ${userId}`}`) as unknown as unknown[];
  return assets.map((a) => (a === m ? { ...a, revisionId: ok ? revisionId : null, status: ok ? 'ready' as const : 'failed' as const } : a));
}

/** 시작: 내 프로젝트 · 쓰는 파일이 모두 준비됐는지 · 길이 한도 → 스냅샷 얼리기 → 자리 잡기 (한 번에 하나 · 이번 달 한도는 reserveJob) */
export async function startProjectExport(userId: string, i: ExportStartInput, frozen: Frozen | null = null): Promise<ExportStartResult> {
  if (!i || !isUuid(i.mediaProjectId) || !isKind(i.kind) || !isFormat(i.format) || !formatFits(i.kind, i.format) || !isAspect(i.aspect)) return BAD;
  if (!(EXPORT_QUALITIES as readonly string[]).includes(i.quality)) return BAD;
  if (i.kind === 'video' && !(EXPORT_FPS as readonly number[]).includes(i.fps)) return BAD;
  const carousel = i.carousel === true;
  if (carousel && (i.kind !== 'image' || !isCarouselAspect(i.aspect))) return BAD;
  // 엔딩 옵션 (영상만): 모양 · 내 로고는 엔딩과 함께만. 이미지 · 캐러셀은 거절한다
  const outro = i.outro;
  if (outro !== undefined && !(outro && typeof outro === 'object' && typeof outro.lefa === 'boolean' && typeof outro.logo === 'boolean' && (outro.lefa || !outro.logo))) return BAD;
  if (outro !== undefined && i.kind !== 'video') return { error: 'The ending can only be added to a video.', code: 'bad_input' };
  const asked = i.requested;
  if (asked !== undefined && !(asked && typeof asked === 'object' && Number.isInteger(asked.projectRevision))) return BAD;
  const held = frozen ?? asked ?? null;
  const loaded = await exportSource(userId, i.mediaProjectId);
  if (!loaded) return { error: 'That project wasn’t found.', code: 'not_found' };
  const src = held ? { ...loaded, assets: await pinModel(userId, loaded.assets, held.modelRevisionId, !!frozen) } : loaded;
  let fz = freezeSnapshot(held ? held.snapshot : src.snapshot);
  if (!fz.ok) return { error: fz.error, code: 'bad_input' };
  // 브랜드 엔딩 카드: 얼리기 직전에 스냅샷에서 파생한다 (프로젝트에는 저장하지 않는다). 얼린 스냅샷에는 이미 붙어 있어 다시 붙이지 않는다 (Try again)
  if (outro?.lefa) {
    const logo = outro.logo ? outroLogoOf(fz.snapshot, src.assets) : null;
    if (outro.logo && !logo) return OUTRO_NO_LOGO;
    const d = withOutro(fz.snapshot, outroOptsOf(src, { lefa: true, logoAssetId: logo }));
    if ('error' in d) return OUTRO_TOO_LONG;
    fz = freezeSnapshot(d);
    if (!fz.ok) return { error: fz.error, code: 'bad_input' };
  }
  const s = fz.snapshot;
  if (carousel && !isPhotoTemplate(s.templateSlug)) return BAD; // 슬라이드 묶음은 사진 템플릿에서만 (P3)
  // 이미지 프로젝트(Media 이미지 모드): 영상 · 슬라이드 묶음은 내보내지 않고, 그리는 프레임은 늘 STILL_FRAME (미리보기와 같은 프레임 — 편집기 재생 위치나 마지막 프레임은 무시)
  const still = src.project.kind === 'image';
  if (still && (i.kind !== 'image' || carousel)) return { error: 'This is an image project. Export it as a PNG or JPG.', code: 'bad_input' };
  if (still && checkStill(s).length) return { error: 'Something in this project can’t be exported. Open it in the editor and check it.', code: 'bad_input' };
  // 이야기 영상(프리셋)은 자막을 모두 확인해야 내보낸다 (고치면 다시 확인)
  if (i.kind === 'video' && unconfirmedParts(s).length) return { error: 'Check all the captions before you export.', code: 'bad_input' };
  // 엔딩 문구가 한도를 넘으면 시작하지 않는다 (화면의 확인 목록 closing_line과 같은 규칙 — 서버도 다시 본다)
  const line = closingLineState(s);
  if (line.over) return { error: 'The closing line is too long. Shorten it and try again.', code: 'bad_input' };
  // 스냅샷이 쓰는 파일이 모두 준비됐는지 (화면의 확인 목록과 같은 규칙 — 서버도 다시 본다)
  const used = usedFileIds(s);
  // 준비되지 않은 모델은 스냅샷에 없어도 기다린다 (확인 목록 checkInput과 같은 규칙)
  for (const a of src.assets) if (a.kind === 'model' && a.status !== 'ready') used.add(a.id);
  const byId = new Map(src.assets.map((a) => [a.id, a]));
  for (const id of used) {
    const a = byId.get(id);
    if (!a || a.status !== 'ready') return a?.kind === 'model' ? { error: 'The 3D model isn’t ready yet.', code: 'no_model' } : { error: 'A file in this project is missing. Fix it, then export.', code: 'bad_input' };
  }
  const seconds = s.durationFrames / s.fps;
  const fps = i.kind === 'video' ? i.fps : s.fps;
  if (i.kind === 'video' && (seconds > exportMaxSecondsFor(s.templateSlug) || seconds < EXPORT_LIMITS.minSeconds)) return { error: 'This video is too long or too short to export.', code: 'bad_input' };
  const frame = still ? STILL_FRAME : i.kind === 'image' && !carousel ? Math.max(0, Math.min(s.durationFrames - 1, Number.isInteger(i.frame) ? i.frame! : s.durationFrames - 1)) : null;
  const slides = carousel ? carouselSlides(s).slides.length : 0;
  const v2: ExportSettingsV2 = { quality: i.quality, fps, frames: carousel ? slides : Math.round(seconds * fps), seconds: Math.round(seconds * 100) / 100, projectRevision: held ? held.projectRevision : src.revision, frame,
    ...(carousel ? { carousel: { slides, ...carouselSize(i.aspect as CarouselAspect) } } : {}),
    ...(outro ? { outro: { lefa: outro.lefa, logo: outro.logo, seconds: outro.lefa ? outroFrames(s.fps) / s.fps : 0 } } : {}) };
  const settings: ExportJobSettings = { ...cleanSettings({}, i.kind, i.format)!, smaller: i.quality === '720p', v2 };
  const modelRevisionId = src.assets.find((a) => a.kind === 'model' && used.has(a.id))?.revisionId ?? null;
  const r = await reserveJob(userId, { projectId: src.project.work?.id ?? null, revisionId: modelRevisionId, kind: i.kind, format: i.format, aspect: i.aspect, settings, mediaProjectId: src.project.id,
    frozen: { json: fz.json, hash: fz.hash } });
  return 'ok' in r ? { ...r, revisionId: modelRevisionId, settings, snapshot: s } : r;
}

/** 작업에 얼린 스냅샷 (주인 것만). 얼린 것이 없는 예전 작업 · 남의 것은 null */
export async function frozenSnapshot(userId: string, jobId: unknown): Promise<ProjectSnapshot | null> {
  if (!isUuid(jobId)) return null;
  const [j] = await db.execute(sql`select snapshot from media_jobs where id = ${jobId} and user_id = ${userId}`) as unknown as { snapshot: unknown }[];
  if (!j?.snapshot) return null;
  const v = validateSnapshot(j.snapshot);
  return v.ok ? v.snapshot : null;
}

/**
 * 얼린 판에서 쓸 수 없게 된 파일(지워짐 · 읽기 실패 · 그리다 못 불러온 것)만 지금 프로젝트의 같은 자리 파일로. 모델은 얼릴 때의 버전이 못 쓰게 됐고 지금 버전은 쓸 수 있으면 지금 버전으로.
 * 바꿀 것이 없으면 얼린 그대로
 */
async function repairFrozen(userId: string, held: Frozen, src: ExportSource, failed: string | null): Promise<Frozen> {
  const fz = validateSnapshot(held.snapshot);
  if (!fz.ok) return held;
  const pinned = await pinModel(userId, src.assets, held.modelRevisionId, true);
  const byId = new Map(pinned.map((a) => [a.id, a]));
  const broken = new Set([...usedFileIds(fz.snapshot)].filter((id) => { const a = byId.get(id); return !a || a.status !== 'ready' || (id === failed && a.kind !== 'model'); }));
  const model = pinned.find((a) => a.kind === 'model');
  const newModel = !!model && model.status !== 'ready' && src.assets.find((a) => a.id === model.id)?.status === 'ready';
  const usable = new Map(src.assets.filter((a) => a.status === 'ready').map((a) => [a.id, a.kind]));
  return { ...held, snapshot: swapFailedFiles(fz.snapshot, src.snapshot, broken, usable), ...(newModel ? { modelRevisionId: null } : {}) };
}

/** "Try again" (MLS06c): 같은 설정으로 새 자리 — 얼린 스냅샷이 있으면 그것으로 (프로젝트가 그 뒤에 바뀌었어도 · 못 쓰게 된 파일만 새 파일로), 없으면 지금 프로젝트로. quality를 주면 그 화질로 ("Try again at 720p") */
export async function retryProjectExport(userId: string, jobId: unknown, o: { quality?: unknown } = {}): Promise<ExportStartResult> {
  if (!isUuid(jobId)) return { error: 'We couldn’t find that image or video.', code: 'not_found' };
  const [j] = await db.execute(sql`select kind, aspect, format, settings, status, media_project_id, snapshot, revision_id, error from media_jobs where id = ${jobId} and user_id = ${userId}`) as unknown as
    { kind: MediaKind; aspect: MediaAspect; format: MediaFormat; settings: unknown; status: string; media_project_id: string | null; snapshot: unknown; revision_id: string | null; error: string | null }[];
  const v2 = exportSettingsOf(j?.settings);
  if (!j || !v2 || !j.media_project_id) return { error: 'We couldn’t find that image or video.', code: 'not_found' };
  if (j.status !== 'failed' && j.status !== 'interrupted' && j.status !== 'cancelled') return { error: 'Only a stopped or failed one can be tried again.', code: 'bad_input' };
  const quality = (EXPORT_QUALITIES as readonly unknown[]).includes(o.quality) ? o.quality as ExportQuality : v2.quality;
  const src = await exportSource(userId, j.media_project_id);
  const frozen = j.snapshot && src ? await repairFrozen(userId, { snapshot: j.snapshot, projectRevision: v2.projectRevision, modelRevisionId: j.revision_id }, src, failedAssetOf(j.error)) : null;
  const r = await startProjectExport(userId, { mediaProjectId: j.media_project_id, kind: j.kind, format: j.format, aspect: j.aspect, quality, fps: v2.fps, frame: v2.frame, ...(v2.carousel ? { carousel: true } : {}), ...(v2.outro && j.kind === 'video' ? { outro: { lefa: v2.outro.lefa, logo: v2.outro.logo } } : {}) }, frozen);
  return 'ok' in r && src ? { ...r, assets: await pinModel(userId, src.assets, r.revisionId, true) } : r;
}

/** 목록에서 지운다 (MLS05 Delete). 만드는 중인 것은 먼저 멈춰야 한다. 이번 달 사용량은 그대로 */
export async function removeExport(userId: string, jobId: unknown): Promise<{ ok: true } | { error: string; code: 'not_found' | 'busy' }> {
  if (!isUuid(jobId)) return { error: 'We couldn’t find that image or video.', code: 'not_found' };
  const r = await db.execute(sql`update media_jobs set settings = settings || '{"removed": true}'::jsonb where id = ${jobId} and user_id = ${userId} and status <> 'rendering' returning id`) as unknown as unknown[];
  if (r.length) { await dropJobOutputs(userId, jobId); return { ok: true }; } // 계정에 보관한 사본도 함께
  const [busy] = await db.execute(sql`select 1 from media_jobs where id = ${jobId} and user_id = ${userId}`) as unknown as unknown[];
  return busy ? { error: 'This one is still being made. Cancel it first.', code: 'busy' } : { error: 'We couldn’t find that image or video.', code: 'not_found' };
}
