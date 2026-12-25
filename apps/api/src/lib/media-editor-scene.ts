// Media Lab v2 편집기 · Scene 패널과 왼쪽 레일(Media · Effects)의 순수 동작 (D4 MLE01 · MLM03). 웹이 읽는다 — DB · node 모듈 금지.
// 모두 스냅샷을 바꾸지 않고 새 스냅샷(OpResult)을 돌려준다. 규칙(전환 길이 · 자산)은 media-scene ops · validateSnapshot과 같다
import type { ProjectAsset, ProjectModel } from './media-projects';
import { TRANSITION_CONFIG } from './media-ft-transition-config';
import {
  DEFAULT_MEDIA_CLIP, MEDIA_TEMPLATES, SCENE_LIMITS, addScene, makeTransition, transitionChoiceOf, transitionDirOf, transitionEquals, mediaClipOf, buildProjectFromTemplate, maxTotalFrames, maxTransitionFrames, secondsToFrames, sortedScenes, updateScene,
  type MediaMotion, type MediaTemplateSlug, type OpResult, type ProjectSnapshot, type Scene, type Transition, type TransitionChoice, type TransitionDir,
} from './media-scene';

/** 화면 값 (TBD — 사람이 정하지 않은 임시값) */
export const SCENE_PANEL_CONFIG = {
  /** 전환을 처음 켤 때의 길이 (초) */
  transitionSeconds: 0.5,
  /** 전환 길이 고르기 (초). 한도(SCENE_LIMITS.maxTransitionSeconds · 이 장면 · 앞 장면)를 넘는 것은 빠진다 */
  transitionChoices: [0.25, 0.5, 0.75, 1, 1.5, 2] as readonly number[],
  /** 사진 장면의 느린 확대 (템플릿의 사진 장면과 같다) */
  mediaMotion: { zoomFrom: 1, zoomTo: 1.08, easing: 'ease-in-out' } as MediaMotion,
} as const;

const sceneAt = (s: ProjectSnapshot, sceneId: string) => { const list = sortedScenes(s.scenes); const i = list.findIndex((x) => x.id === sceneId); return { list, i, sc: list[i] }; };

/** 전환 길이의 아래 끝 (프레임): minSeconds를 프레임으로, 적어도 1 */
export const minTransitionFrames = (fps: number) => Math.max(1, secondsToFrames(TRANSITION_CONFIG.minSeconds, fps));

/**
 * 이 장면으로 들어오는 전환의 최대 길이 (프레임): 전체 한도 · 이 장면 · 앞 장면 중 가장 짧은 것, 거기에 "더 짧은 장면의 절반"(TRANSITION_CONFIG.maxShareOfShorterScene)을 더했다.
 * 이 규칙은 편집이 지킨다 — validateSnapshot은 옛 한도(앞의 셋)만 보아서 예전에 저장한 더 긴 전환도 그대로 열린다
 */
export function transitionLimit(s: ProjectSnapshot, sceneId: string): number { return transitionLimits(s, sceneId).limit; }

/** transitionLimit과 그것을 정한 규칙: 'cap' 전체 한도(같으면 이쪽) · 'half' 이웃한 두 장면 중 짧은 쪽의 절반 (화면이 이유를 말한다). 이 장면 · 앞 장면의 길이는 절반이 늘 더 작아서 따로 말하지 않는다 */
export function transitionLimits(s: ProjectSnapshot, sceneId: string): { limit: number; bound: 'cap' | 'half' } {
  const { list, i, sc } = sceneAt(s, sceneId); if (!sc) return { limit: 0, bound: 'cap' };
  const cap = maxTransitionFrames(s.fps); const own = Math.min(sc.durationFrames, list[i - 1]?.durationFrames ?? sc.durationFrames);
  const half = Math.max(1, Math.floor(own * TRANSITION_CONFIG.maxShareOfShorterScene + 1e-9));
  return half < cap ? { limit: half, bound: 'half' } : { limit: cap, bound: 'cap' };
}

/** 고른 전환 (cut이면 길이 0) 다음의 모양. 방향은 방향이 있는 효과로 바꿀 때 지금 방향을 이어 가고, 처음이면 기본(오른쪽) */
function nextTransition(s: ProjectSnapshot, sc: Scene, choice: TransitionChoice, frames: number | undefined, dir: TransitionDir | undefined): Transition {
  if (choice === 'cut') return makeTransition('cut', 0);
  const now = sc.transition;
  const base = frames ?? (now.type === 'cut' || !now.durationFrames ? secondsToFrames(SCENE_PANEL_CONFIG.transitionSeconds, s.fps) : now.durationFrames);
  const d = Math.max(Math.min(minTransitionFrames(s.fps), transitionLimit(s, sc.id)), Math.min(transitionLimit(s, sc.id), base));
  return makeTransition(choice, d, dir ?? transitionDirOf(now));
}

/**
 * 전환 고르기 → update-scene의 transition. cut이면 0. seconds를 주면 그 길이, 아니면 지금 길이(처음 켜면 기본 길이) — 한도 안으로. dir = 새 장면이 들어오는 쪽.
 * 장면이 없으면 null
 */
export function transitionFor(s: ProjectSnapshot, sceneId: string, choice: TransitionChoice, seconds?: number, dir?: TransitionDir): Transition | null {
  const { sc } = sceneAt(s, sceneId); if (!sc) return null;
  return nextTransition(s, sc, choice, seconds !== undefined ? secondsToFrames(seconds, s.fps) : undefined, dir);
}

/** 길이만 프레임으로 바꾼 전환 (슬라이더 · 타임라인 블록 끌기 — 한도와 아래 끝 안으로). cut이거나 장면이 없으면 null */
export function retimeTransition(s: ProjectSnapshot, sceneId: string, frames: number): Transition | null {
  const { sc } = sceneAt(s, sceneId); if (!sc || sc.transition.type === 'cut') return null;
  return nextTransition(s, sc, transitionChoiceOf(sc.transition), Math.round(frames), undefined);
}

/**
 * "Apply to all transitions": 이 장면의 모양 · 방향 · 길이를 첫 장면을 뺀 모든 장면에. 짧은 장면은 들어갈 수 있는 가장 긴 길이로 줄인다 (shortened = 줄어든 장면 수).
 * 되돌리기 한 단계 (replace). 이 장면이 첫 장면이거나 없으면 null
 */
export function applyTransitionToAll(s: ProjectSnapshot, sceneId: string): { snapshot: ProjectSnapshot; changed: number; shortened: number } | null {
  const { list, i, sc } = sceneAt(s, sceneId); if (!sc || i < 1) return null;
  const src = sc.transition; const choice = transitionChoiceOf(src);
  let changed = 0, shortened = 0;
  const next = new Map<string, Transition>();
  list.forEach((x, k) => {
    if (k === 0) return;
    const limit = transitionLimit(s, x.id);
    const want = src.durationFrames;
    const t = choice === 'cut' ? makeTransition('cut', 0) : makeTransition(choice, Math.min(want, limit), transitionDirOf(src));
    if (choice !== 'cut' && want > limit) shortened++;
    if (!transitionEquals(t, x.transition)) { changed++; next.set(x.id, t); }
  });
  return { snapshot: { ...s, scenes: s.scenes.map((x) => (next.has(x.id) ? { ...x, transition: next.get(x.id)! } : x)) }, changed, shortened };
}

/** 전환 길이 목록 (초): 한도 안의 것 + 지금 값 (목록에 없어도 보이게) */
export function transitionChoices(s: ProjectSnapshot, sceneId: string): number[] {
  const { sc } = sceneAt(s, sceneId); if (!sc) return [];
  const limit = transitionLimit(s, sceneId) / s.fps;
  const now = sc.transition.type === 'cut' ? null : Number((sc.transition.durationFrames / s.fps).toFixed(2));
  const list = SCENE_PANEL_CONFIG.transitionChoices.filter((n) => n <= limit + 1e-9 && n <= SCENE_LIMITS.maxTransitionSeconds);
  return [...new Set([...list, ...(now !== null ? [now] : [])])].sort((a, b) => a - b);
}

// ── 장면이 쓰는 것 (Source: 모델 · 사진 · 영상) ──
export type SceneSource = { kind: 'model' | 'image' | 'video'; assetId: string };

/** 지금 장면이 쓰는 것. 사진 · 영상 장면이 아직 비어 있으면 null */
export function sceneSource(s: ProjectSnapshot, sceneId: string): SceneSource | null {
  const { sc } = sceneAt(s, sceneId); const id = sc?.assetRefs[0]; if (!sc || !id) return null;
  return sc.kind === 'model' ? { kind: 'model', assetId: id } : { kind: s.assets.find((a) => a.id === id)?.kind === 'video' ? 'video' : 'image', assetId: id };
}

/**
 * 장면에 모델 · 사진을 넣는다 (Inspector "Source" · 레일 Media의 "Add to scene"). 자산이 스냅샷 목록에 없으면 더한다 (프로젝트 파일이어야 한다 — 저장할 때 서버가 확인).
 * 사진으로 바꿔도 카메라 설정은 남겨 둔다 (다시 모델로 돌아오면 그대로). 모델 장면에 프리셋이 없으면 orbit
 */
export function setSceneSource(s: ProjectSnapshot, sceneId: string, src: SceneSource): OpResult {
  const { sc } = sceneAt(s, sceneId); if (!sc) return { ok: false, reason: 'not-found' };
  const have = s.assets.find((a) => a.id === src.assetId);
  if (have && have.kind !== src.kind) return { ok: false, reason: 'out-of-range' };
  const base = have ? s : { ...s, assets: [...s.assets, { id: src.assetId, kind: src.kind }] };
  const patch: Partial<Scene> = src.kind === 'model'
    ? { kind: 'model', assetRefs: [src.assetId], cameraTrack: { ...sc.cameraTrack, preset: sc.cameraTrack.preset ?? (sc.cameraTrack.keyframes.length ? null : 'orbit') }, mediaMotion: null }
    // 영상은 느린 확대 없이, 사진은 있던 확대(없으면 기본). 영상으로 바꾸면 자르기는 처음부터 (다른 파일의 자른 곳을 쓰지 않는다)
    : src.kind === 'video' ? { kind: 'media', assetRefs: [src.assetId], mediaMotion: null, mediaClip: sc.assetRefs[0] === src.assetId ? sc.mediaClip ?? null : { ...DEFAULT_MEDIA_CLIP, fit: mediaClipOf(sc).fit } }
    : { kind: 'media', assetRefs: [src.assetId], mediaMotion: sc.mediaMotion ?? { ...SCENE_PANEL_CONFIG.mediaMotion } };
  return updateScene(base, sceneId, patch);
}

/** 레일 Media · Source 목록에 보일 것: 고정한 3D 모델(준비됐을 때 — id는 스냅샷의 모델 자산) + 준비된 사진 · 영상. poster = 영상의 첫 화면 그림 */
export type AssetChoice = { id: string; kind: 'model' | 'image' | 'video'; name: string; url: string | null; version: number | null; poster?: string | null; durationS?: number | null; logo?: boolean };
export function assetChoices(s: ProjectSnapshot, assets: ProjectAsset[], model: ProjectModel | null): AssetChoice[] {
  const modelId = s.assets.find((a) => a.kind === 'model')?.id;
  const out: AssetChoice[] = [];
  if (modelId && model?.state === 'ready') out.push({ id: modelId, kind: 'model', name: model.title, url: null, version: model.version });
  for (const a of assets) {
    if ((a.kind === 'image' || a.kind === 'video') && a.status === 'ready') {
      out.push({ id: a.id, kind: a.kind, name: a.name, url: a.url, version: null, poster: a.poster ?? null, durationS: a.durationS, logo: a.role === 'logo' });
    }
  }
  return out;
}

/**
 * 새로 올린 사진 · 영상을 영상에 놓는다 (Quick Create의 "+"): 비어 있는 사진 · 영상 장면을 먼저 채우고, 남은 것은 끝에 3초 장면으로 (전체 한도 안에서).
 * placed = 장면에 들어간 것의 수 (나머지는 프로젝트 파일로만 남는다)
 */
export function placeNewMedia(s: ProjectSnapshot, list: { id: string; kind: 'image' | 'video' }[], seconds = 3): { snapshot: ProjectSnapshot; placed: number } {
  let snap = s; let placed = 0;
  for (const a of list) {
    const empty = sortedScenes(snap.scenes).find((sc) => sc.kind === 'media' && !sc.assetRefs.length);
    if (empty) {
      const r = setSceneSource(snap, empty.id, { kind: a.kind, assetId: a.id });
      if (r.ok) { snap = r.snapshot; placed++; }
      continue;
    }
    const dur = secondsToFrames(seconds, snap.fps);
    if (snap.durationFrames + dur > maxTotalFrames(snap.fps, snap.templateSlug)) continue;
    const last = sortedScenes(snap.scenes).at(-1);
    const add = addScene(snap, { kind: 'media', durationFrames: dur, assetRefs: [], ...(last ? { after: last.id } : {}) });
    if (!add.ok || !add.sceneId) continue;
    const r = setSceneSource(add.snapshot, add.sceneId, { kind: a.kind, assetId: a.id });
    if (r.ok) { snap = r.snapshot; placed++; }
  }
  return { snapshot: snap, placed };
}

// ── 템플릿의 모습 (이 장면만) ──
/** 템플릿이 이 자리(같은 순번, 장면이 더 많으면 돌아가며)에 쓰는 장면 — 배경 · 카메라 움직임 · 전환의 출처 */
function templateScene(s: ProjectSnapshot, index: number, slug: MediaTemplateSlug): Scene {
  // 템플릿 본래의 장면 목록 (조립 장면 하나 — 단계가 없을 때의 외관 몽타주 컷으로 나뉘지 않게)
  const built = buildProjectFromTemplate(slug, { aspect: s.aspect, fps: s.fps, hasModel: true, modelAssetId: 'model', hasBuildSteps: true }).snapshot;
  const list = sortedScenes(built.scenes);
  return list[index % list.length]!;
}

/**
 * 이 장면에 템플릿의 모습을 입힌다: 배경 · 카메라 움직임(모델 장면만 — 손으로 둔 키프레임은 프리셋으로 돌아간다) · 들어오는 전환(한도 안).
 * 글자 · 음악 · 모델 애니메이션 · 길이 · 다른 장면은 그대로. 프로젝트 전체를 바꾸려면 레일의 Templates(applyTemplate 'keep-content')
 */
export function applyTemplateLook(s: ProjectSnapshot, sceneId: string, slug: MediaTemplateSlug): OpResult {
  const { i, sc } = sceneAt(s, sceneId); if (!sc) return { ok: false, reason: 'not-found' };
  const ref = templateScene(s, i, slug);
  const limit = transitionLimit(s, sceneId);
  const transition: Transition = ref.transition.type === 'cut' || limit < 1 ? { type: 'cut', durationFrames: 0 } : { type: ref.transition.type, durationFrames: Math.min(limit, ref.transition.durationFrames) };
  const patch: Partial<Scene> = { environment: { ...sc.environment, background: ref.environment.background }, transition };
  if (sc.kind === 'model') patch.cameraTrack = { preset: ref.cameraTrack.preset, options: { ...ref.cameraTrack.options }, keyframes: [] };
  return updateScene(s, sceneId, patch);
}

/** 이 장면이 지금 어느 템플릿의 모습 그대로인지 (applyTemplateLook과 같은 비교). 손댔으면 null */
export function templateLookOf(s: ProjectSnapshot, sceneId: string): MediaTemplateSlug | null {
  const { sc } = sceneAt(s, sceneId); if (!sc) return null;
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const hit = MEDIA_TEMPLATES.find((t) => {
    const r = applyTemplateLook(s, sceneId, t.slug); if (!r.ok) return false;
    const next = r.snapshot.scenes.find((x) => x.id === sceneId)!;
    return same(next.environment, sc.environment) && same(next.transition, sc.transition) && same(next.cameraTrack, sc.cameraTrack);
  });
  return hit?.slug ?? null;
}
