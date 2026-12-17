// Exploded View (템플릿 개편 S3 · 계약서 3장 ③): 부품이 나가 머물고 돌아오는 10초. 순수 — 서버(처음 모습)와 웹(카드 · 템플릿 바꾸기)이 같이 쓴다.
//
// 구조: 장면 셋 — Complete(완성 모델, 처음) · Exploded(분해 · 검사 · 재결합, 가운데) · Finish(처음과 같은 화면으로 돌아와 엔딩 카드).
// 계약서의 다섯 구간(Complete · Separation · Inspection · Reassembly · Finish) 가운데 셋은 장면 하나 안에서 이어진다: 부품 위치는 장면 안에서만 이어지는데(트랙은 장면 밖으로 못 나간다),
// 장면을 셋으로 쪼개면 분해된 상태가 컷마다 끊긴다. 기존 explode 트랙(나감 → 머묾 → 돌아옴, evaluate.ts)을 그대로 쓰되 머무는 구간이 짧아서(0.55 − 0.45 = 0.1), 같은 곡선의 트랙 둘을
// 겹쳐 맞교대한다: A(나감 · 머묾 · 돌아옴)의 돌아옴과 B(나감 · 머묾 · 돌아옴)의 나감이 같은 구간에서 정확히 반대로 움직여(대칭 이징) 합이 늘 1 — 가운데가 길게 머문다. B의 끝에서 모든 부품이 원래 자리.
// 새 스키마 필드 없음: explode 트랙 · directions(서브모델별 방향) · distanceFit · 저장된 카메라 키프레임만 쓴다.
import { EXPLODED_CONFIG as C, EXPLODED_DEFAULT_VARIANT, EXPLODED_VARIANTS, type ExplodedVariant } from '../media-exploded-config';
import { DIRECTION_CONFIG, ENDING_CONFIG } from '../media-direction-config';
import { add, boundsSphere, dot, projectBox, cameraAt, ease, fitToBox, interpolatePose, length, normalize, scale, sub, viewDir } from './camera';
import { evaluateScene, sceneCameraKeys, submodelsInUse, type ModelInfo, type ModelInstanceInfo } from './evaluate';
import { createAnimationTrack, createScene } from './ops';
import { DEFAULT_CAMERA_OPTIONS, minSceneFrames, secondsToFrames, sortedScenes, type AnimationDirection, type AnimationTrack, type Bounds, type CameraPose, type Keyframe, type MediaBackground, type ProjectSnapshot, type Scene, type Vec3 } from './schema';
import { safeZoneRect } from './text';

export { EXPLODED_VARIANTS, EXPLODED_DEFAULT_VARIANT, type ExplodedVariant };
export const isExplodedVariant = (v: unknown): v is ExplodedVariant => typeof v === 'string' && (EXPLODED_VARIANTS as readonly string[]).includes(v);

const posOf = (i: ModelInstanceInfo): Vec3 | null => (i.transform && i.transform.length >= 15 ? [i.transform[12]!, i.transform[13]!, i.transform[14]!] : null);

// ── 분해 계획: 어느 부품이 어느 쪽으로 얼마나 ──
/** 트랙 하나가 맡는 부품 묶음 (targetIds가 비면 모델 전체) */
export type ExplodedGroup = { name: string; targetIds: string[]; unit: 'part' | 'submodel'; direction: AnimationDirection; directions?: Record<string, AnimationDirection>; fit: number };
export type ExplodedPlan = {
  /** 고른 Variant · 실제로 쓰는 Variant */
  asked: ExplodedVariant; variant: ExplodedVariant;
  /** Submodel을 골랐지만 서브모델이 없어 공간 기반(Radial)으로 대신했다 — 카드는 이때 Submodel을 잠근다 */
  spaceFallback: boolean;
  /** 층 · 구역이 부품 id를 너무 많이 적어야 해서 Radial로 대신했다 (스냅샷 크기 한도) */
  tooLarge: boolean;
  groups: ExplodedGroup[];
};

/** 이 모델에서 Variant를 고를 수 있는지: Submodel은 서브모델이 둘 이상일 때만 (modelProfile().hasSubmodels와 같은 문턱) */
export const explodedVariantAvailable = (v: ExplodedVariant, model: ModelInfo | null | undefined): boolean => v !== 'submodel' || (!!model && submodelsInUse(model).length >= 2);

const axisDirs = (axis: 0 | 1 | 2): [AnimationDirection, AnimationDirection] => (axis === 0 ? ['left', 'right'] : axis === 1 ? ['below', 'above'] : ['back', 'front']);
/** 가장 큰 축으로 본 방향: 가운데에서 그쪽으로 (거의 가운데면 위) */
function dominantDir(v: Vec3): AnimationDirection {
  const a = [0, 1, 2].reduce((m, k) => (Math.abs(v[k]!) > Math.abs(v[m]!) ? k : m), 0) as 0 | 1 | 2;
  if (Math.abs(v[a]!) < 1e-6) return 'above';
  return axisDirs(a)[v[a]! > 0 ? 1 : 0];
}

/** 축 하나를 같은 폭의 층 여러 개로 나눠 (비어 있는 층은 건너뛴다) 가운데에서 먼 층일수록 멀리, 가운데 양쪽은 반대로 */
function bands(model: ModelInfo, axis: 0 | 1 | 2): ExplodedGroup[] | null {
  const K = C.bands; const [neg, pos] = axisDirs(axis);
  const at = model.instances.map((i) => posOf(i)?.[axis] ?? null);
  const vals = at.filter((v): v is number => v !== null);
  if (!vals.length) return null;
  const lo = Math.min(...vals), hi = Math.max(...vals);
  if (!(hi - lo > 1e-6)) return null;
  const ids: string[][] = Array.from({ length: K }, () => []);
  model.instances.forEach((i, n) => { const v = at[n]; if (v !== null) ids[Math.min(K - 1, Math.floor(((v! - lo) / (hi - lo)) * K))]!.push(i.id); });
  if (ids.reduce((s, l) => s + l.length, 0) > C.maxTargetIds) return null;
  const out: ExplodedGroup[] = [];
  ids.forEach((l, b) => {
    if (!l.length) return;
    const t = (b - (K - 1) / 2) / ((K - 1) / 2);
    out.push({ name: `Layer ${b + 1}`, targetIds: l, unit: 'part', direction: t < 0 ? neg : pos, fit: C.distanceFit * (C.bandInner + (1 - C.bandInner) * Math.abs(t)) });
  });
  return out.length >= 2 ? out : null;
}

/**
 * 분해 계획. 모델 정보가 없으면 Radial (카드 · 모델을 읽기 전). Variant:
 *  - radial: 모델 가운데에서 바깥으로 — 서브모델이 있으면 서브모델째, 없으면 부품마다
 *  - vertical · horizontal: 층 · 구역(가운데에서 먼 쪽일수록 멀리) — 위아래(또는 가로 · 세로 중 긴 쪽)로 갈라진다
 *  - submodel: 서브모델 단위, 서브모델마다 가운데에서 가장 큰 축 방향 (directions). 서브모델이 없으면 Radial로 대신
 */
export function explodedPlan(model: ModelInfo | null | undefined, asked: ExplodedVariant = EXPLODED_DEFAULT_VARIANT): ExplodedPlan {
  const hasSub = explodedVariantAvailable('submodel', model);
  const radial: ExplodedGroup[] = [{ name: 'Radial', targetIds: [], unit: hasSub ? 'submodel' : 'part', direction: 'outward', fit: C.distanceFit }];
  const done = (variant: ExplodedVariant, groups: ExplodedGroup[], o: { spaceFallback?: boolean; tooLarge?: boolean } = {}): ExplodedPlan => ({ asked, variant, spaceFallback: !!o.spaceFallback, tooLarge: !!o.tooLarge, groups });
  if (!model || asked === 'radial') return done('radial', radial);
  if (asked === 'submodel') {
    if (!hasSub) return done('radial', radial, { spaceFallback: true });
    const center = boundsSphere(model.bounds).center;
    const by = new Map<number, Vec3[]>();
    for (const i of model.instances) { const p = posOf(i); if (p && typeof i.submodel === 'number') { const l = by.get(i.submodel); if (l) l.push(p); else by.set(i.submodel, [p]); } }
    const directions: Record<string, AnimationDirection> = {};
    for (const [id, ps] of by) directions[`submodel:${id}`] = dominantDir(sub(scale(ps.reduce((a, p) => add(a, p), [0, 0, 0] as Vec3), 1 / ps.length), center));
    return done('submodel', [{ name: 'Submodels', targetIds: [], unit: 'submodel', direction: 'outward', directions, fit: C.distanceFit }]);
  }
  const b = model.bounds; const wide = b.max[0]! - b.min[0]! >= b.max[2]! - b.min[2]! ? 0 : 2;
  const groups = bands(model, asked === 'vertical' ? 1 : wide);
  return groups ? done(asked, groups) : done('radial', radial, { tooLarge: model.instances.length > 0 });
}

// ── 타이밍 ──
export type ExplodedTiming = {
  /** 분해 장면 길이 · 트랙 A의 시작 · 길이 · B의 시작 (장면 안 프레임). 트랙이 하나뿐이면 b = null */
  frames: number; aStart: number; len: number; bStart: number | null;
  /** 모든 부품이 나가 자리를 잡은 프레임 · 첫 부품이 돌아오기 시작하는 프레임 · 모든 부품이 돌아온 프레임 */
  outEnd: number; holdEnd: number; backEnd: number;
};
/**
 * 장면 길이(프레임)에 맞춘 두 트랙의 자리. 트랙 길이 − 1 = 20m이면 B가 A보다 정확히 0.55 늦어(= 11m프레임) 맞교대가 한 프레임 오차 없이 맞는다.
 * 남는 프레임은 앞 · 뒤에 반씩 (조용한 완성 모습). 너무 짧으면(32프레임 미만) 트랙 하나가 장면 전체 (엔진의 곡선 그대로)
 */
export function explodedTiming(frames: number): ExplodedTiming {
  const cv = C.curve;
  if (frames < 32) {
    const step = Math.max(1, frames - 1);
    return { frames, aStart: 0, len: frames, bStart: null, outEnd: Math.round((cv.out + cv.stagger) * step), holdEnd: Math.round(cv.backStart * step), backEnd: step };
  }
  const m = Math.floor((frames - 1) / 31); const step = 20 * m; const b = 11 * m;
  const slack = frames - (b + step + 1); const a0 = Math.floor(slack / 2);
  return { frames, aStart: a0, len: step + 1, bStart: a0 + b, outEnd: a0 + Math.round((cv.out + cv.stagger) * step), holdEnd: a0 + b + Math.round(cv.backStart * step), backEnd: a0 + b + step };
}

/** 분해 트랙: 묶음마다 A(나감)와 B(돌아옴) 한 쌍 (짧은 장면은 A만) */
export function explodeTracks(plan: ExplodedPlan, frames: number, idPrefix = 'exploded'): AnimationTrack[] {
  const T = explodedTiming(frames);
  const mk = (g: ExplodedGroup, k: number, tag: 'a' | 'b', start: number): AnimationTrack => createAnimationTrack({
    id: `${idPrefix}-${tag}-${k + 1}`, kind: 'explode', name: tag === 'a' ? 'Explode' : 'Reassemble', startFrame: start, durationFrames: T.len, targetIds: g.targetIds,
    order: 'bottom-up', unit: g.unit, direction: g.direction, ...(g.directions ? { directions: g.directions } : {}),
    // 거리는 모델 상자 대각선의 비율 (travelMm — 미리보기 · 내보내기 · 카메라 맞춤이 같은 값). distanceStuds는 비율이 먼저 닿도록 넉넉히
    distanceStuds: 400, distanceFit: g.fit, easing: 'ease-in-out', seed: 42, spinDeg: 0,
  });
  return plan.groups.flatMap((g, k) => (T.bStart === null ? [mk(g, k, 'a', T.aStart)] : [mk(g, k, 'a', T.aStart), mk(g, k, 'b', T.bStart)]));
}

// ── 장면 ──
/** 장면 길이 (프레임): Complete · Finish(엔딩 카드 — 적어도 ENDING_CONFIG 목표 길이) · 나머지가 분해 장면. 아주 짧은 영상은 Complete · Finish를 줄여 분해 장면이 장면 최소 길이를 지킨다 */
export function explodedFrames(totalFrames: number, fps: number): [number, number, number] {
  const S = C.seconds; const min = minSceneFrames(fps);
  let a = Math.max(min, Math.round((totalFrames * S.complete) / S.total));
  let z = Math.max(min, Math.round((totalFrames * S.finish) / S.total), secondsToFrames(ENDING_CONFIG.targetSeconds, fps)); // 엔딩 카드는 짧은 영상에서도 목표 길이
  while (totalFrames - a - z < min && (a > min || z > min)) { if (a >= z && a > min) a--; else if (z > min) z--; else a--; }
  return [a, totalFrames - a - z, z];
}
/** 장면 이름 (영어 = 번역 키) */
export const EXPLODED_SCENE_NAMES = ['Whole', 'Pull apart', 'Ending'] as const;

export type ExplodedBuild = { fps: number; totalFrames: number; background: MediaBackground; modelId: string; model: ModelInfo | null; variant?: string | null };
/**
 * 장면 셋 (카메라는 프리셋 — 글자 · 모델이 아직 없어도 열린다). 모델 정보가 있고 글자가 놓인 뒤 withExplodedCamera가 카메라를 굳힌다.
 * 방위는 이어진다: Complete가 처음 방위에서 completeTurnDeg 돌고, 분해 장면이 exploded.turnDeg 더 돌고, Finish가 둘을 되돌아 처음 방위에서 끝난다 ("처음과 같은 화면으로 복귀")
 */
export function explodedScenes(o: ExplodedBuild): Scene[] {
  const K = C.camera; const [f1, f2, f3] = explodedFrames(o.totalFrames, o.fps);
  const environment: Scene['environment'] = { background: o.background, lighting: { preset: 'studio-3-point', intensity: 1, azimuthDeg: 35 } };
  const asked = isExplodedVariant(o.variant) ? o.variant : EXPLODED_DEFAULT_VARIANT;
  const plan = explodedPlan(o.model, asked);
  const turn = K.completeTurnDeg; const more = K.exploded.turnDeg;
  const cam = (turnDeg: number, yawOffsetDeg: number) => ({ preset: 'orbit' as const, options: { ...DEFAULT_CAMERA_OPTIONS, fov: K.fov, fill: DIRECTION_CONFIG.fill.target, elevationDeg: K.elevationDeg, turnDeg, ...(yawOffsetDeg ? { yawOffsetDeg } : {}) }, keyframes: [] });
  const base = { kind: 'model' as const, assetRefs: [o.modelId], environment, mediaMotion: null, transition: { type: 'cut' as const, durationFrames: 0 } };
  return [
    createScene({ ...base, id: 'scene-1', name: EXPLODED_SCENE_NAMES[0], order: 0, startFrame: 0, durationFrames: f1, cameraTrack: cam(turn, 0) }),
    createScene({ ...base, id: 'scene-2', name: EXPLODED_SCENE_NAMES[1], order: 1, startFrame: f1, durationFrames: f2, cameraTrack: cam(more, turn), animationTracks: explodeTracks(plan, f2, 'scene-2-explode') }),
    createScene({ ...base, id: 'scene-3', name: EXPLODED_SCENE_NAMES[2], order: 2, startFrame: f1 + f2, durationFrames: f3, cameraTrack: cam(-(turn + more), turn + more) }),
  ];
}

// ── 카메라 컴파일러: 검사 구간에서 부품 사이로 다가간다 ──
const toDeg = (r: number) => (r * 180) / Math.PI;
const azElOf = (p: CameraPose): { az: number; el: number } => { const d = normalize(sub(p.position, p.target)); return { az: toDeg(Math.atan2(d[0], d[2])), el: toDeg(Math.asin(Math.max(-1, Math.min(1, d[1])))) }; };
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => ease('ease-in-out', clamp01(x));
/** 점 p와 선분 a→b 사이 거리 */
function segDist(p: Vec3, a: Vec3, b: Vec3): number {
  const ab = sub(b, a); const l2 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2];
  const t = l2 < 1e-12 ? 0 : clamp01(((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1] + (p[2] - a[2]) * ab[2]) / l2);
  return length(sub(p, add(a, scale(ab, t))));
}
const boundsOf = (pts: readonly Vec3[], pad: number): Bounds => ({
  min: [0, 1, 2].map((k) => Math.min(...pts.map((p) => p[k]!)) - pad) as Vec3, max: [0, 1, 2].map((k) => Math.max(...pts.map((p) => p[k]!)) + pad) as Vec3,
});

/** 분해 장면의 바깥 카메라 옵션 (Complete · Finish와 이어지는 방위): 이 장면은 Complete가 끝난 방위에서 turnDeg만큼 더 돈다 */
export const EXPLODED_TURN = { complete: C.camera.completeTurnDeg, exploded: C.camera.exploded.turnDeg } as const;

/** 가장 가까운 자세에서 바라볼 무리 — 빈 구 너머(길 방향 원뿔 안)에 있는 부품 가운데 전체의 일정 비율 이상이 잡히는 가장 좁은 원뿔. 빈 구 한가운데나 몇 안 되는 작은 부품을 보면 화면이 텅 빈다 */
function lookCluster(c: { target: Vec3; az: number; el: number; deep: number }, pts: readonly Vec3[]): Vec3[] | null {
  const I = C.camera.inspect; const from = add(c.target, scale(viewDir(c.az, c.el), c.deep)); const axis = normalize(sub(c.target, from));
  const need = Math.max(I.minCone, Math.ceil(I.coneShare * pts.length));
  for (const deg of I.cone) {
    const cos = Math.cos((deg * Math.PI) / 180); const hit: Vec3[] = [];
    for (const p of pts) { const v = sub(p, from); const l = length(v); if (l > c.deep * 0.9 && dot(v, axis) / l >= cos) hit.push(p); }
    if (hit.length >= need) return hit;
  }
  return null;
}

type Corridor = { target: Vec3; az: number; el: number; entrance: number; deep: number; room: number };
/**
 * 가장 큰 빈 구(부품 원점에서 가장 먼 점)와 그곳으로 가는 길 (분해가 다 된 한 순간의 부품 위치로): 길 = 빈 구에서 바깥으로 나가는 방향 가운데
 * 부품에서 가장 먼 것 (선분 전체에서). 못 찾으면 null — 파고들지 않는다
 */
function corridorOf(pts: readonly Vec3[], cloud: Bounds, fromAz: number, clearance: number): Corridor | null {
  const I = C.camera.inspect;
  const sample = pts.length > I.sample ? pts.filter((_, n) => n % Math.ceil(pts.length / I.sample) === 0) : pts;
  const { center, radius } = boundsSphere(cloud);
  let best: { q: Vec3; clear: number; far: number } | null = null;
  for (let a = 0; a < I.grid; a++) for (let b = 0; b < I.grid; b++) for (let c = 0; c < I.grid; c++) {
    const q: Vec3 = [0, 1, 2].map((k) => cloud.min[k]! + ((([a, b, c][k]! + 0.5) / I.grid) * (cloud.max[k]! - cloud.min[k]!))) as Vec3;
    let clear = Infinity; for (const p of sample) { const d = length(sub(p, q)); if (d < clear) clear = d; if (clear < (best?.clear ?? 0)) break; }
    const far = length(sub(q, center));
    if (!best || clear > best.clear + 1e-9 || (Math.abs(clear - best.clear) <= 1e-9 && far < best.far)) best = { q, clear, far };
  }
  if (!best || best.clear < clearance * I.minRoomFactor) return null;
  const entrance = best.far + radius * 1.25;
  let pick: { az: number; el: number; score: number } | null = null;
  for (let da = -I.azRangeDeg; da <= I.azRangeDeg; da += I.azStepDeg) for (const el of I.elevations) {
    const az = fromAz + da; const dir = viewDir(az, el); const end = add(best.q, scale(dir, entrance));
    let score = Infinity; for (const p of sample) { const d = segDist(p, best.q, end); if (d < score) score = d; if (pick && score < pick.score) break; }
    if (!pick || score > pick.score + 1e-9 || (Math.abs(score - pick.score) <= 1e-9 && Math.abs(da) < Math.abs(pick.az - fromAz))) pick = { az, el, score };
  }
  if (!pick || pick.score < clearance) return null;
  return { target: best.q, az: pick.az, el: pick.el, entrance, deep: Math.min(entrance, best.clear * I.depthRadii), room: best.clear };
}

/**
 * 카메라를 굳힌다 (Complete · Exploded · Finish 장면의 cameraTrack.keyframes). 스냅샷이 글자까지 다 놓인 뒤에 부른다 — Complete의 끝 자세와 Finish의 처음 자세는
 * 그 장면의 프리셋을 평가한 것(글자를 피한 자리까지)이라 컷에서 자세가 튀지 않는다. 분해 장면 가운데는 프레임마다 지금 부품 위치 전체를 안전영역에 맞춘 넓은 컷(바깥으로 나간 부품이 화면 밖으로 나가지 않는다)이고,
 * 검사 구간(머무는 구간)에는 부품 사이의 가장 빈 곳으로 가는 길을 찾아 그 길로 다가갔다 같은 길로 물러난다 (부품 원점과 카메라 사이 틈을 프레임마다 재고, 모자라면 파고들지 않고 넓은 컷에서 천천히 다가가기만 한다).
 * 비율 · 모델 버전이 바뀌면 템플릿을 다시 적용해야 맞는다 (굳은 카메라는 비율을 따라가지 않는다).
 */
export function withExplodedCamera(s: ProjectSnapshot, model: ModelInfo, modelAssetId: string): ProjectSnapshot {
  const [c, e, f] = sortedScenes(s.scenes);
  if (!c || !e || !f || e.kind !== 'model') return s;
  const ctx = { models: { [modelAssetId]: model } };
  const bounds = model.bounds; const diag = length(sub(bounds.max, bounds.min));
  const K = C.camera; const I = K.inspect; const fov = K.fov;
  const clearance = Math.max(I.clearance.minMm, Math.min(I.clearance.maxMm, I.clearance.fraction * diag));
  const T = explodedTiming(e.durationFrames); const S = e.durationFrames; const last = S - 1;
  const keysC = sceneCameraKeys(s, c, bounds); const keysF = sceneCameraKeys(s, f, bounds);
  const poseC = cameraAt(keysC, c.durationFrames - 1)!; const poseF = cameraAt(keysF, 0)!;
  const start = azElOf(poseC); const end = azElOf(poseF);
  // 프레임마다의 부품 위치
  const points = (frame: number): Vec3[] => {
    const st = evaluateScene(s, e, frame, ctx).model!.instances;
    const out: Vec3[] = [];
    for (const i of model.instances) { const p = posOf(i); if (p) out.push(add(p, st[i.id]?.offset ?? [0, 0, 0])); }
    return out;
  };
  const pad = 0.05 * diag; const region = safeZoneRect(s.aspect);
  const hold = Math.round((T.outEnd + T.holdEnd) / 2);
  const cloud = boundsOf(points(hold), pad);
  const unwrap = (a: number) => start.az + ((((a - start.az) % 360) + 540) % 360) - 180;
  const azAt = (frame: number) => start.az + (end.az - start.az) * (frame / Math.max(1, last));
  const elAt = (frame: number) => start.el + (end.el - start.el) * (frame / Math.max(1, last));
  const wide = (frame: number, pts: readonly Vec3[]): CameraPose => fitToBox(boundsOf(pts, pad), viewDir(azAt(frame), elAt(frame)), fov, s.aspect, { fill: K.wideFill, region }).pose;
  const corridor = T.bStart === null ? null : corridorOf(points(hold), cloud, azAt(hold), clearance);
  const H = Math.max(1, T.holdEnd - T.outEnd); const R = Math.max(1, T.backEnd - T.holdEnd);
  const at = I.at;
  // 검사 가중치: wa = 길 입구 방향으로 돌며 안쪽을 보기 시작 (넓은 거리 그대로), wb = 길을 따라 다가가기 — 둘 다 0 → 1 → 0
  const wa = (frame: number) => smooth((frame - T.outEnd) / (at.entrance * H)) * (1 - smooth((frame - (T.holdEnd + at.exitStart * R)) / (at.exitEnd * R)));
  const wb = (frame: number) => smooth((frame - (T.outEnd + at.entrance * H)) / ((at.deepest - at.entrance) * H)) * (1 - smooth((frame - (T.outEnd + at.leave * H)) / ((1 - at.leave) * H + at.leaveTail * R)));
  const entrancePose = (): CameraPose | null => corridor ? { position: add(corridor.target, scale(viewDir(corridor.az, corridor.el), corridor.entrance)), target: corridor.target, fov } : null;
  const deepPose = (): CameraPose | null => {
    if (!corridor) return null;
    const dir = viewDir(corridor.az, corridor.el); const near = add(corridor.target, scale(dir, corridor.deep));
    const cluster = lookCluster(corridor, points(hold));
    // 무리가 있으면 그 무리를 안전영역에 맞춘 거리로 (길 위에서 — 입구보다 더 멀어지지 않는다), 없으면 빈 구 한가운데를 본다
    if (cluster) { const fit = fitToBox(boundsOf(cluster, 0.02 * diag), dir, fov, s.aspect, { fill: I.clusterFill, region }).pose; if (length(sub(fit.position, corridor.target)) <= corridor.entrance) return fit; return { position: near, target: fit.target, fov }; }
    return { position: near, target: corridor.target, fov };
  };
  const ent = entrancePose(); const deep = deepPose();
  // 다가가는 동안에도 부품의 무게중심(전체 부품의 평균 자리 — 가장 큰 덩어리)은 안전영역 안에 둔다: 작은 부품 무리를 따라가다 큰 덩어리가 화면 끝으로 밀려나지 않게, 넘으면 넓은 컷 쪽으로 되돌린다
  const keepMass = (w: CameraPose, d: CameraPose, pts: readonly Vec3[]): CameraPose => {
    if (!pts.length) return d;
    const c = scale(pts.reduce((a, p) => add(a, p), [0, 0, 0] as Vec3), 1 / pts.length); const m = I.massMargin;
    for (let t = 1; t > 1e-9; t -= 0.1) {
      const pose = t >= 1 ? d : interpolatePose(w, d, t); const b = projectBox(pose, { min: c, max: c }, s.aspect);
      if (b && b.x >= region.x + m * region.w && b.x <= region.x + (1 - m) * region.w && b.y >= region.y + m * region.h && b.y <= region.y + (1 - m) * region.h) return pose;
    }
    return w;
  };
  const compose = (dive: boolean): { keys: Keyframe[]; poses: { frame: number; pose: CameraPose }[] } => {
    const frames: number[] = []; for (let x = 0; x < last; x += K.keyEvery) frames.push(x); frames.push(last);
    const poses = frames.map((x) => {
      const pts = points(x); const w = wide(x, pts);
      let base = w;
      if (ent && deep && dive) base = keepMass(w, interpolatePose(interpolatePose(w, ent, wa(x)), deep, wb(x)), pts);
      else if (!dive) { // 파고들지 않을 때: 넓은 컷에서 천천히 다가갔다 물러난다
        const k = 1 - (1 - I.gentlePush) * Math.min(1, smooth((x - T.outEnd) / (0.5 * H)) * (1 - smooth((x - T.holdEnd) / R)));
        base = { position: add(w.target, scale(sub(w.position, w.target), k)), target: w.target, fov };
      }
      // 처음 · 끝은 이웃 장면과 이어진다 (Complete의 끝 자세에서 시작해 넓은 컷으로, Finish의 처음 자세로 끝난다)
      const a = interpolatePose(poseC, base, smooth(x / Math.max(1, T.outEnd)));
      const b = interpolatePose(a, poseF, smooth((x - T.holdEnd) / Math.max(1, last - T.holdEnd)));
      return { frame: x, pose: x === 0 ? poseC : x === last ? poseF : b };
    });
    return { keys: poses.map((p, n) => ({ targetId: 'camera', property: 'pose' as const, frame: p.frame, value: p.pose, easing: 'linear' as const })), poses };
  };
  // 부품 원점과 카메라 사이의 틈이 모자라는 프레임이 있으면 파고들지 않는다
  const clear = (poses: { frame: number; pose: CameraPose }[]) => poses.every(({ frame, pose }) => {
    const pts = points(frame);
    return pts.every((p) => length(sub(p, pose.position)) >= clearance);
  });
  let built = compose(!!corridor);
  if (corridor && !clear(built.poses)) { built = compose(false); }
  const cam = (sc: Scene, keyframes: Keyframe[]): Scene => ({ ...sc, cameraTrack: { ...sc.cameraTrack, keyframes } });
  return { ...s, scenes: s.scenes.map((sc) => (sc.id === c.id ? cam(sc, keysC) : sc.id === e.id ? cam(sc, built.keys) : sc.id === f.id ? cam(sc, keysF) : sc)) };
}

/** 이 스냅샷이 검사 구간에서 부품 사이로 파고드는지 (테스트 · 점검): 굳은 카메라가 모델 상자 안으로 들어간 프레임이 있는가 */
export const diveDepth = (s: ProjectSnapshot, model: ModelInfo): number => {
  const e = sortedScenes(s.scenes)[1]; if (!e) return 0;
  const keys = e.cameraTrack.keyframes; if (!keys.length) return 0;
  const { center, radius } = boundsSphere(model.bounds);
  let min = Infinity;
  for (let x = 0; x < e.durationFrames; x++) { const p = cameraAt(keys, x); if (p) min = Math.min(min, length(sub(p.position, center))); }
  return Number.isFinite(min) ? Math.max(0, 1 - min / (radius * 2)) : 0;
};
