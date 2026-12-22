// 정돈된 분해 배치 (Exploded 모듈의 기하): 모델 정보만으로 부품마다 "분해 자리 오프셋"을 정한다 — 순수 · 결정적 (난수 없음, 같은 모델 · 같은 설정 → 같은 값). evaluate가 AnimationTrack.start를 읽을 때 불러 쓴다
// (이 파일은 evaluate를 값으로 가져오지 않는다 — 순환 없음).
//
// 원리: 부품의 "중심"만 옮기고 크기는 그대로 둔다. 축마다 중심 사이 거리가 줄지 않게(단조 증가) 옮기면, 한 축으로 떨어져 있던 두 부품은 분해 상태에서도 떨어져 있다 — 겹침이 생기지 않는다(원래부터 겹친 쌍은 빼고).
//   · 위(y): 아래 면 높이(layerSnapMm로 반올림)가 같은 부품이 한 층이고, 층이 올라갈 때마다 간격을 더한다 — 간격 = 층 사이 높이 × liftPitch + 부품 높이 중앙값 × minGapFrac (작은 플레이트 층도 눈에 보이게). 맨 아래 층은 움직이지 않는다 (바닥 아래로 가지 않는다)
//   · 옆(x · z): 모델 가운데에서 바깥으로 spread 비율만큼 (가운데 − 부품 중심)에 비례 — 부품 사이 간격이 부품 크기에 비례해 벌어진다
// 가장 멀리 가는 부품이 모델 대각선의 maxDiagFrac(× 거리 배수)를 넘으면 모든 오프셋을 같은 비율로 줄인다 (단조성 유지).
import { ASEQ_CONFIG as C } from '../../media-assembly-sequence-config';
import { APPROACH_CONFIG } from '../../media-approach-config';
import { overlapsAtRest, restExcess, worldBoxesOf } from '../approach';
import type { ModelInfo } from '../evaluate';
import type { AssembleStart, Bounds, ExplodeMode, Vec3 } from '../schema';

export type ExplodeLayout = {
  /** model.instances와 같은 순서, 부품마다 [dx, dy, dz] (mm) — 모델 상자와 같은 공간(y 위). 못 옮기는 부품(위치를 모름)은 0 */
  off: Float64Array;
  /** 가장 멀리 나간 부품의 이동 거리 (mm) · 층 수 · 분해 상태에서 모든 부품을 감싸는 상자 */
  maxMm: number; layers: number; bounds: Bounds;
  /** 수직 구간이 적어도 이만큼은 된다 (mm — 부품 높이 중앙값 × clearFrac): 옆으로 오는 구간이 놓인 이웃 부품 위를 지나가게 */
  clearMm: number;
};
type StartSpec = Pick<AssembleStart, 'mode' | 'distance'>;

const cache = new WeakMap<ModelInfo, Map<string, ExplodeLayout>>();
/** 모델마다 기억하는 배치 수 (distance 슬라이더를 끌면 값마다 배치가 생긴다 — 오래된 것부터 버린다) */
const CACHE_MAX = 8;

/** 모델의 분해 배치. 같은 모델 객체 · 같은 설정은 한 번만 계산한다 */
export function explodeLayout(model: ModelInfo, start: StartSpec = {}): ExplodeLayout {
  const mode: ExplodeMode = start.mode && Object.prototype.hasOwnProperty.call(C.explode.modes, start.mode) ? start.mode : 'layered'; // 검증 안 된 값은 layered
  const dist = typeof start.distance === 'number' && Number.isFinite(start.distance) && start.distance > 0 ? start.distance : C.explode.distanceDefault;
  const key = `${mode}|${dist}`;
  let byKey = cache.get(model); if (!byKey) { byKey = new Map(); cache.set(model, byKey); }
  const hit = byKey.get(key); if (hit) { byKey.delete(key); byKey.set(key, hit); return hit; } // 최근에 쓴 것을 뒤로
  const out = compute(model, mode, dist); byKey.set(key, out);
  if (byKey.size > CACHE_MAX) byKey.delete(byKey.keys().next().value!);
  return out;
}

/** 분해 자리의 오프셋 (부품 하나) */
export function explodeOffsetAt(layout: ExplodeLayout, index: number): Vec3 { const o = index * 3; return [layout.off[o]!, layout.off[o + 1]!, layout.off[o + 2]!]; }

function compute(model: ModelInfo, mode: NonNullable<AssembleStart['mode']>, distance: number): ExplodeLayout {
  const K = C.explode; const M = K.modes[mode]; const n = model.instances.length;
  const off = new Float64Array(n * 3);
  const w = worldBoxesOf(model);
  const b = model.bounds; const mx = (b.min[0] + b.max[0]) / 2, mz = (b.min[2] + b.max[2]) / 2; const y0 = b.min[1];
  const diag = Math.max(1, Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]));
  // 부품마다: 중심 · 아래 면 · 높이 (상자를 알면 상자, 모르면 위치 한 점)
  const cx = new Float64Array(n), cz = new Float64Array(n), low = new Float64Array(n); const known = new Uint8Array(n); const heights: number[] = [];
  for (let i = 0; i < n; i++) {
    const o = i * 6; const t = model.instances[i]!.transform;
    if (w && !Number.isNaN(w.box[o]!)) { cx[i] = (w.box[o]! + w.box[o + 3]!) / 2; cz[i] = (w.box[o + 2]! + w.box[o + 5]!) / 2; low[i] = w.box[o + 1]!; known[i] = 1; heights.push(w.box[o + 4]! - w.box[o + 1]!); }
    else if (t && t.length >= 15) { cx[i] = t[12]!; cz[i] = t[14]!; low[i] = t[13]!; known[i] = 1; }
  }
  const medianH = heights.length ? [...heights].sort((p, q) => p - q)[Math.floor(heights.length / 2)]! : K.unknownHeightMm;
  // 층: 아래 면 높이를 반올림한 값이 같은 부품
  const snap = K.layerSnapMm; const keyOf = (i: number) => Math.round((low[i]! - y0) / snap);
  const levels = [...new Set(Array.from({ length: n }, (_, i) => (known[i] ? keyOf(i) : null)).filter((x): x is number => x !== null))].sort((p, q) => p - q);
  const minGap = K.minGapFrac * medianH; const lift = new Map<number, number>(); let acc = K.baseLiftFrac * medianH;
  levels.forEach((lv, j) => { if (j > 0) { const pitch = (lv - levels[j - 1]!) * snap; acc += M.lift * (K.liftPitch * pitch + minGap); } lift.set(lv, acc); });
  let maxMm = 0;
  for (let i = 0; i < n; i++) {
    if (!known[i]) continue;
    const dy = lift.get(keyOf(i)) ?? 0; const dx = M.spread * (cx[i]! - mx), dz = M.spread * (cz[i]! - mz);
    off[i * 3] = dx + 0; off[i * 3 + 1] = dy + 0; off[i * 3 + 2] = dz + 0; // + 0: -0을 +0으로
  }
  // 거리 배수 · 상한 (둘 다 모든 오프셋에 같은 비율 — 단조성이 그대로다)
  for (let i = 0; i < off.length; i++) off[i] = off[i]! * distance;
  for (let i = 0; i < n; i++) maxMm = Math.max(maxMm, Math.hypot(off[i * 3]!, off[i * 3 + 1]!, off[i * 3 + 2]!));
  const cap = K.maxDiagFrac * diag * Math.max(1, distance);
  if (maxMm > cap) { const f = cap / maxMm; for (let i = 0; i < off.length; i++) off[i] = off[i]! * f; maxMm = cap; }
  // 분해 상태의 전체 상자
  const lo: Vec3 = [Infinity, Infinity, Infinity]; const hi: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i++) {
    const o = i * 6; const t = model.instances[i]!.transform;
    const a: Vec3 = w && !Number.isNaN(w.box[o]!) ? [w.box[o]!, w.box[o + 1]!, w.box[o + 2]!] : t && t.length >= 15 ? [t[12]!, t[13]!, t[14]!] : [NaN, NaN, NaN];
    const z: Vec3 = w && !Number.isNaN(w.box[o]!) ? [w.box[o + 3]!, w.box[o + 4]!, w.box[o + 5]!] : a;
    if (Number.isNaN(a[0])) continue;
    for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k]!, a[k]! + off[i * 3 + k]!); hi[k] = Math.max(hi[k]!, z[k]! + off[i * 3 + k]!); }
  }
  const bounds: Bounds = Number.isFinite(lo[0]) ? { min: lo, max: hi } : { min: [...b.min] as Vec3, max: [...b.max] as Vec3 };
  return { off, maxMm, layers: levels.length, bounds, clearMm: K.clearFrac * medianH };
}

/**
 * 결합 경로의 기본 중간 지점 (제자리에서 본 오프셋): 분해 자리 e에서 비스듬히 와서 마지막 구간은 수직으로 내려앉는다 (레고는 위에서 끼운다) — via = (0, 수직 구간 길이, 0).
 * 수직 구간 길이 = max(떠 있는 높이 × verticalFinal, clearMm) (떠 있는 높이를 넘지 않는다). 옆으로 벌어지지 않은 부품(e가 수직)은 e를 그대로 쓴다 (직선)
 */
export function defaultVia(layout: Pick<ExplodeLayout, 'clearMm'>, e: Vec3): Vec3 {
  if (e[0] === 0 && e[2] === 0) return e;
  const len = Math.min(e[1], Math.max(C.explode.verticalFinal * e[1], layout.clearMm));
  return len > 1e-6 ? [0, Math.min(len, e[1] * C.explode.maxLateralU2), 0] : e;
}
/**
 * 결합 경로 위의 자리: 제자리(left = 0) → via → 분해 자리 e(left = 1) 꺾은선을 길이에 비례해 간다 (속도가 일정 — 곡선은 evaluate가 left에 건다).
 * left < 0(오버슈트)은 마지막 구간을 같은 방향으로 더 간다 (한도는 evaluate overshootFloor)
 */
export function explodePath(e: Vec3, via: Vec3, left: number): Vec3 {
  const l2 = Math.hypot(via[0], via[1], via[2]); const l1 = Math.hypot(e[0] - via[0], e[1] - via[1], e[2] - via[2]); const T = l1 + l2;
  if (!(T > 0)) return [0, 0, 0];
  const s = left * T;
  if (s <= l2) { const k = l2 > 0 ? s / l2 : 0; return [via[0] * k, via[1] * k, via[2] * k]; }
  const k = l1 > 0 ? Math.min(1, (s - l2) / l1) : 1;
  return [via[0] + (e[0] - via[0]) * k, via[1] + (e[1] - via[1]) * k, via[2] + (e[2] - via[2]) * k];
}

/**
 * Floating의 기울임 여유 (mm): 부품마다 "기울어 상자가 옆으로 부푸는 폭"의 위 끝 — 분해 자리에서 위아래로 겹치는 높이에 있는 이웃과의 옆 간격의 절반(둘이 반씩 쓴다), 그리고 swingMm.
 * 옆 간격이 없으면(이웃과 닿은 부품) 0 — 그 부품은 기울지 않아 서로 겹치지 않는다. 분해 자리(layout)마다 · 부유 폭(yMargin = 위아래로 움직여 이웃과 높이가 겹칠 수 있는 여유)마다 한 번 계산한다
 */
const swings = new WeakMap<ExplodeLayout, Map<number, Float64Array>>();
export function floatSwingMm(model: ModelInfo, layout: ExplodeLayout, yMargin: number): Float64Array {
  let byMargin = swings.get(layout); if (!byMargin) { byMargin = new Map(); swings.set(layout, byMargin); }
  const hit = byMargin.get(yMargin); if (hit) return hit;
  const n = model.instances.length; const out = new Float64Array(n).fill(C.float.swingMm); const w = worldBoxesOf(model);
  if (w) {
    const lo = new Float64Array(n * 3), hi = new Float64Array(n * 3);
    const cell = 32; const grid = new Map<string, number[]>(); const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
    for (let i = 0; i < n; i++) {
      const o = i * 6; if (Number.isNaN(w.shr[o]!)) continue;
      for (let k = 0; k < 3; k++) { lo[i * 3 + k] = w.shr[o + k]! + layout.off[i * 3 + k]!; hi[i * 3 + k] = w.shr[o + 3 + k]! + layout.off[i * 3 + k]!; }
      for (let x = Math.floor(lo[i * 3]! / cell); x <= Math.floor(hi[i * 3]! / cell); x++) for (let y = Math.floor((lo[i * 3 + 1]! - yMargin) / cell); y <= Math.floor((hi[i * 3 + 1]! + yMargin) / cell); y++) for (let z = Math.floor(lo[i * 3 + 2]! / cell); z <= Math.floor(hi[i * 3 + 2]! / cell); z++) { const k = key(x, y, z); const l = grid.get(k); if (l) l.push(i); else grid.set(k, [i]); }
    }
    // 같은 칸에 든 쌍만 본다 — 옆으로 한 칸(cell)보다 멀리 떨어진 쌍은 swingMm보다 간격이 넓다
    for (const l of grid.values()) for (let a = 0; a < l.length; a++) for (let b = a + 1; b < l.length; b++) {
      const i = l[a]!, j = l[b]!;
      if (lo[i * 3 + 1]! - yMargin >= hi[j * 3 + 1]! || lo[j * 3 + 1]! - yMargin >= hi[i * 3 + 1]!) continue; // 높이가 겹치지 않는다 (부유로도 겹치지 않는다)
      const gx = Math.max(lo[j * 3]! - hi[i * 3]!, lo[i * 3]! - hi[j * 3]!), gz = Math.max(lo[j * 3 + 2]! - hi[i * 3 + 2]!, lo[i * 3 + 2]! - hi[j * 3 + 2]!);
      const gap = Math.max(0, Math.max(gx, gz)); const allow = Math.max(0, gap / 2 - 0.05);
      if (allow < out[i]!) out[i] = allow; if (allow < out[j]!) out[j] = allow;
    }
  }
  byMargin.set(yMargin, out);
  return out;
}

const heldCache = new WeakMap<ExplodeLayout, WeakMap<ReadonlySet<string>, Uint8Array>>();
/**
 * 일부 부품만 움직이는 장면(targets): 움직이지 않는 부품(moved에 없는 부품)은 제자리에 그대로 있다.
 * 분해 자리에서 기다리는 부품의 상자가 그런 부품(또는 이미 제자리에 두기로 한 부품)과 겹치면 그 부품은 제자리에서 기다린다 (1 = 제자리). 겹침이 없으면 null.
 * 모델 · 배치 · moved(집합 객체)마다 한 번 — 칸 격자라 부품 수에 선형.
 */
export function heldInPlace(model: ModelInfo, layout: ExplodeLayout, moved: ReadonlySet<string>): Uint8Array | null {
  let by = heldCache.get(layout); if (!by) { by = new WeakMap(); heldCache.set(layout, by); }
  const hit = by.get(moved); if (hit) return hit.length ? hit : null;
  const n = model.instances.length; const w = worldBoxesOf(model); const hold = new Uint8Array(n); let any = false;
  if (w && moved.size < n) {
    const cell = 32; const grid = new Map<string, number[]>(); const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
    const eachCell = (lo: number[], hi: number[], f: (k: string) => void) => { for (let x = Math.floor(lo[0]! / cell); x <= Math.floor(hi[0]! / cell); x++) for (let y = Math.floor(lo[1]! / cell); y <= Math.floor(hi[1]! / cell); y++) for (let z = Math.floor(lo[2]! / cell); z <= Math.floor(hi[2]! / cell); z++) f(key(x, y, z)); };
    const rest = (i: number): [number[], number[]] => [[w.shr[i * 6]!, w.shr[i * 6 + 1]!, w.shr[i * 6 + 2]!], [w.shr[i * 6 + 3]!, w.shr[i * 6 + 4]!, w.shr[i * 6 + 5]!]];
    const isMoved = (i: number) => moved.has(model.instances[i]!.id);
    const addStatic = (i: number) => { const [lo, hi] = rest(i); eachCell(lo, hi, (k) => { const l = grid.get(k); if (l) l.push(i); else grid.set(k, [i]); }); };
    for (let i = 0; i < n; i++) if (!Number.isNaN(w.shr[i * 6]!) && !isMoved(i)) addStatic(i);
    const hits = (i: number): boolean => {
      const o = i * 3; const lo = [w.shr[i * 6]! + layout.off[o]!, w.shr[i * 6 + 1]! + layout.off[o + 1]!, w.shr[i * 6 + 2]! + layout.off[o + 2]!]; const hi = [w.shr[i * 6 + 3]! + layout.off[o]!, w.shr[i * 6 + 4]! + layout.off[o + 1]!, w.shr[i * 6 + 5]! + layout.off[o + 2]!];
      let bad = false;
      eachCell(lo, hi, (k) => { if (bad) return; for (const j of grid.get(k) ?? []) { const s = j * 6; if (lo[0]! < w.shr[s + 3]! && hi[0]! > w.shr[s]! && lo[1]! < w.shr[s + 4]! && hi[1]! > w.shr[s + 1]! && lo[2]! < w.shr[s + 5]! && hi[2]! > w.shr[s + 2]! && (!overlapsAtRest(w, i, j) || restExcess(w, i, j, [layout.off[o]!, layout.off[o + 1]!, layout.off[o + 2]!]) > APPROACH_CONFIG.verify.restExcessFrac)) { bad = true; return; } } });
      return bad;
    };
    // 제자리에 두기로 한 부품은 움직이지 않는 부품이 되니, 그 자리로 옮겨 오던 부품이 더 있을 수 있다 — 더 없을 때까지 (매번 하나 이상 늘어나므로 끝난다)
    for (let again = true; again; ) {
      again = false;
      for (let i = 0; i < n; i++) {
        if (hold[i] || !isMoved(i) || Number.isNaN(w.shr[i * 6]!)) continue;
        const o = i * 3; if (layout.off[o] === 0 && layout.off[o + 1] === 0 && layout.off[o + 2] === 0) continue;
        if (hits(i)) { hold[i] = 1; addStatic(i); any = true; again = true; }
      }
    }
  }
  by.set(moved, any ? hold : new Uint8Array(0));
  return any ? hold : null;
}
