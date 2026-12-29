// Media Lab v2 편집기 저장 (MLE01 · MLM03 · MLST "Edit conflict"): 장면 그래프(ProjectSnapshot)를 media_projects.snapshot에 둔다.
// 규칙
//  - 주인만. 남의 프로젝트 · 없는 프로젝트는 똑같이 not_found
//  - 저장 전에 validateSnapshot (모양 · 범위 · 규칙). 스냅샷의 자산 id는 이 프로젝트의 파일(media_project_assets.id)이어야 한다
//  - revision은 이름 바꾸기 · 작품 연결과 같은 media_projects.revision. 기대한 revision일 때만 쓰고 올린다. 다르면 conflict + 지금 것(덮어쓰지 않는다)
//  - 저장된 것이 없으면(null) 템플릿으로 처음 모습을 만든다 — initialSnapshot. 내보내기 · Quick Create도 loadProjectSnapshot 하나로 읽는다
import { sql } from 'drizzle-orm';
import { isUuid } from './analytics-events';
import { flowOfProject, recordFlow, recordMedia } from './media-events';
import { db } from './db';
import { EDITOR_CONFIG } from './media-editor-config';
import { maxTotalSecondsFor } from './media-length-config';
import { currentTemplate, startLengthS, templateOf } from './media-project-config';
import { getProject, type ProjectDetail } from './media-projects';
import {
  MEDIA_TEMPLATES, SCENE_LIMITS, assemblySceneOf, isPhotoTemplate, assetInUse, buildProjectFromTemplate, buildStepsOf, emptySnapshot, fitEndingLink, forgetAsset, markBuiltWhileConverting, migrateSnapshot, resolveTemplateSlug, validateSnapshot,
  checkStill, stillNormalize, stillSnapshot, withRetouch, type AssetRef, type Issue, type MediaTemplateSlug, type ModelInfo, type ProjectSnapshot,
} from './media-scene';
import { addAudioAsset } from './media-scene/audio-edit';
import { sfxSettingOf } from './media-scene/audio-events';
import { applyBrand } from './media-scene/brand';
import { directorModelOf } from './media-director-model';
import { withWorkLink } from './media-scene/ending';
import { mergeLegacyBrandOutro, migrateLegacyZone } from './media-scene/legacy-zone';
import { ensureShortLink } from './short-links';
import { shortAddress, siteHost, workAddress } from './site-host';
import { projectPublic } from './visibility';
import { headers } from '../request';

type Exec = Pick<typeof db, 'execute'>;
type Row = Record<string, unknown>;

/** 처음 모습을 만드는 데 쓰는 것: 프로젝트 + 모델 파일 id (getProject는 모델 파일 행 id를 돌려주지 않는다) + 만든 사람 이름 */
export type SnapshotSeed = { project: Pick<ProjectDetail, 'aspect' | 'durationS' | 'template' | 'title' | 'model' | 'assets' | 'brand'> & { kind?: ProjectDetail['kind'] }; modelAssetId: string | null; creator: string | null;
  /** 디렉터 · 조립 장면이 있는 템플릿만: 모델 버전 패키지에서 읽은 모델 정보 (디테일 · 서브모델 단위 조립). 없으면 그것 없이 */
  model?: ModelInfo | null;
  /** 새 작업(media_projects.quiet_start): 템플릿이 켜 두는 효과음을 끄고 시작한다. 그 전에 만든 작업은 저장한 적이 없어도 템플릿 그대로 */
  quiet?: boolean };

/** media-project-config의 'cinematic_reveal' → media-scene의 'cinematic-reveal'. 지운 템플릿은 옮겨 간 것 (resolveTemplateSlug — 별칭표 한 곳). 모르는 것 · 'blank'는 null */
export const sceneTemplateSlug = (slug: string): MediaTemplateSlug | null => resolveTemplateSlug(slug.replace(/_/g, '-'));

/** 반대 방향: 스냅샷의 'cinematic-reveal' → 프로젝트 열의 'cinematic_reveal'. 옛 slug는 옮겨 간 템플릿 (저장하면 열이 저절로 이사한다). 모르는 것 · null은 null (열을 그대로 둔다) */
export const projectTemplateSlug = (slug: string | null): string | null => {
  const s = currentTemplate(slug ?? '');
  return s && templateOf(s).slug === s && s !== 'blank' ? s : null;
};

/** 저장된 스냅샷이 없을 때의 처음 모습: 템플릿(있으면)으로, 아니면 장면 하나. 자산 id = 프로젝트 파일 행 id. 고른 브랜드가 있으면 그것을 입힌다 (ML-105) */
export function initialSnapshot(seed: SnapshotSeed): ProjectSnapshot {
  const isImage = seed.project.kind === 'image';
  const base = isImage ? imageSnapshot(seed) : seed.quiet ? quiet(templateSnapshot(seed)) : templateSnapshot(seed); const brand = seed.project.brand;
  if (!brand) return base;
  const done = (x: ProjectSnapshot) => (isImage ? stillNormalize(x) : x);
  // 로고 파일이 프로젝트에 없으면(지운 경우) 로고 없이
  const logo = brand.logoAssetId && seed.project.assets.some((a) => a.id === brand.logoAssetId && a.status === 'ready') ? brand.logoAssetId : null;
  const r = applyBrand(base, { ...brand, logoAssetId: logo }, 'all');
  return done(r.ok ? r.snapshot : base);
}

/** 새 작업의 효과음은 꺼짐 (PRD R04 "기본은 무음"): 템플릿이 켜 두는 것만 끈다 */
const quiet = (s: ProjectSnapshot): ProjectSnapshot => (sfxSettingOf(s).on ? { ...s, direction: { ...(s.direction ?? { frontYawDeg: null }), sfx: { on: false } } } : s);

/** 이미지 프로젝트의 처음 모습 (media-scene/still): 올린 사진 한 장 (로고 역할의 사진은 빼고) 또는 모델의 정지 한 컷, 템플릿 · 음악 · 영상 없음 */
function imageSnapshot({ project: p, creator, modelAssetId }: SnapshotSeed): ProjectSnapshot {
  const photo = p.assets.find((a) => a.kind === 'image' && a.status === 'ready' && a.role !== 'logo')?.id ?? null;
  // 사진을 골랐으면 사진, 아니면 3D 모델의 정지 한 컷 (변환 중인 모델도 — 미리보기는 "아직 준비되지 않았어요", 내보내기는 변환을 기다린다)
  const hasModel = !!modelAssetId && (p.model?.state === 'ready' || p.model?.state === 'converting');
  return stillSnapshot({ aspect: p.aspect, photoAssetId: photo, modelAssetId: hasModel ? modelAssetId : null, title: p.model && !p.model.sample ? p.model.title : p.title, creator });
}

function templateSnapshot({ project: p, modelAssetId, creator, model }: SnapshotSeed): ProjectSnapshot {
  // 변환 중인 모델도 템플릿의 3D 장면에 넣는다 — 미리보기는 "아직 준비되지 않았어요"를 보이고 내보내기는 변환을 기다린다. 넣지 않으면 그동안 고쳐 저장한
  // 프로젝트는 변환이 끝나도 모델 장면이 없다 (사진 · 빈 장면으로 굳는다). 변환에 실패한 모델만 뺀다
  const hasModel = !!modelAssetId && (p.model?.state === 'ready' || p.model?.state === 'converting');
  // 로고는 장면이 아니라 얹는 그림 (템플릿의 로고 자리). 사진이 없으면 영상이 장면이 된다 — 영상만 있는 프로젝트도 빈 장면이 아니다
  const logo = p.assets.find((a) => a.kind === 'image' && a.status === 'ready' && a.role === 'logo')?.id ?? null;
  // 사진 템플릿(실물 창작자 P1)은 Build Log 날짜가 있는 사진이 있으면 그것만 (날짜 없는 작품 사진이 섞이면 Day 글자를 못 쓴다). 날짜는 자산에 실려 Day n을 센다
  const stills = p.assets.filter((a) => a.kind === 'image' && a.status === 'ready' && a.id !== logo);
  const photoDates = Object.fromEntries(stills.flatMap((a) => (a.date ? [[a.id, a.date] as const] : [])));
  const slug0 = sceneTemplateSlug(p.template);
  const photos = (isPhotoTemplate(slug0) && stills.some((a) => a.date) ? stills.filter((a) => a.date) : stills).map((a) => a.id);
  const videos = p.assets.filter((a) => a.kind === 'video' && a.status === 'ready').map((a) => a.id);
  // 만들 때 함께 올린 음원이 있으면 첫 음원을 영상 전체에 깐다 (템플릿 음악과 같은 소리 크기 · 끝 페이드)
  const music = p.assets.find((a) => a.kind === 'audio' && a.status === 'ready')?.id ?? null;
  const slug = sceneTemplateSlug(p.template);
  const seconds = Math.min(maxTotalSecondsFor(slug), Math.max(SCENE_LIMITS.minTotalSeconds, p.durationS));
  // 길이를 고르지 않고 만든 프로젝트(마법사 · 길이 없는 요청)는 템플릿의 처음 길이 = Auto. 옛 클라이언트가 고른 10 · 30초는 옛 방식 그대로 length 없이 만든다
  const auto = p.durationS === startLengthS(p.template);
  if (slug) {
    // 조립 단계: 변환이 알려 준 값, 변환 중이면 올릴 때 원본에서 센 값 (buildStepsOf — 단계가 있는 파일은 변환을 기다리지 않고 실제 조립 장면으로)
    const built = buildProjectFromTemplate(slug, {
      aspect: p.aspect, durationS: seconds, hasModel, ...(hasModel ? { modelAssetId: modelAssetId! } : {}), photos, videos, photoDates, logoAssetId: logo, musicAssetId: music,
      title: p.model && !p.model.sample ? p.model.title : p.title, creator, partCount: p.model?.parts ?? null, hasBuildSteps: buildStepsOf(p.model) ?? false,
      ...(hasModel && model ? { model } : {}), ...(auto ? { length: { mode: 'auto' as const } } : {}),
    }).snapshot;
    // 변환 중에 만든 것은 적어 둔다 — 모델이 준비되면 화면이 다시 적용할지 묻는다 (편집기 D5 결정 9 · media-scene/template-state)
    return hasModel && p.model?.state === 'converting' && !isPhotoTemplate(slug) ? markBuiltWhileConverting(built) : built; // 사진 템플릿은 모델을 쓰지 않아 다시 적용할 것이 없다
  }
  const s = emptySnapshot({ aspect: p.aspect, seconds, work: { title: p.title, creator, partCount: p.model?.parts ?? null } });
  const assets: AssetRef[] = [...(hasModel ? [{ id: modelAssetId!, kind: 'model' as const }] : []), ...photos.map((id) => ({ id, kind: 'image' as const })), ...videos.map((id) => ({ id, kind: 'video' as const }))];
  const first = s.scenes[0]!;
  const scene = hasModel ? { ...first, assetRefs: [modelAssetId!] }
    : photos[0] ? { ...first, kind: 'media' as const, assetRefs: [photos[0]], cameraTrack: { ...first.cameraTrack, preset: null }, mediaMotion: { zoomFrom: 1, zoomTo: 1.08, easing: 'ease-in-out' as const } }
    : videos[0] ? { ...first, kind: 'media' as const, assetRefs: [videos[0]], cameraTrack: { ...first.cameraTrack, preset: null }, mediaMotion: null }
    : first;
  const base = { ...s, assets, scenes: [scene] };
  const withMusic = music ? addAudioAsset(base, music) : null;
  const out = withMusic?.ok ? withMusic.snapshot : base;
  return auto ? { ...out, length: { mode: 'auto' } } : out;
}

/** 처음 모습의 만든 사람: 프로젝트의 3D 모델이 가리키는 버전의 작품 주인(샘플이면 샘플 계정), 모델이 없으면 지금 쓰는 사람 */
async function seedOf(project: ProjectDetail, ownerId: string, x: Exec): Promise<SnapshotSeed> {
  const [r] = await x.execute(sql`select (select a.id from media_project_assets a where a.project_id = ${project.id} and a.kind = 'model' order by a.position limit 1) as model_asset,
    coalesce((select pf.display_name from media_project_assets a join revisions rv on rv.id = a.revision_id join projects pr on pr.id = rv.project_id join profiles pf on pf.user_id = pr.owner_id
      where a.project_id = ${project.id} and a.kind = 'model' order by a.position limit 1), (select display_name from profiles where user_id = ${ownerId})) as creator`) as unknown as Row[];
  const modelAssetId = (r?.model_asset as string | null) ?? null;
  // 디렉터 템플릿은 디테일을, 조립 장면이 있는 템플릿(ASSEMBLY_SCENE) · 루프(Infinite Loop)는 서브모델 단위 조립 · 분해인지 정하려고 모델 패키지를 읽는다 (다른 템플릿은 읽지 않는다)
  const slug = sceneTemplateSlug(project.template);
  const needsModel = !!slug && (!!MEDIA_TEMPLATES.find((t) => t.slug === slug)?.director || !!MEDIA_TEMPLATES.find((t) => t.slug === slug)?.modelInfo || assemblySceneOf(slug) !== undefined) && project.model?.state === 'ready';
  const model = needsModel ? await directorModelOf(project.model?.revisionId ?? null, x) : null;
  return { project, modelAssetId, creator: (r?.creator as string | null) ?? null, ...(model ? { model } : {}) };
}

export type LoadedSnapshot = { project: ProjectDetail; snapshot: ProjectSnapshot; revision: number; stored: boolean;
  /** 저장된 것이 지금 규칙에 맞지 않을 때(한도가 바뀐 경우 등) 그 이유 — 스냅샷은 그대로 돌려준다 */
  issues: Issue[] };

/**
 * 모델 뒤의 공개 작품 주소 (엔딩 카드의 work-link — 계획 3.5): 프로젝트의 3D 모델(첫 모델 파일)이 이 사람의 작품 버전이고 그 작품이 목록에 나오는 공개일 때만.
 * 비공개 · 초안 · 링크 공개 · 숨김 · 정지 · 샘플(남의 작품) · Media Lab에 올린 모델(숨은 작품 — 공개할 수 없다) · 이어 둔 작품이 없는 사진만 프로젝트는 null — 지어내지 않는다. 모델이 없어도 이어 둔 내 작품이 공개이면 그 주소 (P3 — Technique의 Full instructions. 템플릿을 고른 뒤 다시 열지 않아도 켜지게 템플릿을 가리지 않는다).
 * 주소는 짧은 주소 <호스트>/r/<slug> (ML-106): 이 작품의 줄이 없으면 여기서 만든다 (주인이 자기 프로젝트를 열 때만 오는 곳). slug를 끝내 못 만들면 긴 작품 주소
 */
export async function publicWorkLink(projectId: string, userId: string, x: Exec = db): Promise<string | null> {
  const [r] = await x.execute(sql`select w.id from (select a.revision_id, a.meta from media_project_assets a where a.project_id = ${projectId} and a.kind = 'model' order by a.position limit 1) m
    join revisions rv on rv.id = m.revision_id join projects w on w.id = rv.project_id
    where w.owner_id = ${userId} and not coalesce((m.meta->>'sample')::boolean, false) and ${projectPublic('w')}`) as unknown as { id: string }[];
  // 모델 파일이 없는 사진 프로젝트(Technique Tutorial의 "Full instructions" — 실물 창작자 P3)는 이어 둔 내 작품(work_id)이 공개일 때 그 주소를 쓴다
  const [photo] = r ? [] : await x.execute(sql`select w.id from media_projects mp join projects w on w.id = mp.work_id
    where mp.id = ${projectId} and mp.owner_id = ${userId} and w.owner_id = ${userId} and not exists (select 1 from media_project_assets a where a.project_id = mp.id and a.kind = 'model')
    and ${projectPublic('w')}`) as unknown as { id: string }[];
  const w = r ?? photo;
  if (!w) return null;
  const host = siteHost(await headers());
  const slug = await ensureShortLink(w.id, userId, x);
  return slug ? shortAddress(host, slug) : workAddress(host, w.id);
}

/** 편집기 · 내보내기 · Quick Create가 읽는 한 곳. 주인만 (아니면 null). 작품 페이지 주소(work.link)는 저장하지 않고 읽을 때마다 지금 공개 상태로 넣는다 */
export async function loadProjectSnapshot(userId: string, projectId: unknown, x: Exec = db): Promise<LoadedSnapshot | null> {
  const project = await getProject(userId, projectId, x);
  if (!project) return null;
  const [r] = await x.execute(sql`select snapshot, revision, quiet_start from media_projects where id = ${project.id} and owner_id = ${userId}`) as unknown as Row[];
  if (!r) return null;
  const revision = r.revision as number;
  const link = await publicWorkLink(project.id, userId, x);
  const still = (x: ProjectSnapshot) => (project.kind === 'image' ? stillNormalize(x) : x); // 이미지: 주소 줄 같은 것이 더해져도 프레임 0에서 보이게
  if (r.snapshot == null) return { project, snapshot: still(fitEndingLink(withWorkLink(initialSnapshot({ ...await seedOf(project, userId, x), quiet: r.quiet_start === true }), link))), revision, stored: false, issues: [] };
  // 예전 판(v1)은 지금 판으로 올려서 돌려준다 (DB에는 다음 저장 때 쓴다)
  const v = validateSnapshot(r.snapshot);
  const loaded = v.ok ? v.snapshot : migrateSnapshot(r.snapshot) as ProjectSnapshot;
  // 안전영역을 바꾸기 전에 만든 프로젝트의 템플릿 글자는 새 안전영역 자리로, 예전 브랜드의 끝맺는 말 줄은 엔딩 문구 줄로 (DB에는 다음 저장 때 쓴다)
  const snapshot = loaded?.work ? mergeLegacyBrandOutro(migrateLegacyZone(loaded)) : loaded;
  return { project, snapshot: snapshot?.work ? still(fitEndingLink(withWorkLink(snapshot, link))) : snapshot, revision, stored: true, issues: v.ok ? v.warnings : v.issues };
}

export type SaveResult =
  | { ok: true; revision: number }
  | { ok: false; code: 'not_found' | 'invalid' | 'conflict' | 'rate_limited'; current?: { revision: number; snapshot: ProjectSnapshot }; issues?: Issue[] };

/** 저장 크기 한도 (UTF-8 바이트 — 한글 · 일본어 글자는 3바이트). 저장 · "Keep mine as a copy"가 같이 쓴다 */
export const tooLarge = (json: string) => Buffer.byteLength(json) > EDITOR_CONFIG.maxSnapshotBytes;

const invalid = (message: string, path = ''): SaveResult => ({ ok: false, code: 'invalid', issues: [{ path, code: 'type', severity: 'error', message }] });

/** 자산 id는 이 프로젝트의 파일(종류까지 같은 것)만 — 남의 파일을 가리키는 스냅샷은 받지 않는다 */
export async function assetsBelong(projectId: string, assets: AssetRef[], x: Exec = db): Promise<boolean> {
  if (!assets.length) return true;
  if (!assets.every((a) => isUuid(a.id))) return false;
  const have = await x.execute(sql`select id, kind from media_project_assets where project_id = ${projectId} and id in (${sql.join(assets.map((a) => sql`${a.id}`), sql`, `)})`) as unknown as { id: string; kind: string }[];
  const kinds = new Map(have.map((h) => [h.id, h.kind]));
  return assets.every((a) => kinds.get(a.id) === a.kind);
}

/** 스냅샷 자산 중 이 프로젝트의 파일(종류까지 같은 것)이 아닌 것의 id */
async function missingAssets(projectId: string, assets: AssetRef[], x: Exec = db): Promise<string[]> {
  const ok = assets.filter((a) => isUuid(a.id));
  const have = ok.length ? await x.execute(sql`select id, kind from media_project_assets where project_id = ${projectId} and id in (${sql.join(ok.map((a) => sql`${a.id}`), sql`, `)})`) as unknown as { id: string; kind: string }[] : [];
  const kinds = new Map(have.map((h) => [h.id, h.kind]));
  return assets.filter((a) => kinds.get(a.id) !== a.kind).map((a) => a.id);
}

/**
 * 저장: 검증 → 주인 · revision 확인 → 쓰고 revision + 1. 비율 · 길이 · 템플릿 열도 스냅샷에 맞춘다 (목록 카드 · 개요가 같은 값을 보이게 — 템플릿은 알려진 것일 때만).
 * x: 트랜잭션 안에서 부를 때 (모델 버전 바꾸기 — 파일 행과 함께 한 번에)
 */
export async function saveProjectSnapshot(userId: string, projectId: unknown, snapshot: unknown, baseRevision: unknown, x: Exec = db): Promise<SaveResult> {
  if (!isUuid(projectId)) return { ok: false, code: 'not_found' };
  if (typeof baseRevision !== 'number' || !Number.isInteger(baseRevision)) return invalid('Reload the page and try again.', 'baseRevision');
  const json = JSON.stringify(snapshot ?? null);
  if (tooLarge(json)) return invalid('This project is too large to save.');
  const v = validateSnapshot(snapshot);
  if (!v.ok) return { ok: false, code: 'invalid', issues: v.issues };
  // 예전 판으로 보냈으면(열려 있던 옛 탭) 지금 판으로 올린 것을 쓴다. 작품 페이지 주소는 저장하지 않는다 (불러올 때 지금 공개 상태로 다시 넣는다)
  const s = withWorkLink(v.snapshot, null);
  const json1 = s === snapshot ? json : JSON.stringify(s);
  const [own] = await x.execute(sql`select revision, snapshot, template, kind from media_projects where id = ${projectId} and owner_id = ${userId}`) as unknown as Row[];
  if (!own) return { ok: false, code: 'not_found' };
  // 프로젝트에서 뺀 파일이 (쓰이지 않은 채) 목록에만 남아 있으면 조용히 지운다 — 다른 곳(개요)에서 뺀 뒤 열려 있던 편집기의 저장
  const missing = await missingAssets(projectId, s.assets, x);
  if (missing.some((id) => assetInUse(s, id))) return invalid('Some files aren’t in this project.', 'assets');
  const forgotten = missing.length ? missing.reduce((x, id) => forgetAsset(x, id), s) : s;
  // 이미지 프로젝트는 장면 하나 · 길이 고정 · 전환 · 음원 없음 (옛 탭 · 직접 호출이 영상으로 늘리지 못하게). 글자 · 그림은 장면 전체를 덮게 맞춰 쓴다 (프레임 0에서 보이게)
  // 보정(Retouch)은 이미지 프로젝트만 — 영상 프로젝트로 저장되는 스냅샷에서는 필드를 뺀다 (필드가 없으면 같은 객체)
  const clean = own.kind === 'image' ? stillNormalize(forgotten) : withRetouch(forgotten, null);
  if (own.kind === 'image') { const why = checkStill(clean); if (why.length) return invalid(why[0]!, 'scenes'); }
  const json2 = clean === s ? json1 : JSON.stringify(clean);
  const durationS = Math.max(1, Math.min(600, Math.round(s.durationFrames / s.fps)));
  const template = projectTemplateSlug(s.templateSlug);
  const [u] = await x.execute(sql`update media_projects set snapshot = ${json2}::jsonb, aspect = ${s.aspect}, duration_s = ${durationS}, template = coalesce(${template}::text, template), revision = revision + 1, updated_at = now()
    where id = ${projectId} and owner_id = ${userId} and revision = ${baseRevision} returning revision`) as unknown as { revision: number }[];
  if (u) {
    // template_applied (E-04): 편집기 · Quick Create에서 다른 템플릿으로 바꿔 저장했다 (template 열은 마지막으로 고른 템플릿)
    if (template && template !== currentTemplate(String(own.template ?? ''))) await recordMedia(userId, 'template_applied', { project: projectId, detail: template });
    // point_added (0074): 새로 생긴 포인트 하나에 한 번. 다른 작업에서 가져온 것(origin)은 세지 않는다
    const had = new Set((own.snapshot as { viewpoints?: { id: string }[] } | null)?.viewpoints?.map((p) => p.id));
    const added = (clean.viewpoints ?? []).filter((p) => !had.has(p.id) && !p.origin).length;
    const flow = added ? await flowOfProject(userId, projectId) : null;
    if (flow) for (let n = 0; n < added; n++) await recordFlow(userId, 'point_added', flow);
    return { ok: true, revision: u.revision };
  }
  const cur = await loadProjectSnapshot(userId, projectId, x);
  return cur ? { ok: false, code: 'conflict', current: { revision: cur.revision, snapshot: cur.snapshot } } : { ok: false, code: 'not_found' };
}
