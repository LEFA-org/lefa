// 쇼케이스 Build 장면의 "서브 구역" 나누기: 조립되는 부품의 흐름(도착 순서)을 시각적으로 말이 되는 몇 덩어리로 자른다.
// 한 구역 = 도착 순서에서 이어지는 구간 (조립 순서는 그대로 — 순서를 바꾸지 않는다). 카메라는 구역마다 한 구도로 그 구역을 보고, 하이라이트는 지금 조립 중인 구역에 간다 (showcase-follow).
// 신호의 우선순위: ① 서브모델 구조 ② 실제 빌드 Step의 연속 구간 ③ 공간 군집 (근접 · 연결 · 높이) ④ 부품 크기 ⑤ 시간 (구역이 너무 짧으면 카메라가 따라갈 수 없다).
// 순수 · 결정적 (같은 입력 → 같은 출력, 무작위 없음). 숫자는 ../media-showcase-follow-config (TBD). 이 파일은 evaluate를 가져오지 않는다 (순환 없음).
import { SHOWCASE_FOLLOW_CONFIG } from '../media-showcase-follow-config';
import { worldBoxesOf } from './approach';
import type { ModelInfo } from './evaluate';
import type { Vec3 } from './schema';

/** 조립 트랙의 슬롯 하나: 부품들이 날아오기 시작하는 프레임 · 놓이는 프레임 (장면 안, 소수) */
export type ArrivalItem = { ids: string[]; start: number; arrive: number };
export type ZoneMethod = 'signal' | 'spatial' | 'mixed';
const Z = SHOWCASE_FOLLOW_CONFIG.zones;

/** 도착 순서의 한 칸 (슬롯): 이 칸의 부품들 · 상자 · 서브모델 · 단계 · 시각적 비중 */
export type Atom = { ids: string[]; idx: number[]; start: number; arrive: number; step: number | null; sub: number | null; lo: Vec3; hi: Vec3; c: Vec3; weight: number };
/** 구역: atoms [a, b)가 이어진 구간. first · last = 첫 · 마지막 부품이 놓이는 프레임, lo · hi = 부품 상자의 합 */
export type Zone = { a: number; b: number; ids: string[]; parts: number; first: number; last: number; startMin: number; lo: Vec3; hi: Vec3; weight: number };

const diagOfBox = (lo: ArrayLike<number>, hi: ArrayLike<number>) => Math.hypot(hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!);
const volOf = (lo: ArrayLike<number>, hi: ArrayLike<number>) => Math.max(0, hi[0]! - lo[0]!) * Math.max(0, hi[1]! - lo[1]!) * Math.max(0, hi[2]! - lo[2]!);

/** 도착 순서 (도착 시각 → 시작 시각 → 입력 순서)로 칸을 만든다. 모델에 없는 id는 건너뛴다. 부품 상자를 모르는 부품은 위치 ± 모델 대각선의 작은 비율 */
export function atomsOf(model: ModelInfo, items: readonly ArrivalItem[]): Atom[] {
  const idx = new Map<string, number>(); model.instances.forEach((i, k) => idx.set(i.id, k));
  const wb = worldBoxesOf(model); const eps = Z.unknownHalfBoxDiag * Math.max(1, diagOfBox(model.bounds.min, model.bounds.max));
  const out: Atom[] = [];
  const sorted = items.map((x, n) => ({ x, n })).sort((p, q) => p.x.arrive - q.x.arrive || p.x.start - q.x.start || p.n - q.n);
  for (const { x } of sorted) {
    const ks = x.ids.map((id) => idx.get(id)).filter((k): k is number => k !== undefined); if (!ks.length) continue;
    const lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity]; let w = 0;
    for (const k of ks) {
      const o = k * 6; const t = model.instances[k]!.transform;
      const known = !!wb && !Number.isNaN(wb.box[o]!);
      let vol = 1;
      for (let q = 0; q < 3; q++) {
        const a = known ? wb!.box[o + q]! : (t && t.length >= 15 ? t[12 + q]! : model.bounds.min[q]!) - eps;
        const b = known ? wb!.box[o + 3 + q]! : (t && t.length >= 15 ? t[12 + q]! : model.bounds.min[q]!) + eps;
        lo[q] = Math.min(lo[q]!, a); hi[q] = Math.max(hi[q]!, b);
      }
      if (known) vol = Math.max(1e-6, volOf([wb!.box[o]!, wb!.box[o + 1]!, wb!.box[o + 2]!], [wb!.box[o + 3]!, wb!.box[o + 4]!, wb!.box[o + 5]!]));
      w += vol ** (2 / 3); // 화면에서 차지하는 면적쯤 (부피^(2/3))
    }
    const first = model.instances[ks[0]!]!;
    out.push({ ids: ks.map((k) => model.instances[k]!.id), idx: ks, start: x.start, arrive: x.arrive, step: typeof first.step === 'number' ? first.step : null, sub: typeof first.submodel === 'number' ? first.submodel : null, lo, hi, c: [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2] as Vec3, weight: w });
  }
  return out;
}

/** 칸 [a, b)로 구역 하나 */
export function zoneOf(atoms: readonly Atom[], a: number, b: number): Zone {
  const lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity]; const ids: string[] = []; let w = 0; let startMin = Infinity;
  for (let i = a; i < b; i++) { const t = atoms[i]!; for (let q = 0; q < 3; q++) { lo[q] = Math.min(lo[q]!, t.lo[q]!); hi[q] = Math.max(hi[q]!, t.hi[q]!); } ids.push(...t.ids); w += t.weight; startMin = Math.min(startMin, t.start); }
  return { a, b, ids, parts: ids.length, first: atoms[a]!.arrive, last: atoms[b - 1]!.arrive, startMin, lo, hi, weight: w };
}
export const zonesFromCuts = (atoms: readonly Atom[], cuts: readonly number[]): Zone[] => {
  const edges = [0, ...cuts, atoms.length]; const out: Zone[] = [];
  for (let i = 0; i + 1 < edges.length; i++) if (edges[i + 1]! > edges[i]!) out.push(zoneOf(atoms, edges[i]!, edges[i + 1]!));
  return out;
};

// ── 입력의 공통 값 ──
type Ctx = { atoms: readonly Atom[]; str: Float64Array; fps: number; diag: number; sceneFrames: number; maxZones: number; minZones: number; minFrames: number };
function ctxOf(model: ModelInfo, atoms: readonly Atom[], fps: number, durationFrames: number): Ctx {
  const diag = Math.max(1, diagOfBox(model.bounds.min, model.bounds.max));
  const first = atoms[0]?.arrive ?? 0; const last = atoms[atoms.length - 1]?.arrive ?? 0;
  const minFrames = Math.max(2, Math.round(Z.minSeconds * fps));
  // 구역 수는 부품이 놓이는 시간이 허락하는 만큼 (구역 하나가 minSeconds 이상) · 부품 수가 허락하는 만큼 (구역 하나에 부품 minParts 이상)
  const byTime = Math.max(1, Math.floor((last - first + minFrames * 0.5) / minFrames));
  const byParts = Math.max(1, Math.floor(atoms.length / Z.minParts));
  const maxZones = Math.max(1, Math.min(Z.max, byTime, byParts, atoms.length));
  return { atoms, str: strengthsOf(atoms), fps, diag, sceneFrames: durationFrames, maxZones, minZones: Math.min(Z.min, maxZones), minFrames };
}

/**
 * 칸 사이 경계의 세기 (strengths[i] = 칸 i − 1과 i 사이, strengths[0] = 1): 서브모델이 깨끗하게 바뀌면 1 (앞 · 뒤 cleanWindow칸의 서브모델이 겹치지 않는다),
 * 서브모델은 바뀌지만 이웃 서브모델이 겹쳐 날아와 섞인 곳이면 mixedSubStrength, (같은 서브모델 안에서) 단계가 바뀌면 stepStrength, 아니면 0
 */
function strengthsOf(atoms: readonly Atom[]): Float64Array {
  const n = atoms.length; const out = new Float64Array(n); if (n) out[0] = 1; const w = Z.cleanWindow;
  for (let i = 1; i < n; i++) {
    const p = atoms[i - 1]!, q = atoms[i]!;
    if (p.sub !== q.sub && !(p.sub === null && q.sub === null)) {
      const left = new Set<number | null>(), right = new Set<number | null>();
      for (let k = Math.max(0, i - w); k < i; k++) left.add(atoms[k]!.sub); for (let k = i; k < Math.min(n, i + w); k++) right.add(atoms[k]!.sub);
      out[i] = [...left].some((x) => right.has(x)) ? Z.mixedSubStrength : 1;
    } else if (p.step !== q.step && !(p.step === null && q.step === null)) out[i] = Z.stepStrength;
  }
  return out;
}

// ── 구역 후보의 공통 후처리: 짧은 구역은 이웃과 합치고 · 수가 상한을 넘으면 가장 값싼 합치기부터 ──
type Seg = { a: number; b: number };
const unionDiag = (atoms: readonly Atom[], a: number, b: number) => { const z = zoneOf(atoms, a, b); return diagOfBox(z.lo, z.hi); };
const durOf = (atoms: readonly Atom[], s: Seg) => atoms[s.b - 1]!.arrive - atoms[s.a]!.arrive;
function mergeShort(c: Ctx, segs: Seg[], maxZones: number): Seg[] {
  const out = segs.map((s) => ({ ...s }));
  const bad = (s: Seg) => durOf(c.atoms, s) < c.minFrames * Z.mergeShortFactor || s.b - s.a < Z.minParts;
  for (;;) {
    if (out.length <= 1) break;
    let pick = -1; let worst = Infinity;
    out.forEach((s, i) => { if (bad(s) || out.length > maxZones) { const d = durOf(c.atoms, s); if (pick === -1 || (bad(s) ? d - 1e6 : d) < worst) { pick = i; worst = bad(s) ? d - 1e6 : d; } } });
    if (pick === -1) break;
    // 이웃 중 합쳐도 상자가 덜 커지는 쪽 (같으면 앞쪽). 서브모델이 같은 이웃을 먼저 본다
    const left = pick > 0 ? unionDiag(c.atoms, out[pick - 1]!.a, out[pick]!.b) : Infinity; const right = pick < out.length - 1 ? unionDiag(c.atoms, out[pick]!.a, out[pick + 1]!.b) : Infinity;
    if (left <= right) { out[pick - 1] = { a: out[pick - 1]!.a, b: out[pick]!.b }; out.splice(pick, 1); } else { out[pick] = { a: out[pick]!.a, b: out[pick + 1]!.b }; out.splice(pick + 1, 1); }
  }
  return out;
}
/** 너무 큰 구역 (상자 대각선이 모델의 bigDiag 넘고 부품도 많은 것)을 칸의 가운데쯤 가장 약한 경계 · 가장 큰 공간 틈에서 둘로 */
function splitBig(c: Ctx, segs: Seg[], maxZones: number): Seg[] {
  const out = segs.map((s) => ({ ...s }));
  for (let guard = 0; guard < 64 && out.length < maxZones; guard++) {
    let pick = -1; let share = 0;
    out.forEach((s, i) => { const d = unionDiag(c.atoms, s.a, s.b) / c.diag; const n = s.b - s.a; if (d > Z.bigDiag && n >= Z.minParts * 2 && durOf(c.atoms, s) >= c.minFrames * 2 && d > share) { pick = i; share = d; } });
    if (pick === -1) break;
    const s = out[pick]!; let best = -1; let bestScore = -Infinity;
    for (let k = s.a + Z.minParts; k <= s.b - Z.minParts; k++) {
      if (c.atoms[k]!.arrive - c.atoms[s.a]!.arrive < c.minFrames || c.atoms[s.b - 1]!.arrive - c.atoms[k]!.arrive < c.minFrames) continue;
      const mid = 1 - Math.abs((k - s.a) / (s.b - s.a) - 0.5) * 2; // 가운데에 가까울수록 1
      const sc = c.str[k]! * 2 + mid - (unionDiag(c.atoms, s.a, k) + unionDiag(c.atoms, k, s.b)) / c.diag;
      if (sc > bestScore) { bestScore = sc; best = k; }
    }
    if (best === -1) break;
    out.splice(pick, 1, { a: s.a, b: best }, { a: best, b: s.b });
  }
  return out;
}
const cutsOf = (segs: readonly Seg[]) => segs.slice(1).map((s) => s.a);

/** (a) 신호 우선: 서브모델이 둘 이상이면 서브모델이 바뀌는 곳, 아니면 단계가 바뀌는 곳(둘 다 없으면 시간 · 공간 균등)에서 자르고 → 짧은 것은 합치고 → 너무 큰 것은 쪼갠다 */
export function signalCuts(c: Ctx): number[] {
  const A = c.atoms; if (A.length < 2) return [];
  const subs = new Set(A.map((t) => t.sub).filter((x) => x !== null)); const useSub = subs.size >= 2;
  const steps = new Set(A.map((t) => t.step).filter((x) => x !== null));
  const edges: number[] = [];
  for (let i = 1; i < A.length; i++) { const s = c.str[i]!; if (useSub ? s >= 1 : steps.size >= 2 ? s > 0 : false) edges.push(i); }
  if (!edges.length) { const n = Math.max(1, Math.min(c.maxZones, c.minZones)); for (let k = 1; k < n; k++) edges.push(Math.round((A.length * k) / n)); } // 신호가 없으면 부품 수가 같게
  let segs: Seg[] = []; let at = 0; for (const e of [...edges, A.length]) { if (e > at) segs.push({ a: at, b: e }); at = e; }
  segs = mergeShort(c, segs, c.maxZones);
  segs = splitBig(c, segs, c.maxZones);
  return cutsOf(segs);
}

/** (b) 공간 군집: 부품 중심을 군집으로 (가장 먼 점에서 시작하는 k-평균) → 도착 순서에서 같은 군집이 이어진 구간 → 짧은 것은 합친다 */
export function spatialCuts(c: Ctx, k: number): number[] {
  const A = c.atoms; if (A.length < 2) return [];
  const K = Math.max(1, Math.min(k, A.length)); const cent: Vec3[] = [[...A[0]!.c] as Vec3];
  while (cent.length < K) { let bi = 0, bd = -1; A.forEach((t, i) => { const d = Math.min(...cent.map((p) => Math.hypot(t.c[0] - p[0], t.c[1] - p[1], t.c[2] - p[2]))); if (d > bd + 1e-9) { bd = d; bi = i; } }); cent.push([...A[bi]!.c] as Vec3); }
  const label = new Array<number>(A.length).fill(0);
  for (let it = 0; it < 12; it++) {
    let moved = false;
    A.forEach((t, i) => { let b = 0, bd = Infinity; cent.forEach((p, j) => { const d = Math.hypot(t.c[0] - p[0], t.c[1] - p[1], t.c[2] - p[2]); if (d < bd - 1e-9) { bd = d; b = j; } }); if (label[i] !== b) { label[i] = b; moved = true; } });
    cent.forEach((p, j) => { let n = 0; const s = [0, 0, 0]; A.forEach((t, i) => { if (label[i] === j) { n++; for (let q = 0; q < 3; q++) s[q]! += t.c[q]!; } }); if (n) for (let q = 0; q < 3; q++) p[q] = s[q]! / n; });
    if (!moved) break;
  }
  let segs: Seg[] = []; let at = 0; for (let i = 1; i <= A.length; i++) if (i === A.length || label[i] !== label[i - 1]) { segs.push({ a: at, b: i }); at = i; }
  segs = mergeShort(c, segs, c.maxZones);
  return cutsOf(segs);
}

/**
 * (c) 혼합 (최적 분할): 칸을 블록(서브모델 · 단계가 바뀌는 곳에서 끊은 덩어리, 큰 덩어리는 같은 크기로 더 쪼갠 것)으로 묶고, 블록 사이의 어느 곳을 자를지를 동적계획으로 푼다.
 * 구역마다 값: 공간이 퍼진 정도(상자 대각선² × 비중) + 구역 하나의 고정값 + 너무 짧은 시간 + 너무 긴 시간 + 서브모델 · 단계 경계가 아닌 곳을 자르는 값. 구역 수는 min..max 안에서 값이 가장 작은 쪽
 */
export function mixedCuts(c: Ctx): number[] {
  const A = c.atoms; const N = A.length; if (N < 2) return [];
  // 블록: 경계 세기가 있는 곳에서 끊고, 너무 큰 덩어리는 같은 크기로 더 쪼갠다 (끊은 곳의 세기 0). 블록이 blocksMax를 넘으면 가장 약한 경계부터 지운다
  const chunk = Math.max(1, Math.ceil(N / Z.blocksTarget));
  type Blk = { a: number; b: number; strength: number };
  let blocks: Blk[] = []; let at = 0;
  for (let i = 1; i <= N; i++) {
    const s = i < N ? c.str[i]! : 1;
    if (s > 0 || i === N) {
      const len = i - at; const pieces = Math.max(1, Math.ceil(len / chunk));
      for (let p = 0; p < pieces; p++) { const a = at + Math.round((len * p) / pieces); const b = at + Math.round((len * (p + 1)) / pieces); if (b > a) blocks.push({ a, b, strength: p === 0 ? c.str[at]! : 0 }); }
      at = i;
    }
  }
  while (blocks.length > Z.blocksMax) { // 가장 약하고 가장 작은 경계 하나를 지운다
    let bi = 1; let bs = Infinity;
    for (let i = 1; i < blocks.length; i++) { const key = blocks[i]!.strength * 1e6 + (blocks[i]!.b - blocks[i - 1]!.a); if (key < bs) { bs = key; bi = i; } }
    blocks.splice(bi - 1, 2, { a: blocks[bi - 1]!.a, b: blocks[bi]!.b, strength: blocks[bi - 1]!.strength });
  }
  const B = blocks.length; if (B < 2) return [];
  const Kmax = Math.min(c.maxZones, B); const Kmin = Math.min(c.minZones, Kmax);
  const first = A[0]!.arrive; const span = Math.max(1, A[N - 1]!.arrive - first);
  const wTot = A.reduce((s, t) => s + t.weight, 0) || 1;
  const W = Z.weights;
  // 구역 [i, j) 블록의 값
  const cost = new Float64Array((B + 1) * (B + 1)).fill(Infinity);
  for (let i = 0; i < B; i++) {
    const lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity]; let wt = 0; let n = 0;
    for (let j = i + 1; j <= B; j++) {
      const bl = blocks[j - 1]!;
      for (let t = bl.a; t < bl.b; t++) { const q = A[t]!; for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k]!, q.lo[k]!); hi[k] = Math.max(hi[k]!, q.hi[k]!); } wt += q.weight; n += q.ids.length; }
      const a = blocks[i]!.a; const dur = A[bl.b - 1]!.arrive - A[a]!.arrive;
      const spread = diagOfBox(lo, hi) / c.diag;
      const share = W.timeShare * (dur / span) + (1 - W.timeShare) * (wt / wTot);
      let v = W.perZone + W.spread * share * spread * spread;
      if (dur < c.minFrames) v += W.short * ((c.minFrames - dur) / c.minFrames) ** 2;
      const longF = Z.maxSeconds * c.fps; if (dur > longF) v += W.long * (dur - longF) / longF;
      if (n < Z.minParts) v += W.short;
      const pShare = n / Math.max(1, A.reduce((q, t) => q + t.ids.length, 0)); if (pShare > Z.maxShare) v += W.big * (pShare - Z.maxShare) / (1 - Z.maxShare);
      v += W.boundary * (1 - (i === 0 ? 1 : blocks[i]!.strength));
      cost[i * (B + 1) + j] = v;
    }
  }
  // dp[k][j] = 앞 j블록을 k구역으로 나눈 최소값
  const dp: Float64Array[] = []; const from: Int32Array[] = [];
  for (let k = 0; k <= Kmax; k++) { dp.push(new Float64Array(B + 1).fill(Infinity)); from.push(new Int32Array(B + 1).fill(-1)); }
  dp[0]![0] = 0;
  for (let k = 1; k <= Kmax; k++) for (let j = k; j <= B; j++) for (let i = k - 1; i < j; i++) { const v = dp[k - 1]![i]! + cost[i * (B + 1) + j]!; if (v < dp[k]![j]!) { dp[k]![j] = v; from[k]![j] = i; } }
  let bk = Kmin; for (let k = Kmin; k <= Kmax; k++) if (dp[k]![B]! < dp[bk]![B]! - 1e-12) bk = k;
  const cuts: number[] = []; let j = B;
  for (let k = bk; k > 1; k--) { const i = from[k]![j]!; cuts.unshift(blocks[i]!.a); j = i; }
  return cuts;
}

/** 구역 나누기 (순수): 방법을 골라 칸 → 구역. 칸이 없으면 구역도 없다 */
export function splitZones(model: ModelInfo, items: readonly ArrivalItem[], fps: number, durationFrames: number, method: ZoneMethod = Z.method): { atoms: Atom[]; zones: Zone[]; cuts: number[] } {
  const atoms = atomsOf(model, items);
  if (!atoms.length) return { atoms, zones: [], cuts: [] };
  const c = ctxOf(model, atoms, fps, durationFrames);
  const cuts = method === 'signal' ? signalCuts(c) : method === 'spatial' ? spatialCuts(c, Math.max(c.minZones, Math.min(c.maxZones, Math.round(Math.sqrt(atoms.length) / Z.spatialPerSqrt)))) : mixedCuts(c);
  return { atoms, zones: zonesFromCuts(atoms, cuts), cuts };
}

// ── 지표 (측정 · 테스트용) ──
export type ZoneMetrics = {
  count: number; minParts: number; maxParts: number; sizeRatio: number;
  /** 구역 상자 대각선 / 모델 대각선: 평균(부품 수 가중) · 가장 큰 값 */
  spreadMean: number; spreadMax: number;
  /** 부품 상자 부피의 합 / 구역 상자 부피 (1에 가까울수록 빽빽) 평균(부품 수 가중) */
  fillMean: number;
  /** 이웃하지 않은 구역 쌍 · 이웃한 구역 쌍의 상자 겹침 (겹친 부피 / 작은 쪽 부피) 평균 */
  overlapMean: number; overlapMax: number;
  /** 구역 경계 중 서브모델이 바뀌는 곳 · 단계가 바뀌는 곳(서브모델은 그대로) · 둘 다 아닌 곳(구역이 한 서브모델 · 단계 안을 자른 것) 비율 */
  cutSub: number; cutStep: number; cutInside: number;
  /** 구역이 놓이는 시간(초): 가장 짧은 · 가장 긴 · 평균. 짧은 것은 카메라가 따라가기 어렵다 */
  durMin: number; durMax: number; durMean: number;
  /** 구역 안의 서브모델 수 평균 (낮을수록 한 구역이 한 서브모델에 가깝다) · 서브모델이 두 구역 이상에 걸쳐 쪼개진 정도 (서브모델당 구역 수 평균) */
  subsPerZone: number; zonesPerSub: number;
};
export function zoneMetrics(model: ModelInfo, atoms: readonly Atom[], zones: readonly Zone[], fps: number): ZoneMetrics {
  const diag = Math.max(1, diagOfBox(model.bounds.min, model.bounds.max)); const total = zones.reduce((s, z) => s + z.parts, 0) || 1;
  const wb = worldBoxesOf(model);
  let spreadMean = 0, spreadMax = 0, fillMean = 0;
  for (const z of zones) {
    const sp = diagOfBox(z.lo, z.hi) / diag; spreadMean += (sp * z.parts) / total; spreadMax = Math.max(spreadMax, sp);
    let sum = 0; for (let i = z.a; i < z.b; i++) for (const k of atoms[i]!.idx) { if (wb && !Number.isNaN(wb.box[k * 6]!)) sum += volOf([wb.box[k * 6]!, wb.box[k * 6 + 1]!, wb.box[k * 6 + 2]!], [wb.box[k * 6 + 3]!, wb.box[k * 6 + 4]!, wb.box[k * 6 + 5]!]); }
    const v = volOf(z.lo, z.hi); fillMean += ((v > 0 ? Math.min(1, sum / v) : 0) * z.parts) / total;
  }
  let ovSum = 0, ovN = 0, ovMax = 0;
  for (let i = 0; i < zones.length; i++) for (let j = i + 1; j < zones.length; j++) {
    const a = zones[i]!, b = zones[j]!; const lo: Vec3 = [0, 0, 0], hi: Vec3 = [0, 0, 0];
    for (let q = 0; q < 3; q++) { lo[q] = Math.max(a.lo[q]!, b.lo[q]!); hi[q] = Math.min(a.hi[q]!, b.hi[q]!); }
    const inter = volOf(lo, hi); const small = Math.min(volOf(a.lo, a.hi), volOf(b.lo, b.hi)) || 1; const r = inter / small; ovSum += r; ovN++; ovMax = Math.max(ovMax, r);
  }
  let cs = 0, cp = 0, ci = 0; const str = strengthsOf(atoms);
  for (let i = 1; i < zones.length; i++) { const s = str[zones[i]!.a]!; if (s >= 1) cs++; else if (s > 0) cp++; else ci++; }
  const nb = Math.max(1, zones.length - 1);
  const durs = zones.map((z) => (z.last - z.first) / fps);
  const subZones = new Map<number, Set<number>>(); const zoneSubs: Set<number>[] = [];
  zones.forEach((z, zi) => { const s = new Set<number>(); for (let i = z.a; i < z.b; i++) { const sub = atoms[i]!.sub; if (sub !== null) { s.add(sub); (subZones.get(sub) ?? subZones.set(sub, new Set()).get(sub)!).add(zi); } } zoneSubs.push(s); });
  const zps = [...subZones.values()].reduce((s, v) => s + v.size, 0) / Math.max(1, subZones.size);
  return {
    count: zones.length, minParts: Math.min(...zones.map((z) => z.parts)), maxParts: Math.max(...zones.map((z) => z.parts)), sizeRatio: Math.max(...zones.map((z) => z.parts)) / Math.max(1, Math.min(...zones.map((z) => z.parts))),
    spreadMean, spreadMax, fillMean, overlapMean: ovN ? ovSum / ovN : 0, overlapMax: ovMax, cutSub: cs / nb, cutStep: cp / nb, cutInside: ci / nb,
    durMin: Math.min(...durs), durMax: Math.max(...durs), durMean: durs.reduce((s, v) => s + v, 0) / Math.max(1, durs.length),
    subsPerZone: zoneSubs.reduce((s, v) => s + v.size, 0) / Math.max(1, zoneSubs.length), zonesPerSub: zps,
  };
}
