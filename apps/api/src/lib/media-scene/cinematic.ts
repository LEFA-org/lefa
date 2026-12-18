// Cinematic (템플릿 개편 S9 · 계약서 3장 ①): 모델은 정지하고 카메라와 빛만 움직이는 18초 제품 광고. 순수 — 서버(처음 모습)와 웹(카드 · 템플릿 바꾸기)이 같이 쓴다.
//
// 컷 구성: First Glimpse(어둠에서 모서리에만 빛이 스친다) → Macro(디테일 하나에 바싹) → Silhouette(역광 림) → Tracking(옆면을 낮게 빠르게 지나가며 빛이 쓸고 간다) →
//          Detail 1~3(짧은 클로즈업 이음) → Hero Reveal(flash 전환 · 빛이 완전히 켜지며 전체 공개) → Signature(감속 · 작품 이름 · 만든 이). 조립 장면은 없다.
// 새 스키마 필드 없음: 카메라 프리셋(orbit · focus · dolly) · Scene.lightKeys(S5) · 전환 kind flash · ProjectSnapshot.post(S6)만 쓴다. 효과음(S8)은 템플릿 기본 켬 — Hero Reveal의 flash에 impact, Tracking의 push에 whoosh.
// 카메라는 프리셋(키프레임을 굳히지 않는다)이라 비율 · 모델 버전이 바뀌어도 맞는다. 숫자는 모두 ../media-cinematic-config (TBD)
import { CINEMATIC_CONFIG as C, CINEMATIC_DEFAULT_MOOD, CINEMATIC_MOOD_SPECS, isCinematicMood, type CinematicLight, type CinematicMood, type CinematicRole } from '../media-cinematic-config';
import { DIRECTION_CONFIG, DIRECTOR_CONFIG, ENDING_CONFIG } from '../media-direction-config';
import { boundsSphere, length, sub } from './camera';
import { focusOptions, groupKey, modelFacts, type DetailGroup } from './director';
import type { ModelInfo, ModelInstanceInfo } from './evaluate';
import { lightReveal, lightSweep } from './light-keys';
import { createScene } from './ops';
import { modelProfile } from './model-facts';
import type { Post } from './post';
import { DEFAULT_CAMERA_OPTIONS, minSceneFrames, secondsToFrames, type Bounds, type CameraPreset, type CameraPresetOptions, type LightKey, type MediaAspect, type Scene, type Vec3 } from './schema';
import { makeTransition } from './transition';
import { protectLast } from './ending';

export { CINEMATIC_MOODS, CINEMATIC_DEFAULT_MOOD, isCinematicMood, type CinematicMood } from '../media-cinematic-config';
/** 모르는 값 · 다른 템플릿의 Mood 이름은 기본(Midnight)으로 — 템플릿을 바꿔도 남는 direction.atmosphere가 이 템플릿의 것이 아닐 수 있다 (Golden Hour · Industrial은 첫 공개 밖) */
export const cinematicMoodFrom = (v: unknown): CinematicMood => (isCinematicMood(v) ? v : CINEMATIC_DEFAULT_MOOD);
/** Mood의 배경 (템플릿 바꾸기가 "사람이 고른 배경"과 구별한다) */
export const cinematicBackground = (v: unknown) => CINEMATIC_MOOD_SPECS[cinematicMoodFrom(v)].background;
/** Mood의 후처리 기본값 (ProjectSnapshot.post) */
export const cinematicPost = (v: unknown): Post => ({ ...CINEMATIC_MOOD_SPECS[cinematicMoodFrom(v)].post });
export const sameCinematicPost = (a: Post | undefined, b: Post): boolean => !!a && Object.keys(a).length === Object.keys(b).length && Object.entries(b).every(([k, v]) => (a as Record<string, number | undefined>)[k] === v);

/** 장면 이름 (영어 = 번역 키). 디테일은 "Detail n" */
export const CINEMATIC_SCENE_NAMES = { glimpse: 'First glimpse', macro: 'Macro', silhouette: 'Silhouette', tracking: 'Tracking', detail: 'Detail', hero: 'Hero reveal', signature: 'Signature' } as const;

const posOf = (i: ModelInstanceInfo): Vec3 | null => (i.transform && i.transform.length >= 15 ? [i.transform[12]!, i.transform[13]!, i.transform[14]!] : null);
const diag = (b: Bounds) => length(sub(b.max, b.min));
const clamp01 = (x: number) => (Number.isFinite(x) ? Math.max(0, Math.min(1, x)) : 0);

// ── 클로즈업 고르기 ──
/**
 * 부품 묶음 후보가 모자란 모델(서브모델 · 조립 단계가 없는 것)을 위해 부품 위치로 칸을 나눠 고른 후보 (director DetailGroup 모양). 서브모델 · 단계 후보와 같은 점수식(바깥 · 높이 · 밀도 — 색 대비는 없다).
 * S12(공간 기반 후보 — model-facts의 source 'space')가 오면 그쪽을 쓰고 이 함수는 없앤다
 */
export function spaceSpots(model: ModelInfo): DetailGroup[] {
  const S = C.space; const D = DIRECTOR_CONFIG; const b = model.bounds; const total = model.instances.length;
  const pts = model.instances.flatMap((i) => { const p = posOf(i); return p ? [{ i, p }] : []; });
  if (pts.length < S.minParts) return [];
  const size = sub(b.max, b.min); const mc = boundsSphere(b).center; const modelDiag = diag(b);
  const cell = (p: Vec3) => [0, 1, 2].map((k) => { const n = k === 1 ? S.gridY : S.gridXZ; return Math.min(n - 1, Math.max(0, Math.floor(((p[k]! - b.min[k]!) / Math.max(1e-6, size[k]!)) * n))); }).join(',');
  const by = new Map<string, typeof pts>();
  for (const x of pts) { const k = cell(x.p); const l = by.get(k); if (l) l.push(x); else by.set(k, [x]); }
  const horiz = Math.max(1e-6, Math.hypot(size[0]!, size[2]!) / 2); const modelVol = Math.max(1, size[0]! * size[1]! * size[2]!);
  const out: DetailGroup[] = [];
  for (const [, list] of by) {
    if (list.length < S.minParts) continue;
    const ps = list.map((x) => x.p);
    const span = Math.hypot(...[0, 1, 2].map((a) => Math.max(...ps.map((p) => p[a]!)) - Math.min(...ps.map((p) => p[a]!))));
    const pad = Math.min(D.groupPadMm, modelDiag * D.padFraction, Math.max(D.groupPadMinMm, span * D.groupPadShare));
    const box: Bounds = { min: [0, 1, 2].map((a) => Math.min(...ps.map((p) => p[a]!)) - pad) as Vec3, max: [0, 1, 2].map((a) => Math.max(...ps.map((p) => p[a]!)) + pad) as Vec3 };
    if (diag(box) > modelDiag * D.candidate.maxSize) continue;
    const center = boundsSphere(box).center;
    const outer = clamp01(Math.hypot(center[0] - mc[0], center[2] - mc[2]) / horiz);
    const height = clamp01(Math.abs(center[1] - mc[1]) / Math.max(1e-6, size[1]! / 2));
    const gs = sub(box.max, box.min); const r = (list.length / Math.max(1, gs[0]! * gs[1]! * gs[2]!)) / (total / modelVol); const density = clamp01(r / (1 + r));
    const w = D.weights; const score = (w.outer * outer + w.height * height + w.density * density) / (w.outer + w.height + w.density);
    const ids = list.map((x) => x.i.id).sort().slice(0, S.maxIds);
    out.push({ targetIds: ids, key: groupKey(ids), kind: 'step', name: null, count: list.length, box, center, score, scores: { outer, height, contrast: 0, density } });
  }
  return out.sort((x, y) => y.score - x.score || (x.key < y.key ? -1 : 1));
}

/** 부품 원점의 무게중심 (모델의 몸통 위치 — 바닥에 흩어진 소품이 아니라 본체 쪽 후보를 고르는 기준). 모델 정보마다 한 번 */
const massCache = new WeakMap<ModelInfo, Vec3 | null>();
function massCenter(model: ModelInfo): Vec3 | null {
  if (massCache.has(model)) return massCache.get(model)!;
  const ps = model.instances.flatMap((i) => { const p = posOf(i); return p ? [p] : []; });
  const c: Vec3 | null = ps.length ? [0, 1, 2].map((a) => ps.reduce((t, p) => t + p[a]!, 0) / ps.length) as Vec3 : null;
  massCache.set(model, c); return c;
}

/** 클로즈업 후보의 점수 (0..1): 크기 · 보이는 정도 · 색 대비 · 밀도 · 몸통에 가까움 — media-cinematic-config closeup */
export function closeupScore(g: DetailGroup, model: ModelInfo): number {
  const K = C.closeup; const W = K.weights; const modelDiag = Math.max(1e-6, diag(model.bounds));
  const size = clamp01((diag(g.box) / modelDiag - K.size.min) / Math.max(1e-6, K.size.ideal - K.size.min));
  const mc = massCenter(model); const core = mc ? clamp01(1 - length(sub(g.center, mc)) / Math.max(1e-6, modelDiag * K.coreRadius)) : 0.5;
  const sum = W.size + W.visible + W.contrast + W.density + W.core;
  return (W.size * size + W.visible * g.scores.outer + W.contrast * g.scores.contrast + W.density * g.scores.density + W.core * core) / sum;
}

/** 후보를 점수 순으로 서로 충분히 떨어진 것만 n개 (이름이 있는 후보는 같은 이름을 두 번 고르지 않는다 — 같은 모양의 묶음이 여러 곳에 있다). 너무 작은 묶음은 뒤로 미룬다 */
function pickCloseups(list: readonly DetailGroup[], n: number, model: ModelInfo, taken: readonly DetailGroup[] = []): DetailGroup[] {
  const modelDiag = diag(model.bounds); const min = modelDiag * (taken.length ? C.space.minSeparation : DIRECTOR_CONFIG.minSeparation); const out: DetailGroup[] = [];
  const big = (g: DetailGroup) => diag(g.box) >= modelDiag * C.closeup.size.min;
  const ranked = list.map((g) => ({ g, s: closeupScore(g, model) })).sort((x, y) => y.s - x.s || (x.g.key < y.g.key ? -1 : 1)).map((x) => x.g);
  for (const g of [...ranked.filter(big), ...ranked.filter((x) => !big(x))]) {
    if (out.length >= n) break;
    if ([...taken, ...out].every((x) => length(sub(x.center, g.center)) >= min && !(g.name && x.name === g.name))) out.push(g);
  }
  return out;
}

/**
 * Macro 하나 + 디테일 컷의 클로즈업 후보 (점수 순): 서브모델 · 조립 단계 후보를 모델의 특징으로 다시 매겨 먼저(closeupScore), 모자라면 부품 위치로 나눈 후보로 채운다.
 * 모델 정보가 없거나 후보가 하나도 없으면 빈 목록 (Macro는 전체 모델에 다가가는 컷으로 대신)
 */
export function cinematicSpots(model: ModelInfo | null | undefined, want: number = 1 + C.maxDetails): DetailGroup[] {
  if (!model) return [];
  const facts = modelFacts(model); if (!facts) return [];
  const first = pickCloseups(facts.groups, want, model);
  if (first.length >= want) return first;
  return [...first, ...pickCloseups(spaceSpots(model), want - first.length, model, first)];
}

// ── 컷 길이 ──
/** 컷 목록과 길이 (프레임): 비율대로 나누고 끝점을 반올림해 합이 정확히 total. 최소 길이 · 엔딩 목표 길이를 지킨다. 아주 짧으면 디테일 컷부터 뺀다 */
export function cinematicPlan(totalFrames: number, fps: number, details: number): { role: CinematicRole; frames: number }[] {
  const min = minSceneFrames(fps); const ending = secondsToFrames(ENDING_CONFIG.targetSeconds, fps);
  const k = Math.max(0, Math.min(C.maxDetails, details));
  let roles: CinematicRole[] = ['glimpse', 'macro', 'silhouette', 'tracking', ...Array.from({ length: k }, () => 'detail' as const), 'hero', 'signature'];
  // 아주 짧으면 컷을 뺀다 (C.dropOrder 순서): 모든 컷이 최소 길이를 갖고 엔딩(Signature)이 목표 길이를 갖도록 — 그래도 모자라면 최소 길이만 지킨다
  const fits = (n: number) => totalFrames >= n * min + Math.max(0, ending - min);
  for (const drop of C.dropOrder) {
    if (roles.length <= 2 || fits(roles.length)) break;
    const i = roles.lastIndexOf(drop); if (i >= 0) roles = roles.filter((_, j) => j !== i);
  }
  while (roles.length > 2 && totalFrames < roles.length * min) roles = roles.filter((_, j) => j !== roles.length - 3); // 마지막 안전장치: Hero reveal 앞의 컷부터
  const secs = roles.map((r) => C.seconds[r]); const sum = secs.reduce((a, b) => a + b, 0);
  let acc = 0; const ends = secs.map((x) => { acc += x; return Math.round((acc / sum) * totalFrames); });
  const lens = ends.map((e, i) => e - (i ? ends[i - 1]! : 0));
  for (let i = 0; i < lens.length; i++) while (lens[i]! < min) { const j = lens.indexOf(Math.max(...lens)); if (lens[j]! <= min) break; lens[j]!--; lens[i]!++; }
  const protectedLens = protectLast(lens, min, ending);
  return roles.map((role, i) => ({ role, frames: protectedLens[i]! }));
}

// ── 빛 ──
type LightOut = { lighting: Scene['environment']['lighting']; lightKeys?: LightKey[] };
/** 역할의 빛: 밝기가 변하면 lightReveal(어둠에서 켜진다), 아니면 정적. 빛이 쓸고 지나가는 Tracking은 lightSweep */
function lightOf(L: CinematicLight, durationFrames: number, sweep = false): LightOut {
  const lighting = { preset: L.preset, intensity: L.to, azimuthDeg: L.azimuthDeg };
  const warmth = L.warmth ?? 0;
  if (sweep) return { lighting, lightKeys: lightSweep(durationFrames, { fromDeg: C.sweepDeg.from, toDeg: C.sweepDeg.to, intensity: L.to, ...(warmth ? { warmth } : {}), easing: 'ease-in-out' }) };
  // 밝기가 그대로면 정적 빛 (따뜻함은 환경 값에 없어서 키 하나로만 실을 수 있다)
  if (L.from === L.to) return { lighting, ...(warmth ? { lightKeys: [{ frame: 0, intensity: L.to, azimuthDeg: L.azimuthDeg, warmth }] } : {}) };
  return { lighting, lightKeys: lightReveal(durationFrames, { fromIntensity: L.from, toIntensity: L.to, azimuthDeg: L.azimuthDeg, fromWarmth: warmth ? warmth - 0.25 : -0.3, toWarmth: warmth, revealFrames: Math.max(1, Math.round(durationFrames * 0.85)), easing: 'ease-out' }) };
}

// ── 장면 ──
export type CinematicBuild = {
  fps: number; totalFrames: number; aspect: MediaAspect; modelId: string; model: ModelInfo | null;
  /** direction.atmosphere (사람이 고른 Mood — 없으면 Midnight) */
  atmosphere?: unknown;
  /** 고른 정면 (디테일 카메라가 모델 안으로 들어가는지 볼 때) */
  frontYawDeg?: number | null;
};
const FRONT = -DIRECTION_CONFIG.heroOffsetDeg; // 영웅 각도에서 본 정면의 방위

/**
 * 장면들 (한 번에 이어 붙인 것: 첫 장면 시작 0, 마지막 장면 끝 = totalFrames). 글자는 templates.ts가 마지막 장면(엔딩 카드)에만 얹는다.
 * Mood가 배경 · 빛 · 카메라 속도 · 고도를 정한다 (첫 컷의 빛은 어둠에서, Pure는 흐린 빛에서 켜진다)
 */
export function cinematicScenes(o: CinematicBuild): Scene[] {
  const mood = cinematicMoodFrom(o.atmosphere); const M = CINEMATIC_MOOD_SPECS[mood];
  const spots = cinematicSpots(o.model);
  const plan = cinematicPlan(o.totalFrames, o.fps, Math.max(0, spots.length - 1));
  const profile = modelProfile(o.model);
  const wide = (profile?.aspect.widthToHeight ?? 1) >= C.turn.tracking.wideAspect;
  const el = (deg: number) => deg + M.elevationShift;
  const cam = (preset: CameraPreset, c: Partial<CameraPresetOptions>): Scene['cameraTrack'] => ({ preset, options: { ...DEFAULT_CAMERA_OPTIONS, fov: C.fov, fill: DIRECTION_CONFIG.fill.target, ...c }, keyframes: [] });
  const orbit = (fill: number, elevationDeg: number, turn: number, yawOffsetDeg: number, easing: CameraPresetOptions['easing'] = 'ease-in-out') =>
    cam('orbit', { fill, elevationDeg: el(elevationDeg), turnDeg: turn * M.speed, yawOffsetDeg, easing });
  /** 클로즈업: 후보가 있으면 focus (그쪽 방위 · 모델 밖으로 고도를 올린다 — director focusOptions), 없으면 전체 모델에 다가가는 dolly */
  const closeUp = (spot: DetailGroup | undefined, dur: number, push: number, turn: number, elevationDeg: number): Scene['cameraTrack'] => {
    if (!spot || !o.model) return cam('dolly', { fill: C.fill.close, elevationDeg: el(elevationDeg), push: push * 2, yawOffsetDeg: FRONT + 20, easing: 'ease-out' });
    return { preset: 'focus', options: { ...focusOptions({ bounds: o.model.bounds }, spot, { camera: { motion: 'focus', yaw: 'spot', yawDeltaDeg: turn * M.speed, push, elevationDeg: el(elevationDeg) } }, o.aspect, dur, o.frontYawDeg ?? null), fov: C.fov }, keyframes: [] };
  };
  let at = 0; let detail = 0;
  return plan.map(({ role, frames }, index): Scene => {
    const L = M.light[role];
    const base = { id: `scene-${index + 1}`, order: index, startFrame: at, durationFrames: frames, kind: 'model' as const, assetRefs: [o.modelId], mediaMotion: null };
    const lit = lightOf(L, frames, role === 'tracking');
    const environment: Scene['environment'] = { background: M.background, lighting: lit.lighting };
    const light = lit.lightKeys ? { lightKeys: lit.lightKeys } : {};
    let cameraTrack: Scene['cameraTrack']; let name: string = CINEMATIC_SCENE_NAMES[role]; let transition: Scene['transition'] = { type: 'cut', durationFrames: 0 };
    switch (role) {
      case 'glimpse': cameraTrack = orbit(C.fill.glimpse, C.elevationDeg.glimpse, C.turn.glimpse, C.yaw.glimpse, 'ease-out'); break;
      case 'macro': cameraTrack = closeUp(spots[0], frames, C.push.macro, C.turn.macro, C.elevationDeg.macro); break;
      case 'silhouette': cameraTrack = orbit(C.fill.silhouette, C.elevationDeg.silhouette, -C.turn.silhouette, C.yaw.silhouette, 'linear'); break;
      case 'tracking': {
        // 옆면(정면 + 90°) 가운데를 중심으로 빠르게 지나간다 — 가로로 긴 모델은 넓게, 키 큰 모델은 좁게
        const turn = (wide ? C.turn.tracking.wide : C.turn.tracking.narrow) * M.speed;
        cameraTrack = cam('orbit', { fill: C.fill.tracking, elevationDeg: el(C.elevationDeg.tracking), turnDeg: turn, yawOffsetDeg: FRONT + 90 - turn / 2, easing: 'ease-in-out' });
        transition = makeTransition('push', Math.min(secondsToFrames(C.transition.trackingPushS, o.fps), Math.floor(frames / 2)), 'left');
        break;
      }
      case 'detail': {
        const n = detail++; const spot = spots[1 + n];
        cameraTrack = closeUp(spot, frames, C.push.detail, n % 2 ? -C.turn.detail : C.turn.detail, C.elevationDeg.detail);
        name = spot?.name ?? `${CINEMATIC_SCENE_NAMES.detail} ${n + 1}`;
        break;
      }
      case 'hero': {
        // 빛이 완전히 켜지며 전체 공개: flash 전환 (impact) → 영웅 각도로 일정하게 돌며 (Signature가 이어받는다)
        cameraTrack = orbit(C.fill.hero, C.elevationDeg.hero, -C.turn.hero, C.yaw.hero, 'linear');
        transition = makeTransition('flash', Math.max(1, Math.min(secondsToFrames(C.transition.heroFlashS, o.fps), Math.floor(frames / 2), Math.floor((plan[index - 1]?.frames ?? frames) / 2))));
        break;
      }
      case 'signature': cameraTrack = orbit(C.fill.signature, C.elevationDeg.signature, -C.turn.signature, C.yaw.hero - C.turn.hero * M.speed, 'ease-out'); break;
    }
    at += frames;
    return createScene({ ...base, name, environment, cameraTrack, transition, ...light });
  });
}
