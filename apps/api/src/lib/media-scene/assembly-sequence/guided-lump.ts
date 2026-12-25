// 덩어리 붙이기 (설계 H9 · 3.6, 주인 결정 2026-12-24): 큰 서브 조립을 옆자리(바닥)에서 부품 단위로 만든 뒤 통째로 옮겨 눌러 끼운다.
// 여기서는 "어느 서브 조립을 어디에서 만들어 어떤 길로 가져오는가"만 정한다 — 박자는 guided-beat, 화면은 guided-camera, 움직임은 evaluate(AnimationTrack.lump). 순수 · 결정적. 숫자는 GUIDED_CONFIG.lump (TBD)
//  - 대상: 놓는 순서에서 한 번에 이어지는 서브 조립 배치 · 부품 minParts개 이상이고 모델의 maxShare 이하 · 이미 놓인 부품에 닿는 것(따로 선 소품은 제자리) · 부품의 axisShare 이상이 같은 스터드 축
//  - 길: 옆자리 → (거쳐 가는 점) → 자리 위 pressMm → 축을 따라 누르기. 이미 놓인 부품이나 바닥을 지나면 그 길은 버린다. 다 막히면 제자리에서 조립
//  - 똑같은 복사본은 하나라도 안 되면 모두 제자리
import { APPROACH_CONFIG } from '../../media-approach-config';
import { ASM_INVARIANTS } from '../../media-assembly-invariants-config';
import { GUIDED_CONFIG as G } from '../../media-assembly-guided-config';
import { restExcess, worldBoxesOf, type WorldBoxes } from '../approach';
import type { ModelInfo } from '../evaluate';
import type { Bounds, Vec3 } from '../schema';
import { activeFaces, type GuidedOrder } from './guided-order';
import { studAxis } from './seat';
import { copyPlacements, diagOf } from './sequential';
import type { SequenceInput } from './types';

export type PlannedLump = {
  /** 순서(order.seq)의 [lo, hi) */ lo: number; hi: number;
  /** 옆자리 · 거쳐 가는 점들(마지막 = 누르기 시작) — 모두 제자리에서 본 오프셋 */ offset: Vec3; via: Vec3[];
  /** 제자리의 덩어리 상자 */ box: Bounds;
};

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];

const cache = new WeakMap<ModelInfo, Map<string, { order: GuidedOrder; lumps: PlannedLump[] }>>();

/** 덩어리로 만들 서브 조립을 고르고, 덩어리 안의 순서를 책상 위에서 쌓을 수 있게 다시 고른 order를 낸다. 덩어리가 없으면 order 그대로 */
export function planLumps(o: SequenceInput, order: GuidedOrder, viewYawAt: (seqIndex: number) => number): { order: GuidedOrder; lumps: PlannedLump[] } {
  // 계획이 읽는 방위(서브 조립마다 첫 부품 자리의 것)를 그대로 키에 넣는다 — 이어진 중복을 지우면 경계만 다른 두 방위가 같은 키가 된다
  const seen = new Set<number>(); const yaws: number[] = [];
  order.seq.forEach((p, i) => { const s = p.inst.submodel; if (s != null && !seen.has(s)) { seen.add(s); yaws.push(viewYawAt(i)); } });
  const key = JSON.stringify([order.seq.map((p) => p.idx), yaws]);
  let byKey = cache.get(o.model); if (!byKey) cache.set(o.model, (byKey = new Map()));
  let hit = byKey.get(key); if (!hit) byKey.set(key, (hit = plan(o.model, order, viewYawAt)));
  return hit;
}

function plan(model: ModelInfo, order: GuidedOrder, viewYawAt: (seqIndex: number) => number): { order: GuidedOrder; lumps: PlannedLump[] } {
  const C = G.lump; const w = worldBoxesOf(model); const graph = order.graph; const seq = order.seq; const N = seq.length;
  const none = { order, lumps: [] };
  if (!w || !graph) return none;
  const at = new Map<number, number[]>();
  seq.forEach((p, i) => { const s = p.inst.submodel; if (s != null) (at.get(s) ?? at.set(s, []).get(s)!).push(i); });
  const rank = new Int32Array(model.instances.length).fill(N); seq.forEach((p, i) => { rank[p.idx] = i; });
  const placedGrid = gridOf(w);
  const copies = copyPlacements(model);
  const found: { sub: number; lump: PlannedLump; members: number[] }[] = []; const failed = new Set<number>();
  const faces = activeFaces(model);
  for (const [sub, list] of at) {
    // 면이 든 서브 조립은 옆에서 만들어 붙이지 않는다 (2026-12-25 주인 결정 — 판 먼저, 위의 것은 제자리에서 하나씩. 복사본을 옆에서 만드는 규칙보다 이것이 앞선다)
    if (faces && list.some((i) => faces.of[seq[i]!.idx]! >= 0)) { failed.add(sub); continue; }
    // 순서에서 처음 이어지는 구간 (겉 타일을 떼어 나중에 놓는 서브 조립은 그 앞부분만 덩어리 — guided-order의 겉 타일 떼기)
    if (list.length > C.maxShare * N) continue; let n = 1; while (n < list.length && list[n] === list[0]! + n) n++;
    if (n < C.minParts) { if (list.length >= C.minParts) failed.add(sub); continue; }
    const lump = list[n - 1]! - list[0]! === n - 1 ? place(model, w, graph.adj, placedGrid, rank, seq.slice(list[0]!, list[0]! + n).map((p) => p.idx), list[0]!, viewYawAt(list[0]!)) : null;
    if (lump) found.push({ sub, lump: lump.lump, members: lump.members }); else failed.add(sub);
  }
  // 똑같은 복사본은 전부 같은 방식 (주인 결정): 하나라도 제자리면 모두 제자리
  const badGroups = new Set([...failed].map((s) => copies.get(s)).filter((g): g is number => g !== undefined));
  const kept = found.filter((f) => !badGroups.has(copies.get(f.sub) ?? -1)).sort((a, b) => a.lump.lo - b.lump.lo);
  if (!kept.length) return none;
  const nextSeq = [...seq]; const nextUnit = [...order.unit];
  for (const f of kept) f.members.forEach((idx, k) => { const from = rank[idx]!; nextSeq[f.lump.lo + k] = seq[from]!; nextUnit[f.lump.lo + k] = order.unit[from]!; });
  nextUnit.sort((a, b) => a - b); // 단위 번호는 이어진 구간이라 자리 순서를 지킨다
  return { order: { ...order, seq: nextSeq, unit: nextUnit }, lumps: kept.map((f) => f.lump) };
}

/** 서브 조립 하나: 조건을 보고 옆자리와 길을 정한다. members = 책상 위에서 쌓는 순서 */
function place(model: ModelInfo, w: WorldBoxes, adj: readonly number[][], grid: Grid, rank: Int32Array, subset: readonly number[], lo: number, viewYaw: number): { lump: PlannedLump; members: number[] } | null {
  const C = G.lump; const n = subset.length;
  if (subset.some((k) => Number.isNaN(w.box[k * 6]!))) return null;
  const placed = (q: number) => rank[q]! < lo;
  if (!subset.some((k) => adj[k]!.some(placed))) return null; // 아무것에도 붙지 않는 것은 따로 선 소품 — 제자리에서
  // 끼우는 축: 가장 많은 부품의 스터드 축
  const axes = subset.map((k) => studAxis(model.instances[k]!.transform));
  let axis: Vec3 | null = null, votes = 0;
  for (const a of axes) { if (!a) continue; const v = axes.filter((b) => b && a[0] * b[0] + a[1] * b[1] + a[2] * b[2] > 0.99).length; if (v > votes) { votes = v; axis = a; } }
  if (!axis || votes < C.axisShare * n) return null;
  const box: Bounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  for (const k of subset) for (let a = 0; a < 3; a++) { box.min[a] = Math.min(box.min[a]!, w.box[k * 6 + a]!); box.max[a] = Math.max(box.max[a]!, w.box[k * 6 + 3 + a]!); }
  // 책상 위에서 쌓는 순서: 바닥에 놓이거나 이미 놓은 제 부품에 닿는 것부터 (그런 것이 없으면 원래 순서의 다음 것)
  const members: number[] = []; const done = new Set<number>(); const left = [...subset];
  while (left.length) {
    const i = Math.max(0, left.findIndex((k) => w.box[k * 6 + 1]! <= box.min[1] + G.support.toleranceMm || adj[k]!.some((q) => done.has(q))));
    const k = left.splice(i, 1)[0]!; members.push(k); done.add(k);
  }
  const floorY = model.bounds.min[1]; const limit = ASM_INVARIANTS.penetration.overlapFrac;
  /** 덩어리(ks)가 path를 따라 옮겨 갈 때 이미 놓인 부품이나 바닥을 지나는가 */
  const blocked = (ks: readonly number[], path: readonly Vec3[]): boolean => {
    for (let s = 0; s + 1 < path.length; s++) {
      const a = path[s]!, b = path[s + 1]!; const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / C.sampleMm));
      for (let i = 0; i <= steps; i++) {
        const off = add(a, mul([b[0] - a[0], b[1] - a[1], b[2] - a[2]], i / steps));
        for (const k of ks) {
          if (w.shr[k * 6 + 1]! + off[1] < floorY - APPROACH_CONFIG.shrinkMm) return true;
          if (grid.some(w, k, off, (q) => placed(q) && restExcess(w, k, q, off) > limit)) return true;
        }
      }
    }
    return false;
  };
  const press = C.pressMm.find((h) => !blocked(members, [mul(axis!, h), [0, 0, 0]]));
  if (press === undefined) return null;
  const hover = mul(axis, press);
  const reach = APPROACH_CONFIG.reach; const maxDist = reach.maxDiagFrac * diagOf(model.bounds);
  for (const delta of C.yawDeg) {
    const yaw = ((viewYaw + delta) * Math.PI) / 180; const dir = [Math.sin(yaw), Math.cos(yaw)];
    // 모델 바깥 상자와 gapMm 떨어지는 가장 가까운 거리
    let dist = Infinity;
    [0, 2].forEach((a, j) => { const d = dir[j]!; if (Math.abs(d) < 1e-6) return; dist = Math.min(dist, d > 0 ? (model.bounds.max[a]! + C.gapMm - box.min[a]!) / d : (box.max[a]! - model.bounds.min[a]! + C.gapMm) / -d); });
    const offset: Vec3 = [dir[0]! * Math.max(0, dist), floorY - box.min[1], dir[1]! * Math.max(0, dist)];
    // 옆자리에서 부품이 날아오는 길(제 축)도 모델을 지나지 않게
    const flights = members.every((k) => {
      const a = studAxis(model.instances[k]!.transform) ?? axis!; const size = Math.hypot(w.box[k * 6 + 3]! - w.box[k * 6]!, w.box[k * 6 + 4]! - w.box[k * 6 + 1]!, w.box[k * 6 + 5]! - w.box[k * 6 + 2]!);
      const far = Math.min(maxDist, Math.max(reach.minMm, G.reach.individual * size));
      return !blocked([k], [add(offset, mul(a, far)), offset]);
    });
    if (!flights) continue;
    for (const rise of C.riseMm) {
      const up: Vec3 = [hover[0], hover[1] + rise, hover[2]]; const via = rise ? [up, hover] : [hover];
      if (!blocked(members, [offset, ...via])) return { lump: { lo, hi: lo + n, offset, via, box }, members };
    }
    // 모델 꼭대기를 넘는 길: 똑바로 올라가서 자리 위로 간 뒤 내려온다
    const top = Math.max(hover[1], model.bounds.max[1] + C.gapMm - box.min[1]);
    const via: Vec3[] = [[offset[0], top, offset[2]], [hover[0], top, hover[2]], hover];
    if (!blocked(members, [offset, ...via])) return { lump: { lo, hi: lo + n, offset, via, box }, members };
  }
  return null;
}

type Grid = { /** k를 off만큼 옮긴 상자와 가까운 부품에 fn이 참인 것이 있는가 */ some: (w: WorldBoxes, k: number, off: Vec3, fn: (q: number) => boolean) => boolean };
function gridOf(w: WorldBoxes): Grid {
  const cell = APPROACH_CONFIG.grid.cellMm; const map = new Map<number, number[]>(); const big: number[] = [];
  const key = (x: number, y: number, z: number) => ((x + 4096) * 8192 + (y + 4096)) * 8192 + (z + 4096);
  const range = (k: number, a: number, off: number) => [Math.floor((w.shr[k * 6 + a]! + off) / cell), Math.floor((w.shr[k * 6 + 3 + a]! + off) / cell)] as const;
  for (let i = 0; i < w.n; i++) {
    if (Number.isNaN(w.shr[i * 6]!)) continue;
    const [x0, x1] = range(i, 0, 0), [y0, y1] = range(i, 1, 0), [z0, z1] = range(i, 2, 0);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1) > APPROACH_CONFIG.grid.maxCellsPerBox) { big.push(i); continue; }
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) { const k = key(x, y, z); const l = map.get(k); if (l) l.push(i); else map.set(k, [i]); }
  }
  return {
    some: (_, k, off, fn) => {
      if (big.some((q) => q !== k && fn(q))) return true;
      const [x0, x1] = range(k, 0, off[0]), [y0, y1] = range(k, 1, off[1]), [z0, z1] = range(k, 2, off[2]);
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (const q of map.get(key(x, y, z)) ?? []) if (q !== k && fn(q)) return true;
      return false;
    },
  };
}
