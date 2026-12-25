// 따라가는 카메라 (2026-12-25 주인 결정 — "구역 하나 = 구도 하나"를 대신한다): 부품(또는 함께 놓는 작은 묶음)이 조립될 때마다 그 자리가 크게, 가려지지 않게 보이는 방위 · 높이로 옮겨 간다.
// "설명서처럼"과 "퍼져서 모이기"가 같이 쓴다. 순수 · 결정적. 숫자는 GUIDED_CONFIG.camera.follow (TBD).
//
//  창(window) : 박자의 트랙을 시간 순으로 minSeconds 이상씩 묶은 것. 옆자리에서 만드는 덩어리는 그 자리가 창이고, 덩어리를 옮겨 붙이는 동안은 붙는 자리가 창이다.
//  상자       : 창에서 놓이는 부품의 상자 + 둘레 여유(contextFrac × 모델 대각선, contextMm 범위 안) — 모델 전체나 옆자리 · 펼친 자리를 담지 않는다 (그래서 가깝다).
//  방위 · 높이: 후보(방위 yawStepDeg 간격 × elevationsDeg) 가운데 값이 가장 작은 것. 값 = 이미 놓인 부품에 가린 비율 + 그 자리가 모델의 어느 옆면인지(바깥쪽에서 본다) + 영웅 방위 일정 + 앞 구도에서 도는 각 + 높이.
//               앞 구도에서 옮겨 갈 시간 × degPerSecond 안에서만 돈다 (급회전 없음 — 지표 M8) · 끝 공개(영웅 방위)까지 남은 시간 안에 돌아올 수 있는 띠 안에 머문다.
//  옮겨 가기  : 창 사이 시간의 travelShare 동안 부드럽게 옮겨 가고(camera-shots의 단조 곡선), 나머지는 같은 구도에서 다음 방위 쪽으로 천천히 흐른다.
import { GUIDED_CONFIG as G } from '../../media-assembly-guided-config';
import { ATPL_CONFIG } from '../../media-assembly-template-config';
import { plugDir, plugsOf, worldBoxesOf } from '../approach';
import { fitToBox, viewDir } from '../camera';
import type { AnimationTrack, Bounds, CameraShot, Vec3 } from '../schema';
import type { GuidedSeg } from './guided-beat';
import type { PlannedLump } from './guided-lump';
import { activeFaces, type GuidedOrder } from './guided-order';
import { studAxis } from './seat';
import { diagOf, segmentHitsBox, type View } from './sequential';
import type { SequenceInput } from './types';

const wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

// ── 확대 · 축소의 부드러운 한도 (지표 M11의 거리 기준과 같은 식) ──
/** 거리가 T 프레임 동안 R배로 바뀔 때(camera-shots의 단조 3차 곡선) W 프레임 사이 변화 |뒤 ÷ 앞 − 1|의 가장 큰 값 */
function zoomPeak(R: number, T: number, W: number): number {
  const e = (x: number) => { const t = clamp(x / T, 0, 1); return t * t * (3 - 2 * t); }; let worst = 0;
  for (let x = -W + 1; x < T; x++) { const v = Math.abs((1 + (R - 1) * e(x + W)) / (1 + (R - 1) * e(x)) - 1); if (v > worst) worst = v; }
  return worst;
}
const zoomCache = new Map<string, number>();
/** T 프레임에 부드럽게(변화 ≤ limit) 바꿀 수 있는 가장 큰 배율의 로그 — out: 물러난다 (R > 1) · 아니면 다가간다 (R < 1). 물러나는 쪽이 더 좁다 (가까운 거리에 대한 비율이라) */
function zoomAllow(T: number, out: boolean, W: number, limit: number): number {
  const key = `${T}:${out ? 1 : 0}:${W}:${limit}`; const hit = zoomCache.get(key); if (hit !== undefined) return hit;
  let lo = 0, hi = 4; for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (zoomPeak(Math.exp(out ? mid : -mid), Math.max(1, T), W) <= limit) lo = mid; else hi = mid; }
  zoomCache.set(key, lo); return lo;
}
/** 배율의 로그 L(> 0 물러난다)을 부드럽게 바꾸는 데 드는 프레임 수 */
function zoomFrames(L: number, W: number, limit: number): number {
  if (Math.abs(L) < 1e-6) return 1; let lo = 1, hi = 2; while (hi < 4096 && zoomAllow(hi, L > 0, W, limit) < Math.abs(L)) hi *= 2;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (zoomAllow(mid, L > 0, W, limit) >= Math.abs(L)) hi = mid; else lo = mid; }
  return hi;
}
/** 구도의 상자가 화면에서 차지하는 크기 (거리가 이 값에 비례한다): 보는 방향에 수직인 면에 비친 너비 ÷ 화면 비율 · 높이 가운데 큰 쪽 */
function shotSize(box: Bounds, yawDeg: number, elevationDeg: number, ratio: number): number {
  const az = (yawDeg * Math.PI) / 180, el = (elevationDeg * Math.PI) / 180; const X = box.max[0] - box.min[0], Y = box.max[1] - box.min[1], Z = box.max[2] - box.min[2];
  const w = Math.abs(Math.cos(az)) * X + Math.abs(Math.sin(az)) * Z, h = Math.abs(Math.sin(el)) * (Math.abs(Math.sin(az)) * X + Math.abs(Math.cos(az)) * Z) + Math.abs(Math.cos(el)) * Y;
  return Math.max(w / ratio, h, 1e-6);
}
const SHOT_RATIOS = [9 / 16, 16 / 9] as const; // 구도는 화면 비율과 상관없는 값이라 세로 · 가로 양쪽 끝에서 본다
/** 구도 a → b의 거리(확대 · 축소)를 부드럽게 바꾸는 데 드는 프레임 수 */
const zoomNeed = (a: CameraShot, b: CameraShot): number => { const M = G.camera.follow.gentle; return Math.max(...SHOT_RATIOS.map((r) => zoomFrames(Math.log(shotSize(b.box, b.yawDeg, b.elevationDeg, r) / shotSize(a.box, a.yawDeg, a.elevationDeg, r)), M.windowFrames, M.distRatio / M.zoomMargin))); };

type Win = { /** 사용자 덩어리 번호 (없으면 -1) */ grp: number; start: number; /** 카메라가 이 자리에 와 있어야 하는 프레임 (첫 부품이 정렬에 들어갈 즈음) */ key: number; end: number; idxs: number[]; /** 옆자리에서 만드는 덩어리의 오프셋 */ offset: Vec3 | null; place: number; /** 면 번호 (GUIDED_CONFIG.face — 면을 놓는 동안은 구도 하나) */ face: number };

export type FollowInput = {
  /** 첫 구도의 방위 · 높이 (없으면 영웅 방위 일정의 처음) */ first: View | null;
  /** 화면 채움 · 끝 공개로 도는 프레임 수 · 마지막 부품 뒤 카메라가 움직이기 전의 틈 */ fill: number; endTurn: number; endPre: number;
  /** 구도 수의 위쪽 (끝의 와이드까지 — 없으면 설정의 maxShots. 앞에 구도를 더 붙이는 쪽이 그만큼 줄여 준다) */ maxShots?: number;
  /** 앞에 이어지는 구도 (Spread의 펼친 모습): 첫 구도는 거기서 frames 안에 돌 수 있는 방위 · 높이에서 고른다 */ lead?: { view: View; frames: number };
  /**
   * 사용자 덩어리 (./groups): of = 순서의 칸 → 덩어리 번호 · views = 덩어리마다 고정 각도 (자동이면 null).
   * 각도를 고정한 덩어리를 놓는 동안은 방위 · 높이가 그 값에서 움직이지 않는다 (상자만 따라간다 · 흐르지 않는다). 그 덩어리로 옮겨 가는 것은 앞 덩어리의 마지막 부품이 놓인 뒤 ~ 첫 부품이 날기 전의 틈에서만.
   * short(덩어리 번호, 프레임) = 그 틈이 옮겨 가기에 모자랄 때 필요한 프레임을 알린다 (부르는 쪽이 박자의 틈을 늘려 다시 짠다)
   */
  groups?: { of: Int32Array; views: readonly (View | null)[]; short?: (group: number, frames: number) => void };
};

/** 따라가는 구도들 (마지막 = 완성 모델 와이드 — Reveal 장면의 처음과 같다). 상자를 모르는 모델이나 트랙이 없으면 null */
export function followShots(o: SequenceInput, order: GuidedOrder, beat: { segs: readonly GuidedSeg[]; tracks: readonly AnimationTrack[]; lastArrival: number; faced?: boolean; faceSkip?: Uint8Array | null; flights?: readonly number[] }, lumps: readonly PlannedLump[], inp: FollowInput): CameraShot[] | null {
  const F = G.camera.follow; const { model, fps } = o; const wb = worldBoxesOf(model); const seq = order.seq;
  if (!wb || !beat.tracks.length) return null;
  const known = (i: number) => !Number.isNaN(wb.box[seq[i]!.idx * 6]!);
  const diag = Math.max(1, diagOf(model.bounds));
  const lumpAt = (i: number) => lumps.findIndex((l) => i >= l.lo && i < l.hi);
  // 덩어리가 없으면 구역이 창을 가른다 (구역 상자 · 덩어리 경계와 같은 자리)
  const GP = inp.groups ?? null; const grpAt = (i: number) => (GP ? GP.of[i]! : order.zone?.[i] ?? -1); const fixedOf = (w: { grp: number }): View | null => (GP && w.grp >= 0 ? GP.views[w.grp] ?? null : null);
  const faces = beat.faced ? activeFaces(model) : null; const faceAt = (i: number) => { const f = faces ? faces.of[seq[i]!.idx]! : -1; return f >= 0 && beat.faceSkip?.[f] ? -1 : f; }; const FC = F.face; const faceTurn = Math.max(2, Math.round(G.face.turnSeconds * fps));

  // ── 창 ── (구도 수는 저장 스키마의 상한 안 (follow.maxShots) — 넘으면 창을 더 길게 묶는다)
  const cap = Math.max(1, Math.min(F.maxShots, inp.maxShots ?? F.maxShots) - 1);
  const windowsOf = (minFrames: number): Win[] => {
  const wins: Win[] = []; let cur: Win | null = null;
  const flush = () => { if (cur && cur.idxs.length) wins.push(cur); cur = null; };
  beat.segs.forEach((sg, si) => {
    const tr = beat.tracks[si]!; const k = lumpAt(sg.idxs[0]!); const built = k >= 0 && tr.lump?.build !== undefined;
    const span = Math.max(1, tr.durationFrames - 1); const end = tr.startFrame + (built ? Math.round(tr.lump!.build! * span) : span);
    const place = built ? k : -1; const flight = beat.flights?.[si] ?? Math.round((sg.kind === 'ind' ? G.beat.individual.flightSeconds : G.beat.burst.flightSeconds) * fps); const gr = grpAt(sg.idxs[0]!);
    const fc = built ? -1 : faceAt(sg.idxs[0]!);
    // 묶음(여러 부품이 잇달아 오는 트랙)은 도착 시간으로 잘라 창을 나눈다 — 한 구도가 묶음 전체(수십 개 · 넓은 자리)를 잡으면 끼우는 곳이 작게 보인다 (2026-12-25)
    if (!built && fc < 0 && sg.kind === 'burst' && sg.idxs.length > 1) {
      const m = sg.idxs.length; const stag = Math.max(0, span - flight); const parts = Math.max(1, Math.min(m, Math.round(stag / minFrames)));
      for (let c = 0; c < parts; c++) {
        const a = Math.round((c * m) / parts), b = Math.round(((c + 1) * m) / parts); if (b <= a) continue;
        const s0 = tr.startFrame + Math.round((a / (m - 1)) * stag); const e0 = tr.startFrame + flight + Math.round(((b - 1) / (m - 1)) * stag);
        if (cur && (cur.place !== place || cur.face !== fc || cur.grp !== gr || s0 - cur.start >= minFrames)) flush();
        if (!cur) cur = { grp: gr, face: -1, start: s0, key: s0 + Math.round(F.arriveShare * Math.min(Math.max(1, e0 - s0), flight)), end: e0, idxs: [], offset: null, place };
        cur.idxs.push(...sg.idxs.slice(a, b)); cur.end = Math.max(cur.end, e0);
      }
      return;
    }
    if (cur && (cur.place !== place || cur.face !== fc || cur.grp !== gr || (fc < 0 && tr.startFrame - cur.start >= minFrames))) flush();
    if (!cur) cur = { grp: gr, face: fc, start: tr.startFrame, key: fc >= 0 ? tr.startFrame : tr.startFrame + Math.round(F.arriveShare * Math.min(span, flight)), end, idxs: [], offset: built ? lumps[k]!.offset : null, place };
    cur.idxs.push(...sg.idxs); cur.end = Math.max(cur.end, end);
    // 덩어리의 마지막 트랙 뒤: 옮겨 붙이는 동안은 붙는 자리를 본다
    const next = beat.segs[si + 1]; const lastOfLump = built && (!next || lumpAt(next.idxs[0]!) !== k);
    if (lastOfLump) { flush(); const l = lumps[k]!; const from = tr.startFrame + Math.round(tr.lump!.from * span); wins.push({ grp: gr, face: -1, start: from, key: from + Math.round(F.arriveShare * (tr.startFrame + span - from)), end: tr.startFrame + span, idxs: Array.from({ length: l.hi - l.lo }, (_, j) => l.lo + j), offset: null, place: -2 - k }); }
  });
  flush();
  wins.sort((a, b) => a.start - b.start);
  // 프레임이 엄격히 늘어나게 (같은 프레임에 시작하는 창은 합친다)
  const list: Win[] = [];
  for (const w of wins) { const p = list[list.length - 1]; if (p && w.start <= p.start + 1) { if (p.place === w.place && p.face === w.face && p.grp === w.grp) { p.idxs.push(...w.idxs); p.end = Math.max(p.end, w.end); } continue; } list.push(w); }
  return list;
  };
  let list: Win[] = []; for (let minFrames = Math.max(2, Math.round(F.minSeconds * fps)); ; minFrames = Math.ceil(minFrames * 1.25)) { list = windowsOf(minFrames); if (list.length <= cap || minFrames > o.frames) break; }
  if (!list.length) return null;
  if (list.length > cap) list = list.slice(0, cap);
  // 각도를 고정한 덩어리의 첫 창: 첫 부품이 날기 시작할 때 카메라가 이미 그 각도에 와 있다
  list.forEach((w, i) => { if (fixedOf(w) && (i === 0 || list[i - 1]!.grp !== w.grp)) w.key = w.start; });
  /** 창 i로 넘어가는 곳이 "각도를 고정한 덩어리의 경계"인가 (앞이나 뒤가 고정 · 덩어리가 바뀐다) — 그 사이는 부품이 날지 않는 틈에서만 옮겨 간다 */
  const hard = (i: number) => i > 0 && i < list.length && list[i]!.grp !== list[i - 1]!.grp && !!(fixedOf(list[i]!) || fixedOf(list[i - 1]!));

  // ── 상자 · 가려지지 않는 방위 ──
  const ctx = clamp(F.contextFrac * diag, F.contextMm[0], F.contextMm[1]);
  const mid: Vec3 = [(model.bounds.min[0] + model.bounds.max[0]) / 2, (model.bounds.min[1] + model.bounds.max[1]) / 2, (model.bounds.min[2] + model.bounds.max[2]) / 2];
  const halfXZ = Math.max(1, Math.hypot(model.bounds.max[0] - model.bounds.min[0], model.bounds.max[2] - model.bounds.min[2]) / 2);
  // 지금까지 쌓은 같은 구역(덩어리)의 상자: 자리 i까지 놓인 같은 구역 부품 전체의 상자 — 짓고 있는 덩어리가 화면에 다 들어오게 (F.zoneContext)
  const zonePre = new Float64Array(seq.length * 6); const zoneRun = new Map<number, Float64Array>();
  for (let i = 0; i < seq.length; i++) {
    const z = order.zone?.[i] ?? 0; let r = zoneRun.get(z); if (!r) { r = new Float64Array([Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]); zoneRun.set(z, r); }
    if (known(i)) { const at = seq[i]!.idx * 6; for (let a = 0; a < 3; a++) { r[a] = Math.min(r[a]!, wb.box[at + a]!); r[3 + a] = Math.max(r[3 + a]!, wb.box[at + 3 + a]!); } }
    zonePre.set(r, i * 6);
  }
  const boxOfWin = (w: Win): Bounds => {
    const lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity]; const off = w.offset ?? [0, 0, 0];
    for (const i of w.idxs) { if (!known(i)) continue; const at = seq[i]!.idx * 6; for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a]!, wb.box[at + a]! + off[a]!); hi[a] = Math.max(hi[a]!, wb.box[at + 3 + a]! + off[a]!); } }
    if (lo[0] === Infinity) return { min: [...model.bounds.min] as Vec3, max: [...model.bounds.max] as Vec3 };
    if (F.zoneContext.enabled && !w.offset && (order.zone?.[Math.min(...w.idxs)] ?? 0) === (order.zone?.[Math.max(...w.idxs)] ?? 0)) { // 옆자리에서 만드는 덩어리 · 구역 경계를 걸친 창은 구역 상자를 섞지 않는다
      const at = Math.max(...w.idxs) * 6; const zl: Vec3 = [Math.min(lo[0], zonePre[at]!), Math.min(lo[1], zonePre[at + 1]!), Math.min(lo[2], zonePre[at + 2]!)]; const zh: Vec3 = [Math.max(hi[0], zonePre[at + 3]!), Math.max(hi[1], zonePre[at + 4]!), Math.max(hi[2], zonePre[at + 5]!)];
      if (Math.hypot(zh[0] - zl[0], zh[1] - zl[1], zh[2] - zl[2]) <= F.zoneContext.maxFrac * diag) { lo[0] = zl[0]; lo[1] = zl[1]; lo[2] = zl[2]; hi[0] = zh[0]; hi[1] = zh[1]; hi[2] = zh[2]; }
    }
    return { min: [lo[0] - ctx, lo[1] - ctx, lo[2] - ctx], max: [hi[0] + ctx, hi[1] + ctx, hi[2] + ctx] };
  };
  const every = <T>(xs: T[], max: number) => (xs.length > max ? xs.filter((_, i) => i % Math.ceil(xs.length / max) === 0) : xs);
  const frames: number[] = []; list.forEach((w, i) => frames.push(i === 0 ? 0 : Math.max(w.key, frames[i - 1]! + 2)));
  const gapOf = (i: number) => (i + 1 < list.length ? frames[i + 1]! : beat.lastArrival + inp.endPre + inp.endTurn) - frames[i]!;
  /** 경계 i로 옮겨 가는 프레임 수: 앞 덩어리의 마지막 부품이 놓인 뒤 ~ 이 창에 자리를 잡을 때 */
  const hardTravel = (i: number) => Math.max(2, Math.min(frames[i]! - list[i - 1]!.end, frames[i]! - frames[i - 1]! - 1));
  const travelOf = (i: number) => (hard(i + 1) ? hardTravel(i + 1) : i + 1 < list.length ? Math.max(1, Math.min(Math.round(gapOf(i) * F.travelShare), gapOf(i) - 1)) : Math.max(1, inp.endTurn));
  const reachOf = (i: number) => Math.min(F.maxTurnDeg, (travelOf(i) / fps) * F.degPerSecond); // 구도 i → i + 1로 돌 수 있는 각
  /** 면이 바뀌는 구도 i로 옮겨 가는 프레임 수: 앞 구도의 마지막 부품이 놓인 뒤 ~ 이 구도의 첫 부품이 날기 전 (부품이 날지 않는 틈 — 박자가 면의 방향 차이만큼 벌려 둔다) */
  const turnFrames = (i: number) => (i > 0 ? Math.max(2, Math.min(Math.max(faceTurn, list[i]!.start - list[i - 1]!.end), frames[i]! - frames[i - 1]! - 1)) : faceTurn);
  const hero = o.endView.yawDeg; const [yawA, yawB] = G.camera.yawSweepDeg;
  // 끝 공개까지 돌아올 수 있는 띠 (뒤에서부터)
  // 띠의 가운데(bandYaw)는 다음에 꼭 가야 하는 방위: 끝 공개(영웅 방위)이거나 그 전에 오는 고정 각도 덩어리
  const band: number[] = new Array(list.length); const bandYaw: number[] = new Array(list.length);
  for (let i = list.length - 1; i >= 0; i--) { const fx = fixedOf(list[i]!); if (fx) { band[i] = 0; bandYaw[i] = fx.yawDeg; } else { const nextFx = i + 1 < list.length ? fixedOf(list[i + 1]!) : null; band[i] = Math.min(180, (i === list.length - 1 ? 0 : nextFx ? 0 : band[i + 1]!) + reachOf(i)); bandYaw[i] = i === list.length - 1 ? hero : nextFx ? nextFx.yawDeg : bandYaw[i + 1]!; } }
  const W = F.weights; const placedBefore = (w: Win) => Math.min(...w.idxs);
  // 끼우는 쪽: 먼저 놓인 꽂힌 이웃에서 멀어지는 방향 (하나로 정해질 때), 아니면 스터드 축 — 카메라가 이 쪽에 서야 끼우는 곳이 보인다 (지표 M22의 뒷면)
  const plugs = plugsOf(wb); const posOf = new Int32Array(model.instances.length).fill(-1); seq.forEach((p, i) => { posOf[p.idx] = i; });
  const sideOf = (k: number): Vec3 => { const idx = seq[k]!.idx; let code = -1; for (const [q, c] of plugs.of[idx] ?? []) { if (posOf[q]! < 0 || posOf[q]! >= k) continue; if (code < 0) code = c; else if (code !== c) { code = -2; break; } } return code >= 0 ? plugDir(code, plugs.dirs) : studAxis(model.instances[idx]!.transform) ?? [0, 1, 0]; };
  const shots: CameraShot[] = []; let prev: View | null = inp.lead?.view ?? null;
  list.forEach((w, i) => {
    const box = boxOfWin(w); const c: Vec3 = [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, (box.min[2] + box.max[2]) / 2];
    const far = 2.2 * diagOf(box); const off = w.offset ?? [0, 0, 0];
    const picked = every(w.idxs.filter(known), F.samples.points); const sides = picked.map(sideOf); const pts = picked.map((k) => { const at = seq[k]!.idx * 6; return [(wb.box[at]! + wb.box[at + 3]!) / 2 + off[0]!, (wb.box[at + 1]! + wb.box[at + 4]!) / 2 + off[1]!, (wb.box[at + 2]! + wb.box[at + 5]!) / 2 + off[2]!] as Vec3; });
    // 가리는 상자: 이미 놓인 부품 가운데 구도 근처의 것 (카메라까지의 거리 안)
    const cut = placedBefore(w); const near: number[] = [];
    for (let k = 0; k < cut; k++) { if (!known(k) || (w.place >= 0 && lumpAt(k) === w.place)) continue; const at = seq[k]!.idx * 6; let d2 = 0; for (let a = 0; a < 3; a++) { const v = Math.max(wb.box[at + a]! - c[a]!, 0, c[a]! - wb.box[at + 3 + a]!); d2 += v * v; } if (d2 <= far * far) near.push(at); }
    const walls = every(near, F.samples.boxes);
    const out = Math.hypot(c[0] - mid[0], c[2] - mid[2]); const outYaw = (Math.atan2(c[0] - mid[0], c[2] - mid[2]) * 180) / Math.PI; const outK = w.offset ? 0 : Math.min(1, out / (F.outwardAt * halfXZ));
    const target = hero + yawA + (yawB - yawA) * (list.length > 1 ? i / (list.length - 1) : 0.5);
    const reach = i === 0 ? (inp.lead ? Math.min(F.maxTurnDeg, (inp.lead.frames / fps) * F.degPerSecond) : 360) : reachOf(i - 1); const from: View | null = prev;
    let best: View | null = null, bestCost = Infinity; const fx = fixedOf(w);
    for (let step = 0; !fx && step < 360; step += F.yawStepDeg) for (const el of F.elevationsDeg) {
      // 후보 방위: 앞 구도에서 reach 안 · 끝 공개의 띠 안으로 잘라 넣는다
      let yaw = wrap(hero + step);
      if (from) { const d = wrap(yaw - from.yawDeg); if (Math.abs(d) > reach + 1e-9) continue; yaw = from.yawDeg + d; }
      const toHero = wrap(yaw - bandYaw[i]!); if (Math.abs(toHero) > band[i]! + 1e-9) continue;
      const a = (yaw * Math.PI) / 180, e = (el * Math.PI) / 180; const dir: Vec3 = [Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)];
      let hidden = 0; for (const p of pts) { const cam: Vec3 = [p[0] + dir[0] * far, p[1] + dir[1] * far, p[2] + dir[2] * far]; if (walls.some((at) => segmentHitsBox(p, cam, wb.box, at))) hidden++; }
      let away = 0; for (const d of sides) if (d[0] * dir[0] + d[1] * dir[1] + d[2] * dir[2] < F.facingCos) away++;
      const cost = W.occlusion * (pts.length ? hidden / pts.length : 0) + W.facing * (sides.length ? away / sides.length : 0) + W.outward * outK * (Math.abs(wrap(yaw - outYaw)) / 180) + W.target * (Math.abs(wrap(yaw - target)) / 180)
        + W.turn * (from ? Math.abs(wrap(yaw - from.yawDeg)) / 180 : 0) + W.raise * (Math.abs(el - F.elevationsDeg[0]!) / 90) + (from ? W.tilt * (Math.abs(el - from.elevationDeg) / 90) : 0);
      if (cost < bestCost - 1e-9) { bestCost = cost; best = { yawDeg: yaw, elevationDeg: el }; }
    }
    // 면: 그 면의 정면에서 조금 비껴 선다 (앞 구도에서 가까운 쪽으로). 윗면은 방위가 자유라 위의 후보 가운데 고른 방위 그대로, 높이만 올린다. 아랫면은 보통 구도
    const nrm = w.face >= 0 ? faces!.normal[w.face]! : null; const edge = i > 0 && w.face >= 0 && list[i - 1]!.face >= 0; // 면에서 면으로: 부품이 날지 않는 틈에 옮겨 간다
    const reachF = edge ? Math.min(FC.maxTurnDeg, (turnFrames(i) / fps) * FC.degPerSecond) : reach;
    if (fx) {
      // 고정 각도: 사용자가 정한 방위 · 높이 그대로 (가려지는 부품이 있어도 돌리지 않는다). 앞 구도와 방위가 이어지게만 편다
      best = { yawDeg: from ? fx.yawDeg + 360 * Math.round((from.yawDeg - fx.yawDeg) / 360) : fx.yawDeg, elevationDeg: fx.elevationDeg }; // 정한 방위 그대로 (앞 구도에서 가까운 쪽으로 돌게 온 바퀴만 더한다)
      if (from && hard(i)) { const need = Math.ceil(Math.max(Math.abs(best.yawDeg - from.yawDeg) / FC.degPerSecond, Math.abs(best.elevationDeg - from.elevationDeg) / FC.tiltDegPerSecond) * fps); if (need > hardTravel(i)) GP!.short?.(w.grp, need + (frames[i]! - w.start)); }
    }
    else if (nrm && nrm[1] > 0.7) best = { yawDeg: best?.yawDeg ?? (from ? from.yawDeg + clamp(wrap(hero - from.yawDeg), -reachF, reachF) : hero), elevationDeg: FC.topElevationDeg };
    else if (nrm && Math.abs(nrm[1]) <= 0.7) {
      const front = (Math.atan2(nrm[0], nrm[2]) * 180) / Math.PI; const ref = from?.yawDeg ?? hero;
      const off = Math.abs(wrap(front + FC.yawOffsetDeg - ref)) <= Math.abs(wrap(front - FC.yawOffsetDeg - ref)) ? FC.yawOffsetDeg : -FC.yawOffsetDeg;
      let yaw = ref + wrap(front + off - ref); if (from) yaw = from.yawDeg + clamp(yaw - from.yawDeg, -reachF, reachF);
      best = { yawDeg: yaw, elevationDeg: clamp((Math.asin(clamp(nrm[1], -1, 1)) * 180) / Math.PI, FC.sideElevationDeg, FC.topElevationDeg) }; // 기울어진 면(지붕)은 면이 올려다보는 만큼 위에서
    }
    // 후보가 하나도 안 남으면(띠가 좁다): 앞 구도에서 영웅 방위 쪽으로 돌 수 있는 만큼
    if (!best) { const base = from ?? inp.first ?? { yawDeg: hero, elevationDeg: F.elevationsDeg[0]! }; const d = wrap(bandYaw[i]! - base.yawDeg); best = { yawDeg: base.yawDeg + clamp(d, -reach, reach), elevationDeg: base.elevationDeg }; }
    // 높이도 옮겨 갈 시간 안에서만
    if (from && !fx) { const lim = edge ? (turnFrames(i) / fps) * FC.tiltDegPerSecond : ((i === 0 ? inp.lead!.frames : travelOf(i - 1)) / fps) * F.tiltDegPerSecond; best = { yawDeg: best.yawDeg, elevationDeg: from.elevationDeg + clamp(best.elevationDeg - from.elevationDeg, -lim, lim) }; }
    prev = best;
    shots.push({ frame: frames[i]!, box, yawDeg: best.yawDeg, elevationDeg: best.elevationDeg, fill: inp.fill, driftDeg: 0, travelFrames: travelOf(i) });
  });
  // 큰 변화는 더 오래 걸려 옮겨 간다 (화면이 휙 바뀌지 않게 — 지표 M11이 보는 방위 · 보는 점 · 거리의 변화 속도를 gentle 배의 여유로 지킨다. 창 사이 시간이 모자라면 있는 만큼)
  const M = F.gentle; const zoomLimit = M.distRatio / M.zoomMargin; const centre = (b: Bounds): Vec3 => [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];
  for (let i = 1; i < shots.length; i++) {
    const a = shots[i - 1]!, b = shots[i]!; const ca = centre(a.box), cb = centre(b.box);
    // 방위 · 보는 점: 창 사이 시간이 모자라면 구도가 조금 늦게 도착한다 (maxLagSeconds까지) — 부품이 나는 동안 화면이 휙 바뀌는 것보다 낫다 (2026-12-25). 면에서 면으로는 아래의 틈에서 옮긴다
    const need = M.windowFrames * M.margin * Math.max(Math.abs(wrap(b.yawDeg - a.yawDeg)) / M.yawDeg, Math.hypot(cb[0] - ca[0], cb[1] - ca[1], cb[2] - ca[2]) / (M.targetFrac * diag));
    if (Math.ceil(need) > gapOf(i - 1) - 1 && list[i] && !hard(i) && !(list[i]!.face >= 0 && list[i - 1]!.face >= 0)) {
      const late = Math.min((i + 1 < list.length ? frames[i + 1]! : beat.lastArrival) - 2, frames[i]! + Math.round(F.maxLagSeconds * fps), a.frame + Math.ceil(need) + 1);
      if (late > frames[i]!) { frames[i] = late; b.frame = late; }
    }
    // 거리(확대 · 축소): 드는 시간만큼 옮겨 가는 시간을 늘리고, 그래도 모자란 만큼은 늦게 도착하는 대신 아래에서 상자를 넓힌다 (끼우는 순간을 놓치지 않게)
    const zoom = zoomNeed(a, b);
    a.travelFrames = Math.max(1, Math.min(Math.max(a.travelFrames ?? 1, Math.ceil(need), zoom), gapOf(i - 1) - 1));
    // 면이 바뀌는 구도는 부품이 날지 않는 틈(face.turnSeconds) 안에서만 옮겨 간다 — 앞 면의 마지막 부품이 놓이는 것을 끝까지 본다
    if (list[i] && list[i]!.face >= 0 && list[i - 1]!.face >= 0) a.travelFrames = turnFrames(i);
    if (hard(i)) a.travelFrames = hardTravel(i); // 각도를 고정한 덩어리의 경계: 앞 덩어리의 마지막 부품이 놓인 뒤에만 옮겨 간다
  }
  // 확대 폭을 옮겨 갈 시간에 맞춘다: 짧은 창의 작은 상자로 바짝 다가갔다가 곧 물러나면 부품이 나는 동안 화면이 숨 쉬듯 커졌다 작아진다 (지표 M11의 거리 — 2026-12-25 재 본 값: 48프레임에 거리 1.7배 → 15프레임에 31%).
  // 이웃 구도와의 크기 비가 그 사이 시간에 부드럽게 바꿀 수 있는 배율을 넘으면 작은 쪽 상자를 가운데에서 그만큼 넓힌다 (덜 다가간다 — 놓이는 부품은 그대로 화면 가운데). 부품이 날지 않는 틈에서 옮기는 경계(면에서 면 · 각도 고정 덩어리)는 빼고
  {
    const grow = shots.map(() => 0); const size = (i: number, r: number) => shotSize(shots[i]!.box, shots[i]!.yawDeg, shots[i]!.elevationDeg, r);
    const soft = (i: number) => !hard(i) && !(list[i] && list[i - 1] && list[i]!.face >= 0 && list[i - 1]!.face >= 0); // 구도 i - 1 → i
    for (let pass = 0; pass < 4; pass++) {
      let changed = false;
      const raise = (i: number, from: number, T: number, out: boolean) => { for (const r of SHOT_RATIOS) { const lim = grow[from]! + Math.log(size(from, r) / size(i, r)) - zoomAllow(T, out, M.windowFrames, zoomLimit); if (lim > grow[i]! + 1e-9) { grow[i] = lim; changed = true; } } };
      for (let i = 1; i < shots.length; i++) if (soft(i)) raise(i, i - 1, shots[i - 1]!.travelFrames ?? 1, false); // 앞 구도에서 다가오는 길
      for (let i = shots.length - 2; i >= 0; i--) if (soft(i + 1)) raise(i, i + 1, shots[i]!.travelFrames ?? 1, true); // 다음 구도로 물러나는 길
      if (!changed) break;
    }
    shots.forEach((s, i) => { if (grow[i]! <= 1e-9) return; const k = Math.exp(grow[i]!); const c = centre(s.box); s.box = { min: [c[0] - ((c[0] - s.box.min[0]) * k), c[1] - ((c[1] - s.box.min[1]) * k), c[2] - ((c[2] - s.box.min[2]) * k)], max: [c[0] + ((s.box.max[0] - c[0]) * k), c[1] + ((s.box.max[1] - c[1]) * k), c[2] + ((s.box.max[2] - c[2]) * k)] }; });
  }
  // 거리를 한결같게 (2026-12-25 주인: "왜 자꾸 중간중간마다 초점이 풀림"): 구도마다 상자 크기가 달라 카메라가 2초마다 당겼다 빠졌다 했다.
  // 구도 크기를 상위 steadyShare 자리의 크기에 맞춘다 (큰 구도는 steadyShrinkMin배까지만 좁힌다 — 놓이는 부품이 잘리지 않게). 고정 각도 덩어리도 상자만 바뀐다
  {
    // 거리는 재생 때와 같은 맞춤(fitToBox, 세로 화면)으로 잰다 — 상자를 가운데에서 k배 넓히면 거리도 k배가 된다
    const sizes = shots.map((s) => { const p = fitToBox(s.box, viewDir(s.yawDeg, s.elevationDeg), G.camera.zone.view.fovDeg, '9:16', { fill: s.fill, region: ATPL_CONFIG.region916 }).pose; return Math.hypot(p.position[0] - p.target[0], p.position[1] - p.target[1], p.position[2] - p.target[2]); });
    const sorted = [...sizes].sort((a, b) => a - b); const target = sorted[Math.min(sorted.length - 1, Math.floor(F.steadyShare * sorted.length))] ?? 0;
    shots.forEach((s, i) => { const k = Math.max(F.steadyShrinkMin, target / sizes[i]!); if (!(Math.abs(k - 1) > 1e-6)) return; const c = centre(s.box); s.box = { min: [c[0] - (c[0] - s.box.min[0]) * k, c[1] - (c[1] - s.box.min[1]) * k, c[2] - (c[2] - s.box.min[2]) * k], max: [c[0] + (s.box.max[0] - c[0]) * k, c[1] + (s.box.max[1] - c[1]) * k, c[2] + (s.box.max[2] - c[2]) * k] }; });
  }
  const heldOf = (i: number) => Math.max(0, gapOf(i) - (shots[i]!.travelFrames ?? 1));
  // 같은 구도에 머무는 동안 다음 방위 쪽으로 천천히 흐른다
  shots.forEach((s, i) => { const n = shots[i + 1]; const hold = heldOf(i) / fps; const to = n ? wrap(n.yawDeg - s.yawDeg) : wrap(hero - s.yawDeg); s.driftDeg = list[i] && (list[i]!.face >= 0 || fixedOf(list[i]!)) ? 0 : Math.sign(to) * Math.min(Math.abs(to) / 2, F.driftMaxDeg, hold * F.driftDegPerSecond); });
  // 마지막 구도가 영웅 방위에서 멀면(면을 따라 돌았다) 머무는 동안 영웅 방위 쪽으로 천천히 돈다 — 끝 공개가 급하게 돌지 않게 (지표 M8)
  { const li = shots.length - 1; const s = shots[li]!; const need = wrap(hero - s.yawDeg); const lim = reachOf(li); if (Math.abs(need) > lim && !(list[li] && fixedOf(list[li]!))) s.driftDeg = Math.sign(need) * Math.min(Math.abs(need) - lim, (heldOf(li) / fps) * FC.driftDegPerSecond); }
  const last = shots[shots.length - 1]!; const wideFrame = Math.min(o.frames - 1, beat.lastArrival + inp.endPre + inp.endTurn);
  const endYaw = last.yawDeg + (last.driftDeg ?? 0) + wrap(hero - (last.yawDeg + (last.driftDeg ?? 0)));
  shots.push({ frame: wideFrame, box: { min: [...model.bounds.min] as Vec3, max: [...model.bounds.max] as Vec3 }, yawDeg: endYaw, elevationDeg: o.endView.elevationDeg, fill: o.endView.fill, driftDeg: 0, travelFrames: 1 });
  const clean: CameraShot[] = [];
  for (const s of shots) { const p = clean[clean.length - 1]; if (p && s.frame <= p.frame) { clean[clean.length - 1] = { ...s, frame: p.frame }; continue; } clean.push(s); }
  clean.forEach((s, i) => { const n = clean[i + 1]; if (n) s.travelFrames = Math.max(1, Math.min(s.travelFrames ?? 1, n.frame - s.frame - 1)); });
  return clean;
}
