// Media Lab v2 내보내기 (D4 MLX01 · MLX02 · MLS06a ~ d · MLS05): 프로젝트 스냅샷으로 만드는 이미지 · 영상의 자리(media_jobs) · 다시 하기 · 지우기.
// 그리기는 지금 Media Lab처럼 브라우저가 한다 (apps/web lib/media/scene-render) — 서버는 한도 · 한 번에 하나 · 상태만 (lib/media-jobs reserveJob을 그대로 쓴다).
// 작품의 회전 영상(startJob)과 다른 점: 작품이 없어도 된다(샘플 · 사진만), 모델은 프로젝트가 고정한 버전, 설정은 settings.v2 (화질 · fps · 길이 · 프로젝트 revision).
// 지우기는 목록에서만 뺀다 (settings.removed) — 이번 달 사용량은 그대로 (지워서 한도를 돌려받지 않는다). 파일은 서버에 없다
import { sql } from 'drizzle-orm';
import { isUuid } from './analytics-events';
import { db } from './db';
import { EXPORT_FPS, EXPORT_LIMITS, EXPORT_QUALITIES, type ExportQuality } from './media-export/config';
import { cleanSettings, reserveJob, type ActiveJob, type MediaSettings } from './media-jobs';
import type { MediaUsage } from './media-limits';
import { formatFits, isAspect, isFormat, isKind, type MediaAspect, type MediaFormat, type MediaKind } from './media-config';
import { getProject, type ProjectDetail } from './media-projects';
import { MEDIA_TEMPLATES, SCENE_LIMITS, buildProjectFromTemplate, emptySnapshot, type MediaTemplateSlug, type ProjectSnapshot } from './media-scene';

type Exec = Pick<typeof db, 'execute'>;

/** 그리는 쪽이 알아야 할 파일: 스냅샷의 자산 id(= media_project_assets 줄 id) → 모델 버전 · 파일 주소 */
export type ExportAsset = { id: string; kind: 'model' | 'image' | 'video' | 'audio'; name: string; status: 'ready' | 'pending' | 'failed'; revisionId: string | null; url: string | null };
export type ExportSource = { project: ProjectDetail; snapshot: ProjectSnapshot; revision: number; stored: boolean; assets: ExportAsset[]; creator: string | null };

const SCENE_SLUGS = new Set<string>(MEDIA_TEMPLATES.map((t) => t.slug));
const sceneSlug = (slug: string): MediaTemplateSlug | null => { const s = slug.replace(/_/g, '-'); return SCENE_SLUGS.has(s) ? (s as MediaTemplateSlug) : null; };

/**
 * 저장된 스냅샷이 없을 때의 처음 모습 — 에디터(lib/media-project-save initialSnapshot)와 같은 규칙: 템플릿 slug → 장면 템플릿, blank면 빈 장면 하나.
 * 합칠 때: 에디터의 저장(media_projects.snapshot · lib/media-project-save loadProjectSnapshot)이 들어오면 exportSource의 스냅샷은 그것으로 — 둘이 같은 스냅샷을 보도록
 */
function initialSnapshot(p: ProjectDetail, modelAssetId: string | null, creator: string | null): ProjectSnapshot {
  const hasModel = !!modelAssetId && p.model?.state === 'ready';
  const photos = p.assets.filter((a) => a.kind === 'image' && a.status === 'ready').map((a) => a.id);
  const seconds = Math.min(SCENE_LIMITS.maxTotalSeconds, Math.max(SCENE_LIMITS.minTotalSeconds, p.durationS));
  const slug = sceneSlug(p.template);
  if (slug) {
    return buildProjectFromTemplate(slug, { aspect: p.aspect, durationS: seconds, hasModel, ...(hasModel ? { modelAssetId: modelAssetId! } : {}), photos,
      title: p.model && !p.model.sample ? p.model.title : p.title, creator, partCount: p.model?.parts ?? null, hasBuildSteps: p.model?.steps ?? false }).snapshot;
  }
  const s = emptySnapshot({ aspect: p.aspect, seconds, work: { title: p.title, creator, partCount: p.model?.parts ?? null } });
  const assets = [...(hasModel ? [{ id: modelAssetId!, kind: 'model' as const }] : []), ...photos.map((id) => ({ id, kind: 'image' as const }))];
  const first = s.scenes[0]!;
  const scene = hasModel ? { ...first, assetRefs: [modelAssetId!] }
    : photos[0] ? { ...first, kind: 'media' as const, assetRefs: [photos[0]], cameraTrack: { ...first.cameraTrack, preset: null }, mediaMotion: { zoomFrom: 1, zoomTo: 1.08, easing: 'ease-in-out' as const } }
    : first;
  return { ...s, assets, scenes: [scene] };
}

/** 내보낼 프로젝트 · 스냅샷 · 파일. 주인 것만 (아니면 null) */
export async function exportSource(userId: string, id: unknown, x: Exec = db): Promise<ExportSource | null> {
  const project = await getProject(userId, id, x);
  if (!project) return null;
  const [[m], [who]] = await Promise.all([
    x.execute(sql`select a.id, a.revision_id from media_project_assets a where a.project_id = ${project.id} and a.kind = 'model' order by a.position limit 1`) as unknown as Promise<{ id: string; revision_id: string | null }[]>,
    x.execute(sql`select display_name from profiles where user_id = ${userId}`) as unknown as Promise<{ display_name: string | null }[]>,
  ]);
  const creator = who?.display_name ?? null;
  const model: ExportAsset[] = m && project.model ? [{ id: m.id, kind: 'model', name: project.model.title, revisionId: project.model.revisionId,
    status: project.model.state === 'ready' ? 'ready' : project.model.state === 'converting' ? 'pending' : 'failed', url: null }] : [];
  const assets: ExportAsset[] = [...model, ...project.assets.map((a) => ({ id: a.id, kind: a.kind, name: a.name, status: a.status, revisionId: null, url: a.url }))];
  return { project, snapshot: initialSnapshot(project, m?.id ?? null, creator), revision: project.revision, stored: false, assets, creator };
}

/** settings.v2: 이 내보내기를 만든 설정 (Try again · "This export" 표) */
export type ExportSettingsV2 = { quality: ExportQuality; fps: number; frames: number; seconds: number; projectRevision: number; frame: number | null };
export type ExportJobSettings = MediaSettings & { v2: ExportSettingsV2; removed?: boolean };
export const exportSettingsOf = (s: unknown): ExportSettingsV2 | null => {
  const v = (s as { v2?: ExportSettingsV2 } | null)?.v2;
  return v && typeof v === 'object' && typeof v.frames === 'number' ? v : null;
};

export type ExportStartInput = { mediaProjectId: string; kind: MediaKind; format: MediaFormat; aspect: MediaAspect; quality: ExportQuality; fps: number; frame?: number | null };
export type ExportStartResult =
  | { ok: true; jobId: string; token: string; revisionId: string | null; usage: MediaUsage; settings: ExportJobSettings }
  | { error: string; code: 'not_found' | 'no_model' | 'bad_input' | 'busy' | 'limit'; active?: ActiveJob; usage?: MediaUsage };

const BAD: ExportStartResult = { error: 'Some of those settings can’t be used. Check them and try again.', code: 'bad_input' };

/** 시작: 내 프로젝트 · 쓰는 파일이 모두 준비됐는지 · 길이 한도 → 자리 잡기 (한 번에 하나 · 이번 달 한도는 reserveJob) */
export async function startProjectExport(userId: string, i: ExportStartInput): Promise<ExportStartResult> {
  if (!i || !isUuid(i.mediaProjectId) || !isKind(i.kind) || !isFormat(i.format) || !formatFits(i.kind, i.format) || !isAspect(i.aspect)) return BAD;
  if (!(EXPORT_QUALITIES as readonly string[]).includes(i.quality)) return BAD;
  if (i.kind === 'video' && !(EXPORT_FPS as readonly number[]).includes(i.fps)) return BAD;
  const src = await exportSource(userId, i.mediaProjectId);
  if (!src) return { error: 'That project wasn’t found.', code: 'not_found' };
  const s = src.snapshot;
  // 스냅샷이 쓰는 파일이 모두 준비됐는지 (화면의 확인 목록과 같은 규칙 — 서버도 다시 본다)
  const used = new Set([...s.scenes.flatMap((sc) => sc.assetRefs), ...s.tracks.flatMap((t) => t.clips.map((c) => c.assetId).filter((a): a is string => !!a))]);
  // 준비되지 않은 모델은 스냅샷에 없어도 기다린다 (확인 목록 checkInput과 같은 규칙)
  for (const a of src.assets) if (a.kind === 'model' && a.status !== 'ready') used.add(a.id);
  const byId = new Map(src.assets.map((a) => [a.id, a]));
  for (const id of used) {
    const a = byId.get(id);
    if (!a || a.status !== 'ready') return a?.kind === 'model' ? { error: 'The 3D model isn’t ready yet.', code: 'no_model' } : { error: 'A file in this project is missing. Fix it, then export.', code: 'bad_input' };
  }
  const seconds = s.durationFrames / s.fps;
  const fps = i.kind === 'video' ? i.fps : s.fps;
  if (i.kind === 'video' && (seconds > EXPORT_LIMITS.maxSeconds || seconds < EXPORT_LIMITS.minSeconds)) return { error: 'This video is too long or too short to export.', code: 'bad_input' };
  const frame = i.kind === 'image' ? Math.max(0, Math.min(s.durationFrames - 1, Number.isInteger(i.frame) ? i.frame! : s.durationFrames - 1)) : null;
  const v2: ExportSettingsV2 = { quality: i.quality, fps, frames: Math.round(seconds * fps), seconds: Math.round(seconds * 100) / 100, projectRevision: src.revision, frame };
  const settings: ExportJobSettings = { ...cleanSettings({}, i.kind, i.format)!, smaller: i.quality === '720p', v2 };
  const modelRevisionId = src.assets.find((a) => a.kind === 'model' && used.has(a.id))?.revisionId ?? null;
  const r = await reserveJob(userId, { projectId: src.project.work?.id ?? null, revisionId: modelRevisionId, kind: i.kind, format: i.format, aspect: i.aspect, settings, mediaProjectId: src.project.id });
  return 'ok' in r ? { ...r, revisionId: modelRevisionId, settings } : r;
}

/** "Try again" (MLS06c): 같은 프로젝트 · 설정으로 새 자리. quality를 주면 그 화질로 ("Try again at 720p") */
export async function retryProjectExport(userId: string, jobId: unknown, o: { quality?: unknown } = {}): Promise<ExportStartResult> {
  if (!isUuid(jobId)) return { error: 'We couldn’t find that image or video.', code: 'not_found' };
  const [j] = await db.execute(sql`select kind, aspect, format, settings, status, media_project_id from media_jobs where id = ${jobId} and user_id = ${userId}`) as unknown as
    { kind: MediaKind; aspect: MediaAspect; format: MediaFormat; settings: unknown; status: string; media_project_id: string | null }[];
  const v2 = exportSettingsOf(j?.settings);
  if (!j || !v2 || !j.media_project_id) return { error: 'We couldn’t find that image or video.', code: 'not_found' };
  if (j.status !== 'failed' && j.status !== 'interrupted' && j.status !== 'cancelled') return { error: 'Only a stopped or failed one can be tried again.', code: 'bad_input' };
  const quality = (EXPORT_QUALITIES as readonly unknown[]).includes(o.quality) ? o.quality as ExportQuality : v2.quality;
  return startProjectExport(userId, { mediaProjectId: j.media_project_id, kind: j.kind, format: j.format, aspect: j.aspect, quality, fps: v2.fps, frame: v2.frame });
}

/** 목록에서 지운다 (MLS05 Delete). 만드는 중인 것은 먼저 멈춰야 한다. 이번 달 사용량은 그대로 */
export async function removeExport(userId: string, jobId: unknown): Promise<{ ok: true } | { error: string; code: 'not_found' | 'busy' }> {
  if (!isUuid(jobId)) return { error: 'We couldn’t find that image or video.', code: 'not_found' };
  const r = await db.execute(sql`update media_jobs set settings = settings || '{"removed": true}'::jsonb where id = ${jobId} and user_id = ${userId} and status <> 'rendering' returning id`) as unknown as unknown[];
  if (r.length) return { ok: true };
  const [busy] = await db.execute(sql`select 1 from media_jobs where id = ${jobId} and user_id = ${userId}`) as unknown as unknown[];
  return busy ? { error: 'This one is still being made. Cancel it first.', code: 'busy' } : { error: 'We couldn’t find that image or video.', code: 'not_found' };
}
