// Guided의 순서 (설계서 H1 · H2): 단계 → 서브모델 → 구조(아래에서 위 · 안에서 밖)의 기본 순서(sequential의 orderParts)를 지키되, 새로 놓이는 부품은 이미 놓인 부품이나 바닥에 닿아 있게 다시 고른다
// (받침 없는 부품 금지). 닿음 = connections.json의 연결(model.links) ∪ 부품 상자(바깥 상자)가 support.toleranceMm 안으로 맞닿은 것. 순수 · 결정적.
//
// 방법: 우선순위가 기본 순서의 번호인 최소 힙. 바닥에 닿은 부품(과 연결로 이어진 이웃)이 "놓을 수 있는 부품"이고, 놓을 때마다 그 이웃이 놓을 수 있게 된다.
// 기본 순서가 이미 받침을 지키고 있으면 결과가 기본 순서 그대로다 — 받침이 아직 없는 부품(뒤 단계의 부품이 받치는 것)만 받치는 부품 바로 뒤로 미뤄진다. 이웃이 하나도 없는 부품(받침을 알 수 없는 것)은 기본 순서의 자리에서 "받침 없음"으로 센다.
//
// 보이는 조립 (asm-r1, GUIDED_CONFIG.visible): 겉(벽 · 뚜껑)이 먼저 서고 안이 나중에 채워지지 않게 해요. 구역이 둘 이상이거나 똑같은 서브 조립이 있는 모델(zoneOrder)에서:
//  - 가림 표(shadeTable): 부품마다 윗면 가운데에서 8방위로 비스듬히(30도) 올려 그은 선을 막는 부품들 + 바로 위를 덮는 부품들(roofs).
//  - 구덩이 금지: 놓으면 "아직 안 놓인 부품"의 열린 방위가 minOpen(6) 아래로 내려가거나 바로 위가 덮이는 부품은 미뤄요. 받침 때문에 다른 길이 없을 때만 놓고 pitted로 세요.
//  - 블록(파일의 서브 조립 · 단계)은 더는 "무조건 끝까지"가 아니에요: 똑같은 서브 조립 한 벌(늘 통째 · 같은 차례)과 덩어리로 붙일 크기의 서브 조립만 통째로, 나머지는 구덩이를 만드는 부품에서 끊고 다른 블록으로 가요.
//  - 블록 고르기 = 묻는 값이 가장 작은 것 → 지금 구역 → 앞 구역 → 뒤 구역. 그래서 구역 차례(설명서 차례)를 건너 안쪽 블록부터 갈 수 있어요.
//  - 구역이 하나인 모델은 예전 힙 순서가 구덩이를 만들 때만(pitEvents > 0) 같은 규칙으로 다시 골라요.
// 구역표(assemblyZones)는 이 순서를 이어진 조각으로 잘라 만들고, 그 순서를 zones.plan에 담아 줘요 — guidedOrder(model, zones)는 기본 설정이면 그것을 그대로 돌려줘요.
import { APPROACH_CONFIG } from '../../media-approach-config';
import { GUIDED_CONFIG as G } from '../../media-assembly-guided-config';
import { blocksPath, plugDir, plugsOf, worldBoxesOf } from '../approach';
import { enclosureOf } from '../enclosure';
import { insideBand, occlusionOf } from '../occlusion';
import type { ModelInfo } from '../evaluate';
import { studAxis } from './seat';
import { copyPlacements, makePartList, orderParts, partKind, SPATIAL_ORDER, type Part } from './sequential';
import type { SequenceSource } from './types';
import type { AssemblyZones } from './zones';

/** shades[i] = [q, 방위 비트] 목록: i가 놓이면 부품 q의 그 방위(윗면 가운데에서 비스듬히 위로 그은 선)가 막혀요 */
export type ShadeTable = { shades: [number, number][][]; azimuths: number; /** roofs[i] = i가 바로 위(윗면 가운데에서 곧게 위)를 덮는 부품들 */ roofs: number[][] };
const shadeCache = new WeakMap<ModelInfo, ShadeTable | null>();
const POP = Uint8Array.from({ length: 256 }, (_, v) => { let c = 0; for (let b = v; b; b >>= 1) c += b & 1; return c; });
/** 막힌 방위 비트 → 열린 방위 수 */
export const openCount = (mask: number, azimuths: number = G.visible.azimuths): number => azimuths - POP[mask & 255]!;

/**
 * 보이는 조립의 표 (GUIDED_CONFIG.visible): 부품 q의 윗면 가운데에서 방위마다 높이각 elevationDeg로 그은 선을 막는 부품들. 상자를 모르면 null.
 * 선은 q의 윗면 위에서 시작해 위로만 가므로 "i가 q를 가린다 ⇒ i의 꼭대기가 q의 꼭대기보다 높다" — 서로 가리는 고리가 없어요 (낮은 것부터 놓으면 아무도 안 가려요)
 */
export function shadeTable(model: ModelInfo): ShadeTable | null {
  if (shadeCache.has(model)) return shadeCache.get(model)!;
  const w = worldBoxesOf(model); let out: ShadeTable | null = null;
  if (w) {
    const V = G.visible; const n = w.n; const box = w.box; const A = Math.min(8, V.azimuths); const e = (V.elevationDeg * Math.PI) / 180; const ce = Math.cos(e), se = Math.sin(e); const s = V.shrinkMm;
    const topY = model.bounds.max[1]; const cell = V.cellMm; const grid = new Map<number, number[]>();
    const cl = (v: number) => Math.max(-32767, Math.min(32767, Math.floor(v / cell))); const key = (x: number, z: number) => (x + 32768) * 65536 + (z + 32768);
    for (let i = 0; i < n; i++) { const o = i * 6; if (Number.isNaN(box[o]!)) continue; for (let x = cl(box[o]!); x <= cl(box[o + 3]!); x++) for (let z = cl(box[o + 2]!); z <= cl(box[o + 5]!); z++) { const k = key(x, z); const l = grid.get(k); if (l) l.push(i); else grid.set(k, [i]); } }
    const dirs = Array.from({ length: A }, (_, a) => [Math.cos((2 * Math.PI * a) / A) * ce, se, Math.sin((2 * Math.PI * a) / A) * ce] as const);
    const shades: [number, number][][] = Array.from({ length: n }, () => []); const roofs: number[][] = Array.from({ length: n }, () => []); const seen = new Int32Array(n).fill(-1); let stamp = 0; const hits = new Map<number, number>();
    for (let q = 0; q < n; q++) {
      const o = q * 6; if (Number.isNaN(box[o]!)) continue;
      const org = [(box[o]! + box[o + 3]!) / 2, box[o + 4]! + V.liftMm, (box[o + 2]! + box[o + 5]!) / 2]; const tMax = (topY - org[1]!) / se; if (tMax <= 0) continue;
      hits.clear();
      for (const i of grid.get(key(cl(org[0]!), cl(org[2]!))) ?? []) { const p = i * 6; if (i !== q && box[p + 4]! - s > org[1]! && box[p]! + s < org[0]! && box[p + 3]! - s > org[0]! && box[p + 2]! + s < org[2]! && box[p + 5]! - s > org[2]!) roofs[i]!.push(q); }
      for (let a = 0; a < A; a++) {
        const d = dirs[a]!; stamp++; const ex = org[0]! + d[0] * tMax, ez = org[2]! + d[2] * tMax;
        for (let x = cl(Math.min(org[0]!, ex)); x <= cl(Math.max(org[0]!, ex)); x++) for (let z = cl(Math.min(org[2]!, ez)); z <= cl(Math.max(org[2]!, ez)); z++) for (const i of grid.get(key(x, z)) ?? []) {
          if (i === q || seen[i] === stamp) continue; seen[i] = stamp; const p = i * 6;
          if (box[p + 4]! - s <= org[1]!) continue; // 꼭대기가 더 낮은 부품은 못 가려요
          let t0 = 0, t1 = tMax, hit = true;
          for (let k = 0; k < 3 && hit; k++) {
            const lo = box[p + k]! + s, hi = box[p + 3 + k]! - s; if (lo >= hi) { hit = false; break; }
            if (Math.abs(d[k]!) < 1e-9) { if (org[k]! <= lo || org[k]! >= hi) hit = false; continue; }
            let ta = (lo - org[k]!) / d[k]!, tb = (hi - org[k]!) / d[k]!; if (ta > tb) { const v = ta; ta = tb; tb = v; }
            if (ta > t0) t0 = ta; if (tb < t1) t1 = tb; if (t0 >= t1) hit = false;
          }
          if (hit) hits.set(i, (hits.get(i) ?? 0) | (1 << a));
        }
      }
      for (const [i, mask] of [...hits].sort((x, y) => x[0] - y[0])) shades[i]!.push([q, mask]);
    }
    out = { shades, azimuths: A, roofs };
  }
  shadeCache.set(model, out); return out;
}

export type SupportGraph = { adj: number[][]; floor: Uint8Array; source: 'links+boxes' | 'boxes' | 'links' };

/** 부품(model.instances의 칸)마다 닿은 부품 목록과 바닥에 닿았는지. 상자도 연결도 모르면 null */
export function supportGraph(model: ModelInfo, tol: number = G.support.toleranceMm): SupportGraph | null {
  const n = model.instances.length; const w = worldBoxesOf(model); const links = model.links ?? [];
  if (!w && !links.length) return null;
  const adjSet: Set<number>[] = Array.from({ length: n }, () => new Set<number>()); const floor = new Uint8Array(n);
  if (w) {
    const b = w.box; const floorY = model.bounds.min[1];
    const cell = 32; const grid = new Map<number, number[]>(); const big: number[] = []; const known: number[] = [];
    const key = (x: number, y: number, z: number) => ((x + 4096) * 8192 + (y + 4096)) * 8192 + (z + 4096);
    const cl = (v: number) => Math.max(-4095, Math.min(4095, Math.floor(v / cell)));
    for (let i = 0; i < n; i++) {
      const o = i * 6; if (Number.isNaN(b[o]!)) continue; known.push(i);
      if (b[o + 1]! <= floorY + tol) floor[i] = 1;
      const x0 = cl(b[o]! - tol), x1 = cl(b[o + 3]! + tol), y0 = cl(b[o + 1]! - tol), y1 = cl(b[o + 4]! + tol), z0 = cl(b[o + 2]! - tol), z1 = cl(b[o + 5]! + tol);
      if ((x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1) > 512) { big.push(i); continue; }
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) { const k = key(x, y, z); const l = grid.get(k); if (l) l.push(i); else grid.set(k, [i]); }
    }
    const touches = (i: number, j: number) => { const p = i * 6, q = j * 6; return b[p]! - tol <= b[q + 3]! && b[p + 3]! + tol >= b[q]! && b[p + 1]! - tol <= b[q + 4]! && b[p + 4]! + tol >= b[q + 1]! && b[p + 2]! - tol <= b[q + 5]! && b[p + 5]! + tol >= b[q + 2]!; };
    const link = (i: number, j: number) => { adjSet[i]!.add(j); adjSet[j]!.add(i); };
    const stamp = new Int32Array(n).fill(-1);
    for (const i of known) {
      const o = i * 6;
      if (big.includes(i)) { for (const j of known) if (j !== i && touches(i, j)) link(i, j); continue; }
      for (const j of big) if (touches(i, j)) link(i, j);
      const x0 = cl(b[o]! - tol), x1 = cl(b[o + 3]! + tol), y0 = cl(b[o + 1]! - tol), y1 = cl(b[o + 4]! + tol), z0 = cl(b[o + 2]! - tol), z1 = cl(b[o + 5]! + tol);
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (const j of grid.get(key(x, y, z)) ?? []) {
        if (j <= i || stamp[j] === i) continue; stamp[j] = i; if (touches(i, j)) link(i, j);
      }
    }
  }
  if (links.length) { const at = new Map(model.instances.map((i, k) => [i.id, k] as const)); for (const l of links) { const a = at.get(l.a), c = at.get(l.b); if (a !== undefined && c !== undefined && a !== c) { adjSet[a]!.add(c); adjSet[c]!.add(a); } } }
  return { adj: adjSet.map((s) => [...s].sort((x, y) => x - y)), floor, source: w && links.length ? 'links+boxes' : w ? 'boxes' : 'links' };
}

/** 작은 값이 먼저 나오는 힙 (정수 우선순위) */
class MinHeap {
  private a: number[] = [];
  get size() { return this.a.length; }
  push(v: number) { const a = this.a; a.push(v); let i = a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (a[p]! <= a[i]!) break; [a[p], a[i]] = [a[i]!, a[p]!]; i = p; } }
  pop(): number { const a = this.a; const top = a[0]!; const last = a.pop()!; if (a.length) { a[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < a.length && a[l]! < a[m]!) m = l; if (r < a.length && a[r]! < a[m]!) m = r; if (m === i) break; [a[m], a[i]] = [a[i]!, a[m]!]; i = m; } } return top; }
}

export type GuidedOrder = {
  /** 꽂힘 순서를 지키지 못하고 놓은 부품 수 (서로 물린 순서 — 그 부품은 제자리에 나타나요) */ jammed?: number;
  /** 놓는 순서 */ seq: Part[]; /** 기본 순서의 단위(단계 · 서브모델 · 부품 하나) 번호 — seq와 같은 칸 */ unit: number[]; source: SequenceSource;
  /** 받침이 없는 채로 놓이는 부품 수 (이웃이 하나도 없어 받침을 알 수 없는 부품 · 바닥이나 놓인 부품과 이어지지 않는 덩어리) — 모르면 0 */ unsupported: number;
  /** 기본 순서에서 미뤄진 부품 수 */ deferred: number; graph: SupportGraph | null;
  /** 구역 순서를 쓸 때(구역이 둘 이상이거나 똑같은 서브 조립이 있을 때)만: seq와 같은 칸의 구역 번호 · 블록 번호 (대칭 쌍 · 묶음이 넘지 않는 경계) */ zone?: number[]; block?: number[];
  /** 구역 순서를 쓸 때만: 다른 후보가 없어서 구덩이를 만들며 블록을 끝낸 횟수 (보이는 조립 — GUIDED_CONFIG.visible) */ pitted?: number;
  /** 구역 순서를 쓸 때만: 받침 · 꽂힘 순서 때문에 어쩔 수 없이 제 벽(자기를 둘러싼 부품)보다 늦게 놓인 부품 수 (안쪽부터 — GUIDED_CONFIG.enclosure). 0이면 모든 부품이 둘러싼 벽보다 먼저 놓여요 */ walled?: number;
};

/**
 * 구역이 둘 이상이거나 똑같은 서브 조립이 있으면(한 벌씩 끝내야 해서) 구역 순서(아래 zoneOrder), 아니면 기본 순서에 받침 규칙만 얹은 것.
 * zones = assemblyZones(model) — 부르는 쪽(guided)이 넘겨요 (zones.ts가 이 파일의 supportGraph를 읽어서 여기서 부르지 않아요)
 */
export function guidedOrder(model: ModelInfo, zones?: AssemblyZones, options: { mergeBodyBlocks: boolean } = G.zoneOrder): GuidedOrder {
  const base = orderParts(model); const flat: Part[] = []; const unitOfBase: number[] = [];
  base.units.forEach((u, k) => { for (const p of u) { flat.push(p); unitOfBase.push(k); } });
  const n = flat.length; const graph = supportGraph(model);
  if (zones?.plan && options === G.zoneOrder) return zones.plan; // assemblyZones가 구역을 자를 때 이미 정한 순서
  if (zones && (zones.zones.length > 1 || (zones.zones.length === 1 && copyPlacements(model).size))) return zoneOrder(model, zones, flat, base.source, graph, options.mergeBodyBlocks);
  if (!graph || !n) return { seq: flat, unit: unitOfBase, source: base.source, unsupported: 0, deferred: 0, graph };
  const rankOf = new Map<number, number>(); flat.forEach((p, r) => rankOf.set(p.idx, r));
  const placed = new Uint8Array(model.instances.length); const queued = new Uint8Array(model.instances.length); const heap = new MinHeap();
  const enqueue = (idx: number) => { if (!placed[idx] && !queued[idx]) { queued[idx] = 1; heap.push(rankOf.get(idx)!); } };
  for (const p of flat) if (graph.floor[p.idx]) enqueue(p.idx);
  const seq: Part[] = []; const unit: number[] = []; let cursor = 0; let unsupported = 0; let deferred = 0;
  while (seq.length < n) {
    if (!heap.size) { while (placed[flat[cursor]!.idx]) cursor++; enqueue(flat[cursor]!.idx); unsupported++; } // 받침을 알 수 없는 부품: 기본 순서의 가장 앞에 있는 것부터
    const r = heap.pop(); const p = flat[r]!; if (placed[p.idx]) continue;
    placed[p.idx] = 1; seq.push(p); unit.push(unitOfBase[r]!); if (r !== seq.length - 1) deferred++;
    for (const nb of graph.adj[p.idx]!) if (rankOf.has(nb)) enqueue(nb);
  }
  // 구역이 하나뿐인 모델: 기본 순서가 구덩이를 만들지 않으면 그대로, 만들면 구덩이 금지 규칙으로 다시 골라요 (구역 · 블록 경계는 내지 않아요 — 구역 하나짜리 박자 · 카메라 그대로)
  // 꽂힘 순서를 어기는 것만으로 다시 고를 때는, 다시 고른 순서가 꽂힘 순서를 다 지킬 때만 바꿔요 (못 지키는 모델은 예전 순서 그대로)
  const idxs = seq.map((p) => p.idx); const pit = seq.length === model.instances.length && pitEvents(model, idxs) > 0; const wallBad = seq.length === model.instances.length ? wallViolations(model, idxs) : 0;
  if (zones?.zones.length === 1 && seq.length === model.instances.length && (pit || wallBad > 0 || plugViolations(model, idxs) > 0)) {
    const z = zoneOrder(model, zones, flat, base.source, graph, false);
    if (z.unsupported <= unsupported && (pit || (wallBad > 0 && wallViolations(model, z.seq.map((p) => p.idx)) < wallBad) || plugViolations(model, z.seq.map((p) => p.idx)) === 0)) { const at = new Map(seq.map((p, i) => [p.idx, unit[i]!] as const)); return { seq: z.seq, unit: z.seq.map((p) => at.get(p.idx)!), source: z.source, unsupported: z.unsupported, deferred: z.deferred, graph, pitted: z.pitted ?? 0, jammed: z.jammed ?? 0, walled: z.walled ?? 0 }; }
  }
  return { seq, unit, source: base.source, unsupported, deferred, graph };
}

/**
 * 꽂힘 순서 (2026-12-25 — 옆 스터드 브릭이 이미 선 판을 뚫고 내려오던 원인): 부품은 한 축으로만 들어올 수 있어요. 꽂힌 이웃(approach plugsOf)이 서로 다른 축에 있으면, 제 축이 아닌 쪽의 이웃은 저보다 나중에 와야 해요.
 * 제 축 = 아래에 꽂힌 이웃이 있으면(스터드 위에 눌러 앉는 부품) 세로 축, 아니면 스터드 축(로컬 +Y)이 세계 축과 나란하고 그 축에 꽂힌 이웃이 있으면 그 축, 아니면 꽂힌 이웃이 가장 많은 축.
 * 여기에 "아래 먼저"를 더해요: 닿은 이웃 가운데 제 바로 아래에 있는 것(위에서 본 상자가 겹치고, 제 아래 면이 그 윗면의 스터드 높이 안)은 저보다 먼저 — 안쪽 먼저 규칙이 위의 부품을 아래 부품보다 앞세우지 못하게.
 * before[i] = i보다 먼저 놓여야 하는 부품들 · after = 그 반대. jams = 두 부품 모두 그 쌍의 축이 제 축이 아닌 쌍의 수 (어느 쪽을 먼저 놓아도 한쪽은 제 축으로 못 들어와요 — 옆 스터드로 서로 물린 채 나란히 앉은 브릭들). 상자를 모르면 null
 */
export type PlugOrder = { before: number[][]; after: number[][]; jams: number; /** 서로 물린 쌍에 든 부품 (1) — 그 쌍만 순서를 매기지 않는다 (국소 예외) */ stuck: Uint8Array };
const plugOrderCache = new WeakMap<ModelInfo, PlugOrder | null>();
export function plugOrder(model: ModelInfo): PlugOrder | null {
  if (plugOrderCache.has(model)) return plugOrderCache.get(model)!;
  const w = worldBoxesOf(model); let out: PlugOrder | null = null;
  if (w) {
    const plugs = plugsOf(w); const n = w.n; const own = new Int8Array(n).fill(-1);
    for (let i = 0; i < n; i++) {
      const m = plugs.of[i]; if (!m) continue; const count: number[] = new Array(3 + plugs.dirs.length).fill(0); for (const c of m.values()) count[c >> 1]!++;
      const a = studAxis(model.instances[i]!.transform); const k = a ? [0, 1, 2].find((x) => Math.abs(a[x]!) > 0.99) : undefined;
      const below = [...m.values()].some((c) => c === 3); // 세로 축 · 제가 위
      if (below) { own[i] = 1; continue; }
      // 기울어진 부품 (지붕 판 위의 타일): 제 스터드 축 쪽에서 이웃의 스터드 위에 눌러 앉으면 그 축
      let tilt = -1; if (a) for (const c of m.values()) { if (c >> 1 < 3) continue; const d = plugDir(c, plugs.dirs); if (d[0] * a[0] + d[1] * a[1] + d[2] * a[2] > 0.99) { tilt = c >> 1; break; } }
      if (tilt < 0 && a && k === undefined) for (const c of m.values()) { if (c >> 1 < 3) continue; const d = plugDir(c, plugs.dirs); if (Math.abs(d[0] * a[0] + d[1] * a[1] + d[2] * a[2]) > 0.99) { tilt = c >> 1; break; } }
      if (tilt >= 0) { own[i] = tilt; continue; }
      if (k !== undefined && count[k]! > 0) { own[i] = k; continue; }
      let best = 1; for (const x of [0, 2, ...count.keys()].filter((x, j) => j < 2 || x >= 3)) if (count[x]! > count[best]!) best = x; // 꽂힌 이웃이 가장 많은 축 (같으면 세로 → x → z → 기울어진 축)
      own[i] = best;
    }
    const before: number[][] = Array.from({ length: n }, () => []); const after: number[][] = Array.from({ length: n }, () => []); let jams = 0; const stuck = new Uint8Array(n);
    for (let i = 0; i < n; i++) for (const [q, c] of plugs.of[i] ?? []) {
      if (q < i) continue; const m = c >> 1;
      if (own[i] === m && own[q] === m) continue;
      if (own[i] !== m && own[q] !== m) { jams++; stuck[i] = stuck[q] = 1; continue; }
      const first = own[i] !== m ? i : q, then = first === i ? q : i; // 그 축이 제 축이 아닌 부품이 먼저
      before[then]!.push(first); after[first]!.push(then);
    }
    // 아래 먼저: 닿은 이웃 가운데 바로 아래 것
    const graph = supportGraph(model); const b = w.box; const reach = APPROACH_CONFIG.plug.maxMm;
    if (graph) for (let i = 0; i < n; i++) for (const q of graph.adj[i]!) {
      const p = i * 6, r = q * 6; if (Number.isNaN(b[p]!) || Number.isNaN(b[r]!) || before[i]!.includes(q) || before[q]!.includes(i)) continue;
      if (b[p + 1]! < b[r + 4]! - reach || b[p + 1]! + b[p + 4]! <= b[r + 1]! + b[r + 4]!) continue; // 제 아래 면이 그 윗면보다 스터드 높이 넘게 낮다 · 제가 더 위가 아니다
      if (Math.min(b[p + 3]!, b[r + 3]!) - Math.max(b[p]!, b[r]!) <= 0.5 || Math.min(b[p + 5]!, b[r + 5]!) - Math.max(b[p + 2]!, b[r + 2]!) <= 0.5) continue;
      before[i]!.push(q); after[q]!.push(i);
    }
    // 기울어진 축으로 꽂힌 쌍의 "아래 먼저" (지붕 판과 그 위의 타일): 스터드가 상대를 향한 쪽(받치는 쪽)이 먼저. 다만 받치는 쪽이 그 부품에만 꽂힌 끝 부품이면(판 밑에 매달린 부품) 판이 먼저
    for (let i = 0; i < n; i++) for (const [q, c] of plugs.of[i] ?? []) {
      if (q < i || c >> 1 < 3 || before[i]!.includes(q) || before[q]!.includes(i)) continue;
      const d = plugDir(c, plugs.dirs); const si = studAxis(model.instances[i]!.transform), sq = studAxis(model.instances[q]!.transform); // d = q에서 i 쪽
      let first = sq && sq[0] * d[0] + sq[1] * d[1] + sq[2] * d[2] > 0.99 ? q : si && si[0] * d[0] + si[1] * d[1] + si[2] * d[2] < -0.99 ? i : -1; if (first < 0) continue;
      let then = first === i ? q : i; if (plugs.of[first]!.size === 1 && plugs.of[then]!.size > 1) [first, then] = [then, first];
      before[then]!.push(first); after[first]!.push(then);
    }
    out = { before, after, jams, stuck };
  }
  plugOrderCache.set(model, out); return out;
}
/**
 * 면 (GUIDED_CONFIG.face): 판 하나(base)에 같은 쪽으로 minOn개 이상 꽂힌 끝 부품들. of[부품 칸] = 면 번호 (-1 = 면이 아니다 — 판도 제 면에 든다. 두 쪽에 면이 있으면 큰 쪽),
 * normal[면] = 판에서 그 부품들 쪽을 보는 방향 (세계 축) · base[면] = 판의 칸. 상자를 모르거나 면이 없으면 null
 */
/** 박자 · 카메라 · 덩어리가 읽는 면. 모든 모델에 적용해요 (2026-12-25 — 예전에는 꽂힘 순서가 모순 없이 풀리는 모델에서만 켰다. 이제 모순은 그 부품만 예외로 둔다) */
export const activeFaces = (model: ModelInfo): Faces | null => facesOf(model);
export type Faces = { of: Int32Array; normal: [number, number, number][]; base: number[] };
const faceCache = new WeakMap<ModelInfo, Faces | null>();
export function facesOf(model: ModelInfo): Faces | null {
  if (faceCache.has(model)) return faceCache.get(model)!;
  const w = worldBoxesOf(model); let out: Faces | null = null;
  if (w && G.face.enabled) {
    const plugs = plugsOf(w); const n = w.n; const of = new Int32Array(n).fill(-1); const normal: [number, number, number][] = []; const base: number[] = []; const KEY = 2 * (3 + plugs.dirs.length);
    // 끝 부품 = 꽂힌 이웃이 하나뿐인 부품. 판마다 쪽(꽂힘 코드)별로 모은다
    const on = new Map<number, number[]>();
    for (let a = 0; a < n; a++) { const m = plugs.of[a]; if (!m || m.size !== 1) continue; const [b, code] = [...m][0]!; const key = b * KEY + code; const l = on.get(key); if (l) l.push(a); else on.set(key, [a]); }
    const groups = [...on].filter(([, l]) => l.length >= G.face.minOn).sort((x, y) => y[1].length - x[1].length || x[0] - y[0]);
    for (const [key, kids] of groups) {
      const b = Math.floor(key / KEY); const code = key % KEY; if ((plugs.of[b]?.size ?? 0) === 1 && of[b]! >= 0) continue;
      const id = base.length; base.push(b); const v = plugDir(code, plugs.dirs); normal.push([v[0], v[1], v[2]]);
      for (const a of kids) of[a] = id; if (of[b]! < 0) of[b] = id;
    }
    if (base.length) out = { of, normal, base };
  }
  faceCache.set(model, out); return out;
}
/** 순서대로 놓을 때, 놓이는 순간 이미 놓인 꽂힌 이웃이 서로 다른 축(이나 쪽)에 있는 부품의 수 — 어느 길로도 뚫지 않고는 못 들어오는 부품. 상자를 모르면 0 */
export function plugViolations(model: ModelInfo, order: readonly number[]): number {
  const w = worldBoxesOf(model); if (!w) return 0; const plugs = plugsOf(w); const placed = new Uint8Array(w.n); let bad = 0;
  for (const i of order) { let code = -1; let ok = true; for (const [q, c] of plugs.of[i] ?? []) { if (!placed[q]) continue; if (code < 0) code = c; else if (code !== c) ok = false; } if (!ok) bad++; placed[i] = 1; }
  return bad;
}

/** 순서(model.instances의 칸)가 만드는 구덩이의 깊이 합: 놓이는 순간, 아직 안 놓인 부품의 열린 방위가 minOpen 아래로 내려간 만큼 + 바로 위가 덮인 아직 안 놓인 부품 수. 상자를 모르면 0 */
export function pitEvents(model: ModelInfo, order: readonly number[]): number {
  const shade = shadeTable(model); if (!shade) return 0;
  const n = model.instances.length; const placed = new Uint8Array(n); const dark = new Uint8Array(n); const A = shade.azimuths; const M = G.visible.minOpen; let c = 0;
  const roofed = new Uint8Array(n);
  for (const i of order) { placed[i] = 1; for (const [q, m] of shade.shades[i]!) { if (!placed[q]) c += Math.max(0, M - A + POP[dark[q]! | m]!) - Math.max(0, M - A + POP[dark[q]!]!); dark[q] = dark[q]! | m; } for (const q of shade.roofs[i]!) { if (!placed[q] && !roofed[q]) c++; roofed[q] = 1; } }
  return c;
}

/** 순서(model.instances의 칸)에서 자기를 둘러싼 벽(enclosure.walls)보다 늦게 놓이는 부품 수. 상자를 모르면 0 */
export function wallViolations(model: ModelInfo, order: readonly number[]): number {
  const enc = enclosureOf(model); if (!enc) return 0; const at = new Int32Array(model.instances.length).fill(-1); order.forEach((k, r) => { at[k] = r; });
  let bad = 0; for (const i of order) if (enc.walls[i]!.some((j) => at[j]! >= 0 && at[j]! < at[i]!)) bad++;
  return bad;
}

/**
 * 구역 → 블록 → 판 한 장 높이의 층 → 방금 놓은 부품과 가까운 것.
 *  (asm-r1부터) 구역 · 블록은 "끝까지"가 아니라 후보를 고르는 차례예요: 파일 맨 위의 "보이는 조립" 규칙(구덩이 금지 · 묻는 값이 작은 블록부터)이 먼저이고, 아래 규칙은 그 안에서 지켜요.
 *  - 한 구역(초안)을 이어서 놓되 구덩이를 만드는 부품에서 블록을 끊어요. 똑같은 서브 조립의 복사본은 블록이 서로 달라서 한 벌씩 끝나요 (복사본은 끊지 않아요).
 *  - 둘째 벌부터는 첫 벌을 놓은 차례를 되풀이해요 (받침이 아직 없는 자리는 건너뛰었다가). 부품은 배치 안의 (부품 · 색 · 모델 순서) 자리로 맞대요.
 *    첫 벌은 모든 벌이 따라 할 수 있는 자리에서 시작하고, 차례를 아직 못 따라갈 벌은 다른 블록 뒤로 미뤄요.
 *  - mergeBody(설정 zoneOrder.mergeBodyBlocks, 단계와 서브 조립이 둘 다 있는 모델만): 구역의 본체 블록을 하나로 합치고 서브 조립을 먼저 고르며, 거리의 높이 차를 heightWeight배로 세요.
 *  - 블록 차례는 구역의 블록 차례를 따르되, 새 블록이 더 낮은 블록의 끼우는 길을 다 닫으면 낮은 블록부터 놓아요.
 *  - 층이 같으면, 가장 가까운 부품에서 zoneOrder.detourMm 안에 있는 후보 가운데 "아직 안 놓은 부품의 끼우는 길을 마지막으로 닫지 않는 것"을 먼저, 그다음 가까운 것, 기본 순서.
 *  - 받침이 늘 이겨요: 받침 없는 부품은 놓지 않아요. 구역에 놓을 수 있는 부품이 더 없으면 남은 부품은 두고 다음 구역으로 가고, 받침이 생기면 그 구역이 끝날 때 마무리해요.
 *  - 받침이 어디에서도 생기지 않는 덩어리(바닥과 이어지지 않는 것)만 제 구역 차례에 가장 낮은 것 하나를 받침 없이 놓고, 그것이 받치는 부품을 이어서 놓아요.
 */
/**
 * 꽂힘 순서 · 안쪽 먼저 · 겉 타일 떼기 · 면(rules)은 상자를 아는 모든 모델에 적용해요 (2026-12-25 — 예전에는 모순이 하나라도 있으면 모델 전체에서 껐다).
 * 모순은 그 부품만 예외: 서로 물린 쌍(plugOrder.stuck)은 그 쌍의 순서만 매기지 않고, 순서가 고리로 막히면 기다리는 부품 가운데 하나만 풀어 줘요 (jammed).
 * 겉 타일 떼기(detach)가 예외를 늘리면 떼기 없이 고른 순서를 써요
 */
export const plugTrouble = (model: ModelInfo, a: GuidedOrder): number => (a.jammed ?? 0) + plugViolations(model, a.seq.map((p) => p.idx));
function zoneOrder(model: ModelInfo, zones: AssemblyZones, flat: readonly Part[], source: SequenceSource, graph: SupportGraph | null, mergeBody: boolean): GuidedOrder {
  if (!plugOrder(model)) return zoneOrderRun(model, zones, flat, source, graph, mergeBody, false, false);
  const a = zoneOrderRun(model, zones, flat, source, graph, mergeBody, true, true); const ta = plugTrouble(model, a); if (!ta) return a;
  const b = zoneOrderRun(model, zones, flat, source, graph, mergeBody, true, false); return plugTrouble(model, b) < ta ? b : a;
}
function zoneOrderRun(model: ModelInfo, zones: AssemblyZones, flat: readonly Part[], source: SequenceSource, graph: SupportGraph | null, mergeBody: boolean, rules: boolean, detach: boolean): GuidedOrder {
  const n = model.instances.length; const w = worldBoxesOf(model);
  const partAt = new Array<Part>(n); const rank = new Int32Array(n).fill(n); flat.forEach((p, r) => { partAt[p.idx] = p; rank[p.idx] = r; });
  for (const p of makePartList(model)) partAt[p.idx] ??= p; // 단계가 일부에만 있으면 기본 순서에 빠지는 부품
  const center = new Float64Array(n * 3); const layer = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * 6; const p = partAt[i]!.pos;
    if (w && !Number.isNaN(w.box[o]!)) { for (let a = 0; a < 3; a++) center[i * 3 + a] = (w.box[o + a]! + w.box[o + 3 + a]!) / 2; layer[i] = Math.round(w.box[o + 1]! / SPATIAL_ORDER.layerMm); }
    else { for (let a = 0; a < 3; a++) center[i * 3 + a] = p?.[a] ?? 0; layer[i] = p ? Math.round(p[1] / SPATIAL_ORDER.layerMm) : 0; }
  }
  const blocks: { zone: number; parts: number[]; left: number; /** 똑같은 서브 조립의 한 벌 — 늘 통째로 이어서 쌓아요 */ sub: boolean; /** 서브 조립 배치 하나 — 다 쌓아도 묻히는 부품이 없을 때만 통째로, 아니면 구덩이를 만드는 부품에서 끊고 다른 블록부터 */ unit: boolean }[] = []; const blockOf = new Int32Array(n);
  // 서브 조립 블록 = 한 배치의 부품이 빠짐없이 든 블록. 나머지(본체의 단계 · 높이 띠)는 본체 블록
  const subSize = new Map<number, number>(); for (const i of model.instances) if (i.submodel != null) subSize.set(i.submodel, (subSize.get(i.submodel) ?? 0) + 1);
  const isSub = (b: readonly number[]) => { const s = model.instances[b[0]!]!.submodel; return s != null && subSize.get(s) === b.length && b.every((k) => model.instances[k]!.submodel === s); };
  // 본체 합치기는 단계와 서브 조립이 둘 다 있는 모델만. 합친 본체는 목록의 끝에 둬서 서브 조립을 먼저 골라요
  const calm = mergeBody && new Set(model.instances.map((i) => i.step).filter((s) => typeof s === 'number')).size >= 2 && zones.zones.some((z) => z.blocks.some(isSub));
  const copyOf = copyPlacements(model);
  zones.zones.forEach((z, zi) => {
    const body = calm ? z.blocks.filter((b) => !isSub(b)).flat() : [];
    for (const b of calm ? [...z.blocks.filter(isSub), ...(body.length ? [body] : [])] : z.blocks) { for (const k of b) blockOf[k] = blocks.length; const unit = isSub(b); blocks.push({ zone: zi, parts: b, left: b.length, unit, sub: unit && copyOf.has(model.instances[b[0]!]!.submodel!) }); }
  });
  const placed = new Uint8Array(n); const ready = new Uint8Array(n);
  if (graph) ready.set(graph.floor); else ready.fill(1);
  const blockers = axisBlockers(model); const closes = blockers?.closes; const shut = blockers?.shut ?? new Uint8Array(n); // 1 = +축 길이 닫혔다 · 2 = −축 길이 닫혔다 (처음에는 바닥에 막힌 쪽만)
  /** i를 놓으면 두 축 길이 다 닫히는, 아직 안 놓은 부품 수 */
  const cost = (i: number) => { let c = 0; for (const [j, side] of closes?.[i] ?? []) if (!placed[j] && shut[j] !== 3 && (shut[j]! | side) === 3) c++; return c; };
  // 보이는 조립: 아직 안 놓인 부품의 열린 방위를 minOpen 아래로 떨어뜨리는 부품(구덩이를 만드는 부품)은 다른 후보가 있는 동안 놓지 않아요
  const shade = shadeTable(model); const dark = new Uint8Array(n); const minOpen = G.visible.minOpen; const AZ = shade?.azimuths ?? 0;
  const roofed = new Uint8Array(n); // 이미 놓인 부품이 바로 위를 덮은 부품
  /** 막힌 방위 비트가 d → e로 늘 때 더 깊어지는 구덩이: 열린 방위가 minOpen에 모자란 수의 증가 */
  const deeper = (d: number, e: number) => Math.max(0, minOpen - AZ + POP[e]!) - Math.max(0, minOpen - AZ + POP[d]!);
  /** i를 놓으면 아직 안 놓인 부품들이 더 깊이 빠지는 구덩이의 합 (열린 방위가 minOpen 아래로 내려가는 만큼) + 바로 위가 처음 덮이는 아직 안 놓인 부품 수 */
  const pits = (i: number) => { let c = 0; if (shade) { for (const [q, m] of shade.shades[i]!) if (!placed[q]) c += deeper(dark[q]!, dark[q]! | m); for (const q of shade.roofs[i]!) if (!placed[q] && !roofed[q]) c++; } return c; };
  let pitted = 0; // 어쩔 수 없이 구덩이를 만든 횟수 (받침 때문에 다른 후보가 없던 것)
  const seq: Part[] = []; const zone: number[] = []; const block: number[] = []; let unsupported = 0; let deferred = 0; let last = -1;
  const up = calm ? G.zoneOrder.heightWeight : 1; // 높이 차의 무게 — 한 층을 옆으로 먼저 채우게
  const distTo = (i: number) => (last < 0 ? 0 : Math.hypot(center[i * 3]! - center[last * 3]!, up * (center[i * 3 + 1]! - center[last * 3 + 1]!), center[i * 3 + 2]! - center[last * 3 + 2]!));
  // 꽂힘 순서: 먼저 놓여야 하는 부품이 남은 부품은 놓지 않아요 (waits = 아직 안 놓인 그런 부품의 수)
  // 똑같은 서브 조립의 한 벌(sub)은 통째로 이어서 쌓는다: 그 벌의 부품은 꽂힘 순서를 기다리지 않고, 벌 안의 차례도 예전 그대로 (첫 벌의 차례를 나머지가 따른다 — "똑같은 덩어리는 한 벌씩 · 같은 차례로"가 꽂힘 순서 · 안쪽부터 · 면보다 먼저. 어긴 부품은 예외로 센다)
  const plug = rules ? plugOrder(model) : null; const waits = new Int32Array(n); const counts = (i: number, _q: number) => !blocks[blockOf[i]!]!.sub;
  if (plug) for (let i = 0; i < n; i++) waits[i] = plug.before[i]!.filter((q) => counts(i, q)).length;
  let jammed = 0;
  // 안쪽부터 (2026-12-25 주인 결정 "밖에서부터 벽이 세워지고 그 안에 채워지면 안 된다", GUIDED_CONFIG.enclosure): 자기를 둘러싼 벽(enclosure.walls)은 그 안쪽 부품이 다 놓이기 전에는 놓지 않아요.
  // hold[j] = j가 기다리는, 아직 안 놓인 안쪽 부품 수 · blockHeld[b] = 블록 b의 부품이 블록 밖의 안쪽 부품을 기다리는 수 (똑같은 서브 조립의 한 벌 · 서브 조립 블록은 이게 0이 될 때까지 시작하지 않아요).
  // 꽂힘 순서가 j를 i보다 먼저로 정한 쌍은 규칙에서 빼요. 받침 · 꽂힘 순서에 막혀 아무도 못 놓을 때만 가장 덜 기다리는 부품 · 블록부터 풀어 주고(walled), 그 수를 결과에 남겨요.
  const enc = rules ? enclosureOf(model) : null; const hold = new Int32Array(n); const blockHeld = new Int32Array(blocks.length); const blockFree = new Uint8Array(blocks.length); let walled = 0;
  const wallPair = (i: number, j: number) => !(plug && plug.before[i]!.includes(j)) && !(blockOf[i] === blockOf[j] && blocks[blockOf[i]!]!.sub); // 똑같은 서브 조립의 한 벌 안은 첫 벌의 차례를 그대로 되풀이해요
  if (enc) for (let i = 0; i < n; i++) for (const j of enc.walls[i]!) if (wallPair(i, j)) { hold[j]!++; if (blockOf[i] !== blockOf[j]) blockHeld[blockOf[j]!]!++; }
  const gated = (b: number) => !!enc && !blockFree[b] && blockHeld[b]! > 0 && (blocks[b]!.sub || blocks[b]!.unit);
  // 기다리던 블록의 벽이 풀린 순간 지금 쌓던 안쪽 블록(본체 · 큰 서브 조립)을 끊고 그 블록으로 가요: 안쪽 판이 겉 기둥보다 높이 올라가 있으면 기둥이 판 옆으로 스치며 내려와요 (M20)
  let lifted = -1;
  // 안쪽부터: 가림 비율의 띠가 높은 것을 먼저
  const inside = rules ? occlusionOf(model) : null; const band = new Int8Array(n); if (inside) for (let i = 0; i < n; i++) band[i] = insideBand(inside.occ[i]!);
  // 겉 타일 떼기 (2026-12-25 주인 결정 — 큐브의 빨간 윗면 타일): 서브 조립(뚜껑)에 딸린 겉 부품이 블록 밖의 더 안쪽 부품을 가리면 그 블록과 같이 놓지 않고 맨 마지막에 놓아요 (옆면이 다 선 뒤).
  // 뗄 수 있는 부품 = 제 블록의 다른 부품을 받치지 않고(위에 닿은 블록 부품이 없다), 그 부품을 기다리는 부품(꽂힘 순서)이 떼는 부품뿐인 것. held = 아직 붙잡아 둔 부품
  const held = new Uint8Array(n); let holding = 0;
  const cover = detach && plug && inside && graph ? occlusionOf(model, true) : null;
  if (cover?.by && plug && graph) {
    const covers = new Uint8Array(n); const margin = G.inside.detachMargin;
    for (let j = 0; j < n; j++) for (const i of cover.by[j]!) if (blockOf[i] !== blockOf[j] && cover.occ[j]! >= cover.occ[i]! + margin) covers[i] = 1;
    for (const b of blocks) if (b.unit && !b.sub) for (const i of b.parts) if (covers[i] && !graph.adj[i]!.some((nb) => blockOf[nb] === blockOf[i] && layer[nb]! > layer[i]!)) held[i] = 1;
    for (let again = true; again; ) { again = false; for (let i = 0; i < n; i++) if (held[i] && plug.after[i]!.some((j) => !held[j])) { held[i] = 0; again = true; } }
    // 블록이 통째로 떼어지면 떼는 것이 아니다 (그 블록이 그냥 뒤로 밀릴 뿐)
    for (const b of blocks) if (b.parts.every((i) => held[i])) for (const i of b.parts) held[i] = 0;
    // 면은 통째로: 면의 위 부품 가운데 하나라도 떼어 두면 그 면의 위 부품을 모두 떼어 둔다 (면 하나가 둘로 나뉘어 놓이지 않게)
    const fs = facesOf(model); if (fs) { const any = new Uint8Array(fs.base.length); for (let i = 0; i < n; i++) if (held[i] && fs.of[i]! >= 0 && fs.base[fs.of[i]!] !== i) any[fs.of[i]!] = 1; for (let i = 0; i < n; i++) if (fs.of[i]! >= 0 && any[fs.of[i]!] && fs.base[fs.of[i]!] !== i && !blocks[blockOf[i]!]!.sub) held[i] = 1; }
    for (let i = 0; i < n; i++) holding += held[i]!;
  }
  const canPlace = (i: number) => !placed[i] && !!ready[i] && !waits[i] && !held[i] && !hold[i];
  const faces = rules ? facesOf(model) : null;
  /** list에서 지금 놓을 부품 (놓을 수 있는 것이 없으면 -1) */
  let anchor = -1; const cellR = rules && w ? G.zoneOrder.cellFrac * Math.hypot(model.bounds.max[0] - model.bounds.min[0], model.bounds.max[2] - model.bounds.min[2]) : 0;
  const inCell = (i: number) => Math.hypot(center[i * 3]! - center[anchor * 3]!, center[i * 3 + 2]! - center[anchor * 3 + 2]!) <= cellR;
  const pick = (from: readonly number[], plain = false): number => {
    // 면 단위 (GUIDED_CONFIG.face): 방금 놓은 부품이 면에 들면 그 면의 남은 부품부터 — 면 하나를 끝내고 다음 면으로 (두 면을 번갈아 채우지 않는다)
    let all = from; if (!plain && faces && last >= 0 && faces.of[last]! >= 0) { const same = from.filter((i) => faces.of[i] === faces.of[last] && canPlace(i)); if (same.length) all = same; }
    // 칸(cell): 방금 쌓던 자리 둘레(cellR)에 놓을 것이 남아 있으면 그 안에서 먼저 — 한 층 · 한 띠 전체를 돌지 않고 한 자리를 올린 뒤 옆으로 간다 (카메라가 가까이 머문다. 2026-12-25). 안쪽 띠는 그 칸 안에서 따진다
    const local = !plain && cellR > 0 && anchor >= 0 ? all.filter((i) => canPlace(i) && inCell(i)) : []; if (local.length) all = local;
    let top = -1; for (const i of all) if (canPlace(i) && band[i]! > top) top = band[i]!;
    const list = inside && !plain ? all.filter((i) => band[i] === top) : all; // 가장 안쪽 띠의 후보만
    const pool = list;
    let low = Infinity, near = Infinity;
    for (const i of pool) { if (!canPlace(i) || layer[i]! > low) continue; const d = distTo(i); if (layer[i]! < low) { low = layer[i]!; near = d; } else if (d < near) near = d; }
    let best = -1, bc = 0, bd = 0, bt = 0;
    // 새 면을 시작할 때는 방금 끝낸 면의 옆 면부터 (면의 방향이 덜 바뀌는 쪽 — 맞은편 면으로 건너뛰어 카메라가 왔다 갔다 하지 않게)
    const lf = faces && !plain && last >= 0 ? faces.of[last]! : -1;
    const turn = (i: number) => { const f = lf >= 0 ? faces!.of[i]! : -1; if (f < 0 || f === lf) return 0; const a = faces!.normal[f]!, q = faces!.normal[lf]!; return 1 - (a[0] * q[0] + a[1] * q[1] + a[2] * q[2]); };
    for (const i of pool) {
      if (!canPlace(i) || layer[i] !== low) continue;
      const d = distTo(i); if (d > near + G.zoneOrder.detourMm) continue;
      const c = cost(i); const tn = turn(i);
      if (best < 0 || tn < bt - 1e-9 || (tn < bt + 1e-9 && (c < bc || (c === bc && (d < bd - 1e-6 || (d < bd + 1e-6 && rank[i]! < rank[best]!)))))) { best = i; bc = c; bd = d; bt = tn; }
    }
    return best;
  };
  // 똑같은 서브 조립: 블록마다 묶음 번호와 자리 번호 → 부품. 묶음에서 처음 놓기 시작한 블록의 차례(template)를 나머지가 따라요
  const copies = copyPlacements(model);
  const groupOf = blocks.map((b) => { const s = model.instances[b.parts[0]!]!.submodel; return (s != null ? copies.get(s) : undefined) ?? -1; });
  const slot = new Int32Array(n); const bySlot = blocks.map((b, i) => {
    if (groupOf[i]! < 0) return b.parts;
    const list = [...b.parts].sort((x, y) => { const a = partKind(model.instances[x]!), c = partKind(model.instances[y]!); return a < c ? -1 : a > c ? 1 : x - y; });
    list.forEach((k, at) => { slot[k] = at; }); return list;
  });
  const template = new Map<number, { lead: number; slots: number[] }>();
  /** 블록 b에서 지금 놓을 부품 */
  const next = (b: number): number => {
    const g = groupOf[b]!; if (g < 0) return pick(blocks[b]!.parts);
    const plain = blocks[b]!.sub; // 똑같은 서브 조립의 한 벌: 예전 차례 그대로
    const t = template.get(g);
    if (t && t.lead !== b) { for (const q of t.slots) { const k = bySlot[b]![q]!; if (canPlace(k)) return k; } return pick(blocks[b]!.parts, plain); }
    // 첫 벌은 다른 벌도 따라 할 수 있는 차례로: 모든 벌에서 바깥(바닥 · 다른 블록)에 닿는 자리이거나, 이미 놓은 제 부품에 닿는 부품부터
    const common = blocks[b]!.parts.filter((k) => canPlace(k) && (anchored(g, slot[k]!) || graph?.adj[k]!.some((nb) => blockOf[nb] === b && placed[nb])));
    return pick(common.length ? common : blocks[b]!.parts, plain);
  };
  /** 묶음 g의 모든 벌에서 자리 q의 부품이 바닥이나, 그 벌 차례까지(같은 구역이나 앞 구역에) 놓일 바깥 부품에 닿는가 */
  const anchors = new Map<number, boolean>();
  const anchored = (g: number, q: number): boolean => {
    const key = g * n + q; let v = anchors.get(key);
    if (v === undefined) anchors.set(key, (v = blocks.every((_, b) => { if (groupOf[b] !== g) return true; const k = bySlot[b]![q]!; return !graph || !!graph.floor[k] || graph.adj[k]!.some((nb) => blockOf[nb] !== b && blocks[blockOf[nb]!]!.zone <= blocks[b]!.zone); })));
    return v;
  };
  const place = (i: number) => {
    const b = blockOf[i]!; placed[i] = 1; blocks[b]!.left--; last = i; if (anchor < 0 || !inCell(i)) anchor = i;
    if (groupOf[b]! >= 0) { const t = template.get(groupOf[b]!) ?? template.set(groupOf[b]!, { lead: b, slots: [] }).get(groupOf[b]!)!; if (t.lead === b) t.slots.push(slot[i]!); }
    if (rank[i] !== seq.length) deferred++;
    seq.push(partAt[i]!); zone.push(blocks[b]!.zone); block.push(b);
    if (graph) for (const nb of graph.adj[i]!) ready[nb] = 1;
    if (plug) for (const j of plug.after[i]!) if (counts(j, i)) waits[j]!--;
    if (enc) for (const j of enc.walls[i]!) if (wallPair(i, j)) { if (hold[j]! > 0) hold[j]!--; if (blockOf[i] !== blockOf[j] && blockHeld[blockOf[j]!]! > 0 && --blockHeld[blockOf[j]!]! === 0 && blocks[blockOf[j]!]!.left) lifted = blockOf[j]!; }
    for (const [j, side] of closes?.[i] ?? []) shut[j] = shut[j]! | side;
    if (shade) { for (const [q, m] of shade.shades[i]!) dark[q] = dark[q]! | m; for (const q of shade.roofs[i]!) roofed[q] = 1; }
  };
  // 바닥에서 닿음으로 이어지지 않는 부품 — 받침이 어디에서도 생기지 않아요 (닿음을 모르면 모두 놓을 수 있어요)
  const floating = new Uint8Array(n);
  if (graph) {
    const reach: number[] = []; const seen = Uint8Array.from(graph.floor); seen.forEach((v, i) => { if (v) reach.push(i); });
    for (let h = 0; h < reach.length; h++) for (const nb of graph.adj[reach[h]!]!) if (!seen[nb]) { seen[nb] = 1; reach.push(nb); }
    for (let i = 0; i < n; i++) if (!seen[i]) floating[i] = 1;
  }
  const lowOf = (b: number) => blocks[b]!.parts.reduce((m, k) => Math.min(m, layer[k]!), Infinity);
  /** 블록 b를 놓으면 두 축 길이 다 닫히는, 같은 구역의 더 낮은 블록의 부품 (지금 놓을 수 있는 것) */
  const shutBelow = (b: number, zoneParts: readonly number[]): number | undefined => {
    const add = new Uint8Array(n);
    for (const i of blocks[b]!.parts) if (!placed[i]) for (const [j, side] of closes?.[i] ?? []) add[j] = add[j]! | side;
    const low = lowOf(b);
    return zoneParts.find((j) => canPlace(j) && shut[j] !== 3 && (shut[j]! | add[j]!) === 3 && lowOf(blockOf[j]!) < low);
  };
  /** 블록 b가 지금부터 첫 벌의 차례를 끊김 없이 따라갈 수 있는가 (받침). 복사본이 아니거나 첫 벌이면 참 */
  const follows = (b: number): boolean => {
    const t = template.get(groupOf[b]!); if (!t || t.lead === b || !graph) return true;
    const sim = new Set<number>();
    for (const q of t.slots) { const k = bySlot[b]![q]!; if (placed[k]) continue; if (!ready[k] && !graph.adj[k]!.some((nb) => sim.has(nb))) return false; sim.add(k); }
    return true;
  };
  /** 블록 b에서 구덩이를 만들지 않고 지금 놓을 수 있는 부품 (없으면 -1) */
  const freeIn = (b: number): number => { const c = blocks[b]!.parts.filter((i) => canPlace(i) && !pits(i)); return c.length ? pick(c) : -1; };
  /** 서브 조립 블록 b를 끝까지 쌓으면 블록 밖의 아직 안 놓인 부품들이 더 깊이 빠지는 구덩이의 합 (부품 하나씩은 괜찮아도 다 쌓으면 뚜껑 · 벽이 되는 블록을 미루는 값). 본체는 0 */
  const acc = new Uint8Array(n);
  const buries = (b: number): number => {
    if (!shade || !blocks[b]!.unit) return 0; const touched: number[] = [];
    let c = 0; const lid: number[] = [];
    for (const i of blocks[b]!.parts) if (!placed[i]) { for (const [q, m] of shade.shades[i]!) if (!placed[q] && blockOf[q] !== b) { if (!acc[q]) touched.push(q); acc[q] = acc[q]! | m; } for (const q of shade.roofs[i]!) if (!placed[q] && blockOf[q] !== b && !roofed[q]) { roofed[q] = 2; lid.push(q); } }
    for (const q of lid) { roofed[q] = 0; c++; }
    for (const q of touched) { c += deeper(dark[q]!, dark[q]! | acc[q]!); acc[q] = 0; }
    return c;
  };
  /** 블록을 지금 시작하는 값: 서브 조립 배치는 다 쌓았을 때 묻는 깊이(부품 하나씩은 괜찮아도 다 쌓으면 뚜껑 · 벽이 되는 것을 미뤄요), 본체는 지금 놓을 수 있는 부품이 만드는 구덩이의 가장 작은 값 */
  /** 덩어리로 붙이기에는 너무 큰 서브 조립(모델의 lump.maxShare 초과): 어차피 제자리에서 조립하니 본체처럼 부품마다 구덩이를 보고 끊어요 — 안을 채우는 큰 서브 조립과 둘레 벽이 층층이 번갈아 올라가요 */
  const tooBig = (b: number): boolean => blocks[b]!.unit && !blocks[b]!.sub && blocks[b]!.parts.length > G.lump.maxShare * n;
  const costOf = (b: number): number => {
    if (!shade) return 0; if (blocks[b]!.unit && !tooBig(b)) return buries(b);
    let low = Infinity; for (const i of blocks[b]!.parts) if (canPlace(i)) { const c = pits(i); if (c < low) { low = c; if (!c) break; } }
    return low;
  };
  /** 복사본 블록 b를 지금 시작하면 받침이 끊기지 않고 끝까지 쌓을 수 있는가 (이미 받침이 있는 부품에서 블록 안의 닿음만으로 모두 이어지는가) */
  const completable = (b: number): boolean => {
    if (!graph) return true; const left = blocks[b]!.parts.filter((i) => !placed[i]); const ok = new Set(left.filter((i) => ready[i])); const queue = [...ok];
    for (let h = 0; h < queue.length; h++) for (const nb of graph.adj[queue[h]!]!) if (blockOf[nb] === b && !placed[nb] && !ok.has(nb)) { ok.add(nb); queue.push(nb); }
    return ok.size === left.length;
  };
  const Z = zones.zones.length; let home = 0; // 지금 차례인 초안 구역
  let current = -1; // 지금 쌓는 블록. 통째로 쌓는 블록(whole)은 놓을 수 있는 부품이 있는 동안 끝까지, 그 밖은 구덩이를 만들지 않는 부품이 있는 동안
  let whole = false;
  // 면 단위 (모든 블록에 걸쳐): 면의 위 부품을 놓기 시작했으면 그 면을 끝까지 → 끝났으면 방향이 가장 덜 바뀌는(옆) 면으로 이어 간다 (판이 이미 서 있고, 더 안쪽 부품이 기다리지 않고, 구덩이를 만들지 않는 면만)
  const faceKids: number[][] = faces ? faces.base.map(() => []) : []; if (faces) for (let i = 0; i < n; i++) { const f = faces.of[i]!; if (f >= 0 && faces.base[f] !== i) faceKids[f]!.push(i); }
  const nextFace = (): number => {
    if (!faces || last < 0) return -1; const f = faces.of[last]!; if (f < 0) return -1;
    let top = -1; const topBand = () => { if (top < 0 && inside) for (let i = 0; i < n; i++) if (canPlace(i) && band[i]! > top) top = band[i]!; return top; };
    const loose = (i: number) => canPlace(i) && !blocks[blockOf[i]!]!.sub; // 똑같은 서브 조립의 한 벌에 든 부품은 그 벌의 차례에만
    const open = (i: number) => loose(i) && (!inside || band[i] === topBand()) && !pits(i); // 더 안쪽 부품이 기다리지 않고 구덩이를 만들지 않는 부품
    if (faces.base[f] === last) { const kids = faceKids[f]!.filter(open); return kids.length ? pick(kids) : -1; } // 판이 방금 섰다: 위의 것을 바로 (판 먼저 → 하나씩)
    const same = faceKids[f]!.filter(loose); if (same.length) return pick(same);
    let best: number[] | null = null, bt = Infinity; const q = faces.normal[f]!;
    const turnTo = (g: number) => { const a = faces.normal[g]!; return 1 - (a[0] * q[0] + a[1] * q[1] + a[2] * q[2]); };
    faces.base.forEach((b, g) => { if (g === f || !placed[b]) return; const kids = faceKids[g]!.filter(open); if (!kids.length) return; const t = turnTo(g); if (t < bt - 1e-9) { bt = t; best = kids; } });
    if (best) return pick(best);
    // 판이 아직 안 선 면: 방향이 가장 덜 바뀌는 면의 판부터 (맞은편 면으로 건너뛰지 않는다 — 카메라가 옆 면으로 돈다)
    let plate = -1, bp = 0; faces.base.forEach((b, g) => {
      if (g === f || placed[b] || !loose(b) || (inside && band[b] !== topBand()) || !faceKids[g]!.some((i) => !placed[i])) return;
      const t = turnTo(g); const c = pits(b);
      if (plate < 0 || t < bt - 1e-9 || (t < bt + 1e-9 && c < bp)) { bt = t; plate = b; bp = c; }
    });
    return plate;
  };
  for (;;) {
    if (lifted >= 0 && current >= 0 && lifted !== current && !blocks[current]!.sub && blocks[lifted]!.parts.some(canPlace)) current = -1; // 벽이 풀린 블록으로 (위)
    if (!(current >= 0 && blocks[current]!.sub && blocks[current]!.parts.some(canPlace))) { const k = nextFace(); if (k >= 0) { place(k); continue; } } // 똑같은 서브 조립의 한 벌은 끊지 않는다
    if (current >= 0 && blocks[current]!.parts.some(canPlace)) {
      if (!shade || blocks[current]!.sub) { place(next(current)); continue; }
      const k = freeIn(current); if (k >= 0) { place(k); continue; }
      if (k < 0 && whole) { place(next(current)); continue; } // 통째로 쌓는 서브 조립: 구덩이를 만들지 않는 부품부터, 없으면 그대로 이어서
    }
    // 다음 블록: 첫 벌의 차례를 아직 못 따라가거나 받침이 모자라 끝까지 못 쌓을 복사본은 뒤로 → 묻는 것이 가장 적은 것 → 지금 구역 · 앞 구역에 남은 것 · 뒤 구역 → 구역의 블록 차례.
    // 뒤 구역의 블록은 지금 구역까지에 묻지 않고 놓을 블록이 없을 때만 (겉을 쌓기 전에 안을 먼저 채우려고 구역 차례를 건너요)
    let best = -1, bc = Infinity, bz = 0, bf = 0; let waiting = -1; // waiting = 안쪽 부품을 기다리느라 못 시작한 블록 가운데 가장 덜 기다리는 것
    for (let i = 0; i < blocks.length; i++) {
      const blk = blocks[i]!; if (!blk.left || !blk.parts.some(canPlace)) continue;
      if (gated(i)) { if ((!blocks[i]!.sub || (follows(i) && completable(i))) && (waiting < 0 || blockHeld[i]! < blockHeld[waiting]!)) waiting = i; continue; }
      const zk = blk.zone === home ? 0 : blk.zone < home ? 1 : 2; if (zk === 2 && bz < 2 && bc === 0 && bf === 0) continue;
      const c = costOf(i); const f = !blk.sub || (follows(i) && completable(i)) ? 0 : 1;
      if (best < 0 || (i === lifted && best !== lifted) || (best !== lifted && (f < bf || (f === bf && (c < bc || (c === bc && zk < bz)))))) { best = i; bc = c; bz = zk; bf = f; }
    }
    lifted = -1;
    if (best >= 0 && bz === 2) {
      // 뒤 구역으로 넘어가기 전에: 지금 구역에 받침이 어디에서도 생기지 않는 덩어리가 남았으면 가장 낮은 것 하나를 받침 없이 놓고, 그것이 받치는 부품을 이어서
      const lost = bc > 0 || !blocks.some((x) => x.zone <= home && x.left && x.parts.some(canPlace)) ? zones.zones[home]!.indices.filter((i) => !placed[i] && floating[i] && !ready[i]) : [];
      if (lost.length && !blocks.some((x) => x.zone <= home && x.left && x.parts.some(canPlace))) { ready[lost.reduce((m, k) => (layer[k]! < layer[m]! || (layer[k] === layer[m] && rank[k]! < rank[m]!) ? k : m), lost[0]!)] = 1; unsupported++; continue; }
    }
    if (best < 0) {
      if (holding) { held.fill(0); holding = 0; continue; } // 나머지가 다 섰다: 떼어 둔 겉 부품을 놓아요
      // 안쪽 부품을 기다리는 벽밖에 안 남았다 (받침 · 꽂힘 순서가 안쪽 부품을 막고 있다): 가장 덜 기다리는 블록 · 부품 하나를 풀어 줘요 — 그 부품은 제 벽보다 늦게 놓여요
      if (waiting >= 0) { blockFree[waiting] = 1; for (const k of blocks[waiting]!.parts) if (!placed[k]) { walled += hold[k]! > 0 ? 1 : 0; if (blocks[waiting]!.sub) hold[k] = 0; } continue; } // 풀린 블록은 끊기지 않게 부품의 기다림도 같이 풀어요
      let wait = -1; for (let i = 0; i < n; i++) if (!placed[i] && ready[i] && !waits[i] && !held[i] && hold[i]! > 0 && (wait < 0 || hold[i]! < hold[wait]! || (hold[i] === hold[wait] && (layer[i]! < layer[wait]! || (layer[i] === layer[wait] && rank[i]! < rank[wait]!))))) wait = i;
      if (wait >= 0) { hold[wait] = 0; walled++; continue; }
      // 놓을 수 있는 블록이 없는데 꽂힘 순서를 기다리는 부품이 남았다 (서로 물린 순서 · 먼저 올 부품에 받침이 없다): 가장 낮은 것 하나를 풀어 준다 — 그 부품은 제 축으로 못 들어와 제자리에 나타나요
      let jam = -1; for (let i = 0; i < n; i++) if (!placed[i] && ready[i] && waits[i] && (jam < 0 || layer[i]! < layer[jam]! || (layer[i] === layer[jam] && rank[i]! < rank[jam]!))) jam = i;
      if (jam >= 0) { waits[jam] = 0; jammed++; continue; }
      const lost = zones.zones[home]?.indices.filter((i) => !placed[i] && floating[i]) ?? [];
      if (lost.length) { ready[lost.reduce((m, k) => (layer[k]! < layer[m]! || (layer[k] === layer[m] && rank[k]! < rank[m]!) ? k : m), lost[0]!)] = 1; unsupported++; continue; }
      if (++home >= Z) break; continue;
    }
    // 새 블록을 시작하기 전에: 이 블록이 같은 구역의 더 낮은 블록의 끼우는 길을 다 닫으면 그 블록부터 (낮은 곳으로만 옮겨서 반드시 끝나요. 묻는 부품이 늘면 옮기지 않아요)
    for (;;) { const j = shutBelow(best, zones.zones[blocks[best]!.zone]!.indices); if (j === undefined || costOf(blockOf[j]!) > bc) break; best = blockOf[j]!; }
    current = best; if (blocks[current]!.zone > home && !blocks.some((x) => x.zone === home && x.left)) home = blocks[current]!.zone;
    // 통째로: 복사본 · 아무것도 묻지 않는 서브 조립 · 옆자리에서 만들어 붙일 크기(lump.minParts 이상 · 모델의 lump.maxShare 이하)의 서브 조립(끊기면 덩어리 붙이기를 못 해서 좁은 제자리에서 조립하게 돼요)
    whole = blocks[current]!.sub || (blocks[current]!.unit && ((blocks[current]!.parts.length >= G.lump.minParts && !tooBig(current)) || !buries(current)));
    if (!shade || blocks[current]!.sub) { place(next(current)); continue; }
    const k = freeIn(current); if (k < 0 && !whole) pitted++; place(k >= 0 ? k : next(current));
  }
  let run = 0; const unit = block.map((b, i) => (i && b !== block[i - 1] ? ++run : run)); // 조립 단위 = 이어서 쌓은 블록
  return { seq, unit, source, unsupported, deferred, graph, zone, block, pitted, jammed, walled };
}

/**
 * closes[i] = [j, 1(+축) | 2(−축)] 목록: i를 놓으면 부품 j의 그 스터드 축 길이 닫혀요 (approach.blocksPath). 상자를 모르면 null.
 * 길이는 개별 부품이 날아오는 거리(GUIDED_CONFIG.reach.individual)와 같게 잡아요
 */
function axisBlockers(model: ModelInfo): { closes: [number, 1 | 2][][]; /** 바닥(모델 최저 y)에 막혀 처음부터 닫힌 쪽 */ shut: Uint8Array } | null {
  const w = worldBoxesOf(model); if (!w) return null;
  const n = w.n; const box = w.box; const cell = APPROACH_CONFIG.grid.cellMm; const grid = new Map<string, number[]>();
  const m = model.bounds; const maxDist = APPROACH_CONFIG.reach.maxDiagFrac * Math.hypot(m.max[0] - m.min[0], m.max[1] - m.min[1], m.max[2] - m.min[2]);
  const each = (lo: readonly number[], hi: readonly number[], fn: (key: string) => void) => {
    for (let x = Math.floor(lo[0]! / cell); x <= Math.floor(hi[0]! / cell); x++) for (let y = Math.floor(lo[1]! / cell); y <= Math.floor(hi[1]! / cell); y++) for (let z = Math.floor(lo[2]! / cell); z <= Math.floor(hi[2]! / cell); z++) fn(`${x},${y},${z}`);
  };
  for (let i = 0; i < n; i++) if (!Number.isNaN(box[i * 6]!)) each([box[i * 6]!, box[i * 6 + 1]!, box[i * 6 + 2]!], [box[i * 6 + 3]!, box[i * 6 + 4]!, box[i * 6 + 5]!], (k) => { const l = grid.get(k); if (l) l.push(i); else grid.set(k, [i]); });
  const closes: [number, 1 | 2][][] = Array.from({ length: n }, () => []); const shut = new Uint8Array(n); const seen = new Int32Array(n).fill(-1); let stamp = 0;
  for (let j = 0; j < n; j++) {
    const axis = studAxis(model.instances[j]!.transform); const o = j * 6; if (!axis || Number.isNaN(box[o]!)) continue;
    const size = Math.hypot(box[o + 3]! - box[o]!, box[o + 4]! - box[o + 1]!, box[o + 5]! - box[o + 2]!);
    const dist = Math.min(maxDist, Math.max(APPROACH_CONFIG.reach.minMm, G.reach.individual * size));
    for (const [side, sign] of [[1, 1], [2, -1]] as const) {
      const dir: [number, number, number] = [axis[0]! * sign, axis[1]! * sign, axis[2]! * sign]; stamp++;
      if (box[o + 1]! + dir[1] * dist < m.min[1] - APPROACH_CONFIG.shrinkMm) { shut[j] = shut[j]! | side; continue; }
      each([0, 1, 2].map((k) => box[o + k]! + Math.min(0, dir[k]! * dist)), [0, 1, 2].map((k) => box[o + 3 + k]! + Math.max(0, dir[k]! * dist)), (key) => {
        for (const i of grid.get(key) ?? []) { if (i === j || seen[i] === stamp) continue; seen[i] = stamp; if (blocksPath(w, j, i, dir, dist)) closes[i]!.push([j, side]); }
      });
    }
  }
  return { closes, shut };
}
