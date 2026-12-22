// Satisfying Build (템플릿 개편 S10 · 계약서 3장 ②): 완성 모델이 순식간에 분해됐다가 부품이 점점 빠르게 붙고, 마지막 브릭이 딸깍 붙는 12초. 순수 — 서버(처음 모습) · 웹(카드 · 템플릿 바꾸기) · 테스트가 같이 쓴다.
//
// 장면 셋: Burst(완성 모델이 터졌다 사라진다 = Hook) · Build(조립) · Complete(완성 모델, 시작 구도로 복귀 — 엔딩 카드 자리). 구간(Build 안): Start(첫 브릭이 천천히) → Accelerate(점점 빠르게) → Slow Down(마지막 주요 부품이 하나씩) → Final Click(마지막 브릭, 장면의 마지막 프레임).
// Hook이 따로 장면인 까닭: 조립 트랙은 시작 전의 부품을 가려서(evaluate) 같은 장면에서는 완성 모델이 보일 수 없다.
// 새 스키마 필드 없음: 기존 explode · assemble · keyframes(visible) 트랙에 S7의 선택 필드(curve · path · speedVar · maxMovingParts)만 쓴다. 속도 리듬은 트랙 여러 개의 시작 · 길이로 만든다 (아래 buildTracks).
// 부품 순서는 연출용이다 — 실제 조립 단계(build-step)를 쓰지 않는다 (그건 Build Story의 몫). 그래서 evaluate의 orderSource는 늘 bottom-up · seeded이고 점검이 "연출용 순서"라고 알린다.
import { APPROACH_CONFIG } from '../media-approach-config';
import { BUILD_CONFIG as C, BUILD_DEFAULT_FEEL, BUILD_DEFAULT_VARIANT, BUILD_SLUG, BUILD_VARIANTS, type BuildVariant } from '../media-build-config';
import { DIRECTION_CONFIG, ENDING_CONFIG } from '../media-direction-config';
import { FEEL_SLUGS, type FeelSlug } from '../media-template-v3-config';
import { assemblySlots, planFor, seededUnit, type ModelInfo, type ModelInstanceInfo } from './evaluate';
import { modelProfile } from './model-facts';
import { motionFeel } from './motion-engine';
import { createAnimationTrack, createScene } from './ops';
import { DEFAULT_CAMERA_OPTIONS, minSceneFrames, secondsToFrames, type AnimationTrack, type MediaBackground, type Scene, type Vec3 } from './schema';

export { BUILD_VARIANTS, BUILD_DEFAULT_VARIANT, BUILD_SLUG, type BuildVariant };
export const isBuildVariant = (v: unknown): v is BuildVariant => typeof v === 'string' && (BUILD_VARIANTS as readonly string[]).includes(v);
/** 모르는 값 · 다른 템플릿의 Variant 이름은 기본(Rain)으로 */
export const buildVariantFrom = (v: unknown): BuildVariant => (isBuildVariant(v) ? v : BUILD_DEFAULT_VARIANT);
export const isFeelSlug = (v: unknown): v is FeelSlug => typeof v === 'string' && (FEEL_SLUGS as readonly string[]).includes(v);
/** 이 템플릿의 부품 순서는 연출용이다 (실제 조립 단계가 아니다) — 내보내기 점검이 한 줄로 알린다 */
export const isStagedBuild = (slug: string | null | undefined): boolean => slug === BUILD_SLUG;
/** 장면 이름 (영어 = 번역 키) */
export const BUILD_SCENE_NAMES = ['Burst', 'Build', 'Complete'] as const;

const posOf = (i: ModelInstanceInfo): Vec3 | null => (i.transform && i.transform.length >= 15 ? [i.transform[12]!, i.transform[13]!, i.transform[14]!] : null);

// ── 부품 순서 (연출용) ──
export type BuildOrder = { ids: string[]; /** 부품마다 자연스러운 묶음 번호(층 · 띠)가 있으면 — 순서대로 이어진 같은 번호가 한 묶음. 없으면 같은 수로 나눈다 */ group: number[] | null };
/**
 * Variant가 정하는 부품 순서 (정해진 seed면 늘 같다):
 *  - rain: 아래 → 위 (높이에 작은 흔들림) — 위에서 떨어지는 부품이 이미 놓인 아래 부품에 닿는다
 *  - layer: 높이를 같은 폭의 층 여러 개로 — 층 하나가 한꺼번에 내려앉는다
 *  - magnetic: 모델 가운데에서 가까운 것부터 (안쪽 → 바깥) — 바깥에서 끌려오는 부품이 안쪽 부품을 뚫지 않는다
 *  - wave: 긴 쪽 가로 방향의 띠 여러 개 — 왼쪽 → 오른쪽으로 파도처럼 (부품은 오른쪽에서 날아와 놓인다)
 */
export function buildOrder(model: ModelInfo, variant: BuildVariant, seed: number): BuildOrder {
  const list = model.instances; const b = model.bounds;
  const mid: Vec3 = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];
  const span = [0, 1, 2].map((k) => Math.max(1e-6, b.max[k]! - b.min[k]!)) as Vec3;
  const wideAxis = span[0] >= span[2] ? 0 : 2;
  const keyOf = (i: ModelInstanceInfo): number => {
    const p = posOf(i) ?? mid;
    switch (variant) {
      case 'rain': case 'layer': return (p[1] - b.min[1]) / span[1];
      case 'magnetic': return Math.hypot((p[0] - mid[0]) / span[0], (p[1] - mid[1]) / span[1], (p[2] - mid[2]) / span[2]);
      case 'wave': return (p[wideAxis] - b.min[wideAxis]) / span[wideAxis];
    }
  };
  const jit = C.jitter[variant];
  const rows = list.map((i) => ({ id: i.id, key: keyOf(i) }));
  const sorted = rows.map((r) => ({ ...r, s: r.key + (jit ? (seededUnit(seed + 11, r.id) - 0.5) * jit : 0) })).sort((x, y) => x.s - y.s || (x.id < y.id ? -1 : 1));
  if (variant === 'layer' || variant === 'wave') {
    // 띠 안은 seed 순서 (같은 띠 안은 거의 한꺼번에 놓인다)
    const K = C.bands[variant];
    const band = (k: number) => Math.min(K - 1, Math.floor(Math.max(0, Math.min(1, k)) * K));
    const groups = new Map<number, string[]>();
    for (const r of sorted) { const g = band(r.key); const l = groups.get(g); if (l) l.push(r.id); else groups.set(g, [r.id]); }
    const ids: string[] = []; const group: number[] = []; let n = 0;
    for (const g of [...groups.keys()].sort((x, y) => x - y)) { for (const id of groups.get(g)!) { ids.push(id); group.push(n); } n++; }
    return { ids, group };
  }
  return { ids: sorted.map((r) => r.id), group: null };
}

// ── 구간 시각 (Build 장면 안 프레임) ──
export type BuildTiming = {
  /** Build 장면 길이 (프레임) · Accelerate 시작 · Slow Down 시작 · 마지막 브릭이 날기 시작하는 프레임 · 마지막 도착(장면의 마지막 프레임) */
  frames: number; accelerate: number; slow: number; finalFlight: number; final: number;
};
export function buildTiming(frames: number): BuildTiming {
  const P = C.phase; const T = (sec: number) => Math.round((sec * frames) / P.final);
  const final = frames - 1; const Ff = Math.max(1, T(C.final.flightS));
  return { frames, accelerate: Math.max(3, T(P.accelerate)), slow: Math.max(6, T(P.slow)), finalFlight: Math.max(0, final - Ff), final };
}

// ── 부품 크기 (연출용 — Slow Down의 큰 부품 · 날아오는 시간) ──
/** 부품(id) → 크기 (무게 g, 부피에 비례). 부품 무게를 아는 인스턴스가 절반 미만이면 null (예전 그대로) */
export function partSizes(model: ModelInfo | null | undefined): ((id: string) => number) | null {
  if (!model) return null;
  const w = new Map<string, number>();
  for (const i of model.instances) { const g = typeof i.part === 'number' ? model.parts?.[i.part]?.weight_g : null; if (typeof g === 'number' && g > 0) w.set(i.id, g); }
  if (w.size * 2 < model.instances.length) return null;
  const mid = [...w.values()].sort((a, b) => a - b)[Math.floor(w.size / 2)] ?? 1;
  return (id) => w.get(id) ?? mid;
}
/** 순서의 끝 window 안에서 가장 큰 k개를 (원래 순서 그대로) 맨 뒤로 보낸다. 나머지 순서는 그대로 */
export function bigLast(seq: readonly string[], k: number, window: number, size: (id: string) => number): string[] {
  if (k <= 0 || seq.length <= k) return [...seq];
  const from = Math.max(0, seq.length - Math.max(k, window)); const win = seq.slice(from);
  const pick = new Set([...win].sort((a, b) => size(b) - size(a) || (a < b ? -1 : 1)).slice(0, k));
  return [...seq.slice(0, from), ...win.filter((id) => !pick.has(id)), ...win.filter((id) => pick.has(id))];
}

/** 누적 비율 F(τ) = (1 − base) τ^power + base τ 의 역함수 (이분법) */
function invAccel(y: number): number {
  const { power, base } = C.accelerate; const F = (x: number) => (1 - base) * x ** power + base * x;
  let lo = 0; let hi = 1;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (F(m) < y) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

/** 조립 트랙들이 동시에 날리는 부품 수의 최댓값 (assemblySlots의 비행 구간 — 프레임 단위, 반올림 오차를 막으려고 위쪽으로 센다) */
export function peakFlying(model: ModelInfo, tracks: readonly AnimationTrack[]): number {
  const ev: [number, number][] = [];
  for (const a of tracks) {
    if (a.kind !== 'assemble') continue;
    const span = Math.max(1, a.durationFrames - 1);
    for (const sl of assemblySlots(planFor(model, a), a)) { ev.push([a.startFrame + Math.floor(sl.start * span), sl.ids.length], [a.startFrame + Math.ceil((sl.start + sl.fall) * span) + 1, -sl.ids.length]); }
  }
  ev.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  let cur = 0; let peak = 0; for (const [, d] of ev) { cur += d; if (cur > peak) peak = cur; }
  return peak;
}

export type BuildPlan = {
  variant: BuildVariant; feel: FeelSlug; timing: BuildTiming;
  /** 부품 수가 너무 많거나 모델 정보가 없어 구간 리듬 없이 모델 전체를 한 조립 트랙으로 만들었다 */
  simple: boolean;
  /** 동시에 나는 부품 수 상한 (묶음 트랙마다 나눈 값의 합) */
  cap: number;
  tracks: AnimationTrack[];
};

/**
 * Build 장면의 트랙들: Start(브릭 하나씩), Accelerate(묶음마다 assemble 한 개 — 도착 속도 곡선을 따라 창이 점점 짧아진다),
 * Slow Down(부품 하나씩, 도착 간격이 점점 길어진다), Final Click(마지막 브릭, 직전에 아무것도 날지 않는 정적).
 * 도착 시각은 트랙의 끝 프레임 규칙(evaluate: 트랙 마지막 프레임은 모두 도착)과 슬롯 표(assemblySlots)가 정한다 — 효과음(arrivalFrames)이 같은 표를 읽는다
 */
export function buildTracks(model: ModelInfo | null | undefined, variantIn: unknown, feelIn: unknown, frames: number, seed = 42, idPrefix = 'scene-1'): BuildPlan {
  const variant = buildVariantFrom(variantIn); const feel: FeelSlug = isFeelSlug(feelIn) ? feelIn : BUILD_DEFAULT_FEEL;
  const tm = buildTiming(frames); const V = C.variant[variant]; const mf = motionFeel(feel);
  const sizeClass = model ? modelProfile(model)?.sizeClass ?? 'medium' : 'medium';
  const cap = Math.max(1, Math.floor((mf.maxMovingParts ?? 260) * C.capScale[sizeClass]));
  const T = (sec: number) => Math.round((sec * frames) / C.phase.final);
  const tracks: AnimationTrack[] = [];
  const mk = (id: string, p: Partial<AnimationTrack> & Pick<AnimationTrack, 'kind' | 'durationFrames'>) => createAnimationTrack({ id: `${idPrefix}-${id}`, seed, ...p });
  const order = model && model.instances.length && model.instances.length <= C.maxTargetIds ? buildOrder(model, variant, seed) : null;
  const common = { kind: 'assemble' as const, unit: 'part' as const, direction: V.direction, distanceStuds: 400, distanceFit: V.distanceFit, reach: APPROACH_CONFIG.reach.showcase, order: variant === 'magnetic' ? ('seeded' as const) : ('bottom-up' as const), easing: 'ease-out' as const, spinDeg: 0 };
  const path = mf.path ?? (V.bulge ? { kind: 'arc' as const, bulge: V.bulge } : undefined);
  if (!order) {
    // 단순: 모델 전체를 장면 처음부터 끝까지 한 번에 (부품이 아주 많거나 모델 정보가 없을 때)
    tracks.push(mk('build-1', { ...common, name: 'Build up', startFrame: 0, durationFrames: tm.final + 1, curve: mf.curve ?? 'quint-out', ...(path ? { path } : {}), speedVar: mf.speedVar ?? 0.5, maxMovingParts: cap }));
    return { variant, feel, timing: tm, simple: true, cap, tracks };
  }
  const N = order.ids.length;
  const R = N - 1; const k3 = Math.min(C.slow.parts, Math.floor(R / 3)); const k1 = Math.min(C.start.parts, Math.floor((R - k3) / 3));
  // 부품 크기를 알면: Slow Down · Final Click에 순서 끝쪽의 큰 부품을 (작은 부품만 남아 화면이 멈춰 보이지 않게)
  const size = partSizes(model);
  const seq = size ? bigLast(order.ids, k3 + 1, Math.round(N * C.size.tailShare), size) : order.ids;
  const slowSizes = size ? seq.slice(N - 1 - k3, N - 1).map(size) : [];
  const flightOf = (j: number) => { // 큰 부품일수록 천천히 (느린 구간의 부품끼리 견준 크기 비)
    if (!size || !slowSizes.length) return T(C.slow.flightS);
    const hi = Math.cbrt(Math.max(...slowSizes)); const lo = Math.cbrt(Math.min(...slowSizes)); const x = hi > lo ? (Math.cbrt(slowSizes[j]!) - lo) / (hi - lo) : 0.5;
    return Math.max(1, Math.round(T(C.slow.flightS) * (C.size.flightScale.min + (C.size.flightScale.max - C.size.flightScale.min) * x)));
  };
  const bulk = R - k1 - k3;
  const single = (id: string, part: string, arrive: number, flight: number, curve: AnimationTrack['curve']) => {
    const start = Math.max(0, arrive - flight); const a = Math.max(arrive, start + 1);
    tracks.push(mk(id, { ...common, name: 'Build up', targetIds: [part], startFrame: start, durationFrames: a - start + 1, ...(curve ? { curve } : {}), ...(path ? { path } : {}) }));
  };
  // Start: 첫 브릭이 천천히
  for (let j = 0; j < k1; j++) single(`start-${j + 1}`, seq[j]!, Math.max(3, T(C.start.arriveS[Math.min(j, C.start.arriveS.length - 1)]!)), T(C.start.flightS), C.start.curve);
  // Accelerate: 같은 수씩 (또는 자연스러운 묶음) → 도착 속도 곡선에 맞춘 창
  if (bulk > 0) {
    const part = seq.slice(k1, k1 + bulk); const groupOf = order.group ? new Map(order.ids.map((id, i) => [id, order.group![i]!])) : null; const gr = groupOf ? part.map((id) => groupOf.get(id)!) : null; // 순서를 바꿨어도 묶음 번호는 부품을 따라간다
    const runs: string[][] = [];
    if (gr) { let last = -1; part.forEach((id, i) => { if (gr[i] !== last) { runs.push([]); last = gr[i]!; } runs[runs.length - 1]!.push(id); }); }
    else { const nb = Math.max(1, Math.min(C.accelerate.batches, bulk)); for (let g = 0; g < nb; g++) runs.push(part.slice(Math.floor((g * bulk) / nb), Math.floor(((g + 1) * bulk) / nb))); }
    const aS = tm.accelerate; const aE = Math.max(aS + 4, tm.slow); const fall = DIRECTION_CONFIG.assembly.fall.part;
    const dMin = Math.ceil(T(C.accelerate.flightMinS) / fall);
    let done = 0; const made: { id: string; ids: string[]; start: number; dur: number }[] = [];
    runs.forEach((ids, g) => {
      const a = aS + invAccel(done / bulk) * (aE - aS); done += ids.length; const b = aS + invAccel(done / bulk) * (aE - aS);
      const dur = Math.max(Math.ceil((b - a) / (1 - fall)), dMin);
      let start = Math.round((a + b) / 2 - (fall + 1) / 2 * dur);
      start = Math.min(start, aE - dur); start = Math.max(start, 0);
      made.push({ id: `build-${g + 1}`, ids, start, dur: Math.min(dur, tm.final - start + 1) });
    });
    // 동시에 나는 부품 수의 합이 상한(하나씩 붙는 부품 몫을 뺀)을 넘지 않게: 트랙마다 같은 상한으로 만들어 겹친 합을 재고, 넘으면 비율로 줄여 다시 (몇 번이면 수렴)
    const room = Math.max(1, cap - (k1 + k3 + 1)); let per = room;
    const tracksAt = (limit: number) => made.map((m) => mk(m.id, { ...common, name: 'Build up', targetIds: m.ids, startFrame: m.start, durationFrames: m.dur, curve: mf.curve ?? 'quint-out', ...(path ? { path } : {}), speedVar: mf.speedVar ?? 0.5, maxMovingParts: limit }));
    let bulkTracks = tracksAt(per);
    for (let i = 0; i < 6 && model; i++) { const pk = peakFlying(model, bulkTracks); if (pk <= room) break; per = Math.max(1, Math.floor((per * room) / pk) - 1); bulkTracks = tracksAt(per); }
    tracks.push(...bulkTracks);
  }
  // Slow Down: 하나씩, 도착 간격이 점점 길어지고 마지막은 마지막 브릭 직전의 정적 앞에서 끝난다
  const Tq = Math.max(1, T(C.final.quietS)); const prev = tm.finalFlight - Tq;
  if (k3 > 0) {
    const g = C.slow.growth; const sum = Array.from({ length: k3 }, (_, i) => g ** i).reduce((s, x) => s + x, 0);
    const g0 = Math.max(1, (prev - tm.slow) / sum); let at = tm.slow;
    for (let j = 0; j < k3; j++) { at += g0 * g ** j; single(`slow-${j + 1}`, seq[k1 + bulk + j]!, Math.round(Math.min(prev, at)), flightOf(j), C.slow.curve); }
  }
  // Final Click: 마지막 브릭은 장면의 마지막 프레임에 놓인다 (S8 final-click이 같은 도착 시각을 읽는다)
  single('final', seq[N - 1]!, tm.final, tm.final - tm.finalFlight, C.final.curve);
  return { variant, feel, timing: tm, simple: false, cap, tracks };
}

// ── 장면 ──
/** 장면 길이 (프레임) [Burst, Build, Complete]: Burst는 장면 최소 길이(1초) · Complete는 엔딩 카드 목표 길이 이상 · 나머지가 Build. 아주 짧은 영상은 Burst · Complete를 줄여 Build가 장면 최소 길이를 지킨다 */
export function buildFrames(totalFrames: number, fps: number): [number, number, number] {
  const min = minSceneFrames(fps); const S = C.seconds;
  let a = Math.max(min, secondsToFrames(S.burst, fps)); // Burst는 총 길이와 상관없이 짧게 (남는 시간은 Build가 가져간다)
  let z = Math.max(min, Math.round((totalFrames * S.complete) / S.total), secondsToFrames(ENDING_CONFIG.targetSeconds, fps));
  while (totalFrames - a - z < min && (a > min || z > min)) { if (z >= a && z > min) z--; else if (a > min) a--; else z--; }
  return [a, totalFrames - a - z, z];
}

export type BuildBuild = { fps: number; totalFrames: number; background: MediaBackground; modelId: string; model: ModelInfo | null; variant?: unknown; feel?: unknown; seed?: number };
/** 카메라 고도: 키 큰 모델은 낮게, 넓적한 모델은 높게 (모델 분석의 가로 : 세로) */
export function buildElevationDeg(model: ModelInfo | null | undefined): number {
  const p = model ? modelProfile(model) : null; const E = C.camera.elevationDeg;
  if (!p) return E.normal;
  return p.aspect.widthToHeight < C.camera.tallBelow ? E.tall : p.aspect.widthToHeight > C.camera.wideAbove ? E.wide : E.normal;
}
/** Burst 장면의 트랙: 모두 바깥으로 터진다 (처음 프레임은 완성 모델 · expo-out — 빠르게 나가 멈춘다) → hideAtS 뒤로는 돌아오는 부품을 가린다 (장면 끝까지 — 끝 프레임의 키프레임은 장면 끝이라 계속 적용) */
export function burstTracks(frames: number, fps: number, seed: number, idPrefix = 'scene-1'): AnimationTrack[] {
  const from = Math.min(frames - 1, Math.max(1, Math.round(C.hook.hideAtS * fps)));
  return [
    createAnimationTrack({ id: `${idPrefix}-hook`, kind: 'explode', name: 'Burst', startFrame: 0, durationFrames: frames, order: 'seeded', unit: 'part', direction: 'outward', distanceStuds: 400, distanceFit: C.hook.distanceFit, curve: C.hook.curve, easing: 'ease-out', seed, spinDeg: C.hook.spinDeg }),
    createAnimationTrack({ id: `${idPrefix}-hide`, kind: 'keyframes', name: 'Hide', startFrame: from, durationFrames: frames - from, targetIds: ['*'], seed, keyframes: [{ targetId: '*', property: 'visible', frame: 0, value: false, easing: 'linear' }] }),
  ];
}
/**
 * 장면 셋 (Burst · Build · Complete). 카메라는 프리셋(orbit) — 완성 모델을 안전영역에 맞추고(터지는 거리만큼 물러난 상자 — 세 장면이 같은 크기), Burst · Build에서 조금 돌고 Complete가 같은 만큼 되돌아 처음 방위로 끝난다.
 * Build에는 마지막 프레임 한 개짜리 분해 트랙을 두어 카메라 맞춤 상자가 Burst와 같다 (한 프레임짜리는 부품을 움직이지 않는다).
 * Complete는 맞춤 트랙이 없다 — 엔딩 카드의 모델 크기 기준(ENDING_CONFIG.minFill)을 지키려고 모델이 더 크게 선다 (처음 구도와 방위 · 고도는 같고 크기만 커진다)
 */
export function buildScenes(o: BuildBuild): Scene[] {
  const [f0, f1, f2] = buildFrames(o.totalFrames, o.fps); const K = C.camera;
  const environment: Scene['environment'] = { background: o.background, lighting: { preset: 'studio-3-point', intensity: 1, azimuthDeg: 35 } };
  const el = buildElevationDeg(o.model); const seed = o.seed ?? 42;
  // 키 큰 모델(Voltron 같은)만 Complete에서 조금 작게 서서 윗부분이 위쪽 안전영역 가장자리에 붙지 않는다 — 가로로 넓은 모델은 기본 크기 그대로
  const completeFill = el === K.elevationDeg.tall ? K.completeFill : DIRECTION_CONFIG.fill.target;
  const cam = (turnDeg: number, yawOffsetDeg: number, fill: number = DIRECTION_CONFIG.fill.target) => ({ preset: 'orbit' as const, options: { ...DEFAULT_CAMERA_OPTIONS, fov: K.fov, fill, elevationDeg: el, turnDeg, ...(yawOffsetDeg ? { yawOffsetDeg } : {}) }, keyframes: [] });
  const base = { kind: 'model' as const, assetRefs: [o.modelId], environment, mediaMotion: null, transition: { type: 'cut' as const, durationFrames: 0 } };
  const plan = buildTracks(o.model, o.variant, o.feel, f1, seed, 'scene-2');
  const fit = (id: string, frames: number) => createAnimationTrack({ id, kind: 'explode', name: 'Camera fit', startFrame: frames - 1, durationFrames: 1, order: 'seeded', unit: 'part', direction: 'outward', distanceStuds: 400, distanceFit: C.hook.distanceFit, curve: C.hook.curve, easing: 'ease-out', seed, spinDeg: 0 });
  // 방위: Burst가 turn0, Build가 turn1 돌고, Complete가 둘을 되돌아 처음 방위에서 끝난다. 각 장면의 시작 방위 = 앞 장면의 끝 방위
  const t0 = K.turnDeg * (f0 / (f0 + f1)); const t1 = K.turnDeg - t0;
  return [
    createScene({ ...base, id: 'scene-1', name: BUILD_SCENE_NAMES[0], order: 0, startFrame: 0, durationFrames: f0, cameraTrack: cam(t0, 0), animationTracks: burstTracks(f0, o.fps, seed) }),
    createScene({ ...base, id: 'scene-2', name: BUILD_SCENE_NAMES[1], order: 1, startFrame: f0, durationFrames: f1, cameraTrack: cam(t1, t0), animationTracks: plan.tracks }),
    createScene({ ...base, id: 'scene-3', name: BUILD_SCENE_NAMES[2], order: 2, startFrame: f0 + f1, durationFrames: f2, cameraTrack: cam(-K.turnDeg, K.turnDeg, completeFill), animationTracks: [] }),
  ];
}
