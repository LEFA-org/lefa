// Guided의 순서 (설계서 H1 · H2): 단계 → 서브모델 → 구조(아래에서 위 · 안에서 밖)의 기본 순서(sequential의 orderParts)를 지키되, 새로 놓이는 부품은 이미 놓인 부품이나 바닥에 닿아 있게 다시 고른다
// (받침 없는 부품 금지). 닿음 = connections.json의 연결(model.links) ∪ 부품 상자(바깥 상자)가 support.toleranceMm 안으로 맞닿은 것. 순수 · 결정적.
//
// 방법: 우선순위가 기본 순서의 번호인 최소 힙. 바닥에 닿은 부품(과 연결로 이어진 이웃)이 "놓을 수 있는 부품"이고, 놓을 때마다 그 이웃이 놓을 수 있게 된다.
// 기본 순서가 이미 받침을 지키고 있으면 결과가 기본 순서 그대로다 — 받침이 아직 없는 부품(뒤 단계의 부품이 받치는 것)만 받치는 부품 바로 뒤로 미뤄진다. 이웃이 하나도 없는 부품(받침을 알 수 없는 것)은 기본 순서의 자리에서 "받침 없음"으로 센다.
import { APPROACH_CONFIG } from '../../media-approach-config';
import { GUIDED_CONFIG as G } from '../../media-assembly-guided-config';
import { blocksPath, worldBoxesOf } from '../approach';
import type { ModelInfo } from '../evaluate';
import { studAxis } from './seat';
import { copyPlacements, makePartList, orderParts, partKind, SPATIAL_ORDER, type Part } from './sequential';
import type { SequenceSource } from './types';
import type { AssemblyZones } from './zones';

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
  /** 놓는 순서 */ seq: Part[]; /** 기본 순서의 단위(단계 · 서브모델 · 부품 하나) 번호 — seq와 같은 칸 */ unit: number[]; source: SequenceSource;
  /** 받침이 없는 채로 놓이는 부품 수 (이웃이 하나도 없어 받침을 알 수 없는 부품 · 바닥이나 놓인 부품과 이어지지 않는 덩어리) — 모르면 0 */ unsupported: number;
  /** 기본 순서에서 미뤄진 부품 수 */ deferred: number; graph: SupportGraph | null;
  /** 구역 순서를 쓸 때(구역이 둘 이상이거나 똑같은 서브 조립이 있을 때)만: seq와 같은 칸의 구역 번호 · 블록 번호 (대칭 쌍 · 묶음이 넘지 않는 경계) */ zone?: number[]; block?: number[];
};

/**
 * 구역이 둘 이상이거나 똑같은 서브 조립이 있으면(한 벌씩 끝내야 해서) 구역 순서(아래 zoneOrder), 아니면 기본 순서에 받침 규칙만 얹은 것.
 * zones = assemblyZones(model) — 부르는 쪽(guided)이 넘겨요 (zones.ts가 이 파일의 supportGraph를 읽어서 여기서 부르지 않아요)
 */
export function guidedOrder(model: ModelInfo, zones?: AssemblyZones, options: { mergeBodyBlocks: boolean } = G.zoneOrder): GuidedOrder {
  const base = orderParts(model); const flat: Part[] = []; const unitOfBase: number[] = [];
  base.units.forEach((u, k) => { for (const p of u) { flat.push(p); unitOfBase.push(k); } });
  const n = flat.length; const graph = supportGraph(model);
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
  return { seq, unit, source: base.source, unsupported, deferred, graph };
}

/**
 * 구역 → 블록 → 판 한 장 높이의 층 → 방금 놓은 부품과 가까운 것.
 *  - 한 구역만 이어서 놓고, 구역 안에서는 블록(서브 조립 배치 · 본체의 단계)을 하나씩 끝내요. 똑같은 서브 조립의 복사본은 블록이 서로 달라서 한 벌씩 끝나요.
 *  - 둘째 벌부터는 첫 벌을 놓은 차례를 되풀이해요 (받침이 아직 없는 자리는 건너뛰었다가). 부품은 배치 안의 (부품 · 색 · 모델 순서) 자리로 맞대요.
 *    첫 벌은 모든 벌이 따라 할 수 있는 자리에서 시작하고, 차례를 아직 못 따라갈 벌은 다른 블록 뒤로 미뤄요.
 *  - mergeBody(설정 zoneOrder.mergeBodyBlocks, 단계와 서브 조립이 둘 다 있는 모델만): 구역의 본체 블록을 하나로 합치고 서브 조립을 먼저 고르며, 거리의 높이 차를 heightWeight배로 세요.
 *  - 블록 차례는 구역의 블록 차례를 따르되, 새 블록이 더 낮은 블록의 끼우는 길을 다 닫으면 낮은 블록부터 놓아요.
 *  - 층이 같으면, 가장 가까운 부품에서 zoneOrder.detourMm 안에 있는 후보 가운데 "아직 안 놓은 부품의 끼우는 길을 마지막으로 닫지 않는 것"을 먼저, 그다음 가까운 것, 기본 순서.
 *  - 받침이 늘 이겨요: 받침 없는 부품은 놓지 않아요. 구역에 놓을 수 있는 부품이 더 없으면 남은 부품은 두고 다음 구역으로 가고, 받침이 생기면 그 구역이 끝날 때 마무리해요.
 *  - 받침이 어디에서도 생기지 않는 덩어리(바닥과 이어지지 않는 것)만 제 구역 차례에 가장 낮은 것 하나를 받침 없이 놓고, 그것이 받치는 부품을 이어서 놓아요.
 */
function zoneOrder(model: ModelInfo, zones: AssemblyZones, flat: readonly Part[], source: SequenceSource, graph: SupportGraph | null, mergeBody: boolean): GuidedOrder {
  const n = model.instances.length; const w = worldBoxesOf(model);
  const partAt = new Array<Part>(n); const rank = new Int32Array(n).fill(n); flat.forEach((p, r) => { partAt[p.idx] = p; rank[p.idx] = r; });
  for (const p of makePartList(model)) partAt[p.idx] ??= p; // 단계가 일부에만 있으면 기본 순서에 빠지는 부품
  const center = new Float64Array(n * 3); const layer = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * 6; const p = partAt[i]!.pos;
    if (w && !Number.isNaN(w.box[o]!)) { for (let a = 0; a < 3; a++) center[i * 3 + a] = (w.box[o + a]! + w.box[o + 3 + a]!) / 2; layer[i] = Math.round(w.box[o + 1]! / SPATIAL_ORDER.layerMm); }
    else { for (let a = 0; a < 3; a++) center[i * 3 + a] = p?.[a] ?? 0; layer[i] = p ? Math.round(p[1] / SPATIAL_ORDER.layerMm) : 0; }
  }
  const blocks: { zone: number; parts: number[]; left: number }[] = []; const blockOf = new Int32Array(n);
  // 서브 조립 블록 = 한 배치의 부품이 빠짐없이 든 블록. 나머지(본체의 단계 · 높이 띠)는 본체 블록
  const subSize = new Map<number, number>(); for (const i of model.instances) if (i.submodel != null) subSize.set(i.submodel, (subSize.get(i.submodel) ?? 0) + 1);
  const isSub = (b: readonly number[]) => { const s = model.instances[b[0]!]!.submodel; return s != null && subSize.get(s) === b.length && b.every((k) => model.instances[k]!.submodel === s); };
  // 본체 합치기는 단계와 서브 조립이 둘 다 있는 모델만. 합친 본체는 목록의 끝에 둬서 서브 조립을 먼저 골라요
  const calm = mergeBody && new Set(model.instances.map((i) => i.step).filter((s) => typeof s === 'number')).size >= 2 && zones.zones.some((z) => z.blocks.some(isSub));
  zones.zones.forEach((z, zi) => {
    const body = calm ? z.blocks.filter((b) => !isSub(b)).flat() : [];
    for (const b of calm ? [...z.blocks.filter(isSub), ...(body.length ? [body] : [])] : z.blocks) { for (const k of b) blockOf[k] = blocks.length; blocks.push({ zone: zi, parts: b, left: b.length }); }
  });
  const placed = new Uint8Array(n); const ready = new Uint8Array(n);
  if (graph) ready.set(graph.floor); else ready.fill(1);
  const blockers = axisBlockers(model); const closes = blockers?.closes; const shut = blockers?.shut ?? new Uint8Array(n); // 1 = +축 길이 닫혔다 · 2 = −축 길이 닫혔다 (처음에는 바닥에 막힌 쪽만)
  /** i를 놓으면 두 축 길이 다 닫히는, 아직 안 놓은 부품 수 */
  const cost = (i: number) => { let c = 0; for (const [j, side] of closes?.[i] ?? []) if (!placed[j] && shut[j] !== 3 && (shut[j]! | side) === 3) c++; return c; };
  const seq: Part[] = []; const zone: number[] = []; const block: number[] = []; let unsupported = 0; let deferred = 0; let last = -1;
  const up = calm ? G.zoneOrder.heightWeight : 1; // 높이 차의 무게 — 한 층을 옆으로 먼저 채우게
  const distTo = (i: number) => (last < 0 ? 0 : Math.hypot(center[i * 3]! - center[last * 3]!, up * (center[i * 3 + 1]! - center[last * 3 + 1]!), center[i * 3 + 2]! - center[last * 3 + 2]!));
  const canPlace = (i: number) => !placed[i] && !!ready[i];
  /** list에서 지금 놓을 부품 (놓을 수 있는 것이 없으면 -1) */
  const pick = (list: readonly number[]): number => {
    let low = Infinity, near = Infinity;
    for (const i of list) { if (!canPlace(i) || layer[i]! > low) continue; const d = distTo(i); if (layer[i]! < low) { low = layer[i]!; near = d; } else if (d < near) near = d; }
    let best = -1, bc = 0, bd = 0;
    for (const i of list) {
      if (!canPlace(i) || layer[i] !== low) continue;
      const d = distTo(i); if (d > near + G.zoneOrder.detourMm) continue;
      const c = cost(i);
      if (best < 0 || c < bc || (c === bc && (d < bd - 1e-6 || (d < bd + 1e-6 && rank[i]! < rank[best]!)))) { best = i; bc = c; bd = d; }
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
    const t = template.get(g);
    if (t && t.lead !== b) { for (const q of t.slots) { const k = bySlot[b]![q]!; if (canPlace(k)) return k; } return pick(blocks[b]!.parts); }
    // 첫 벌은 다른 벌도 따라 할 수 있는 차례로: 모든 벌에서 바깥(바닥 · 다른 블록)에 닿는 자리이거나, 이미 놓은 제 부품에 닿는 부품부터
    const common = blocks[b]!.parts.filter((k) => canPlace(k) && (anchored(g, slot[k]!) || graph?.adj[k]!.some((nb) => blockOf[nb] === b && placed[nb])));
    return pick(common.length ? common : blocks[b]!.parts);
  };
  /** 묶음 g의 모든 벌에서 자리 q의 부품이 바닥이나, 그 벌 차례까지(같은 구역이나 앞 구역에) 놓일 바깥 부품에 닿는가 */
  const anchors = new Map<number, boolean>();
  const anchored = (g: number, q: number): boolean => {
    const key = g * n + q; let v = anchors.get(key);
    if (v === undefined) anchors.set(key, (v = blocks.every((_, b) => { if (groupOf[b] !== g) return true; const k = bySlot[b]![q]!; return !graph || !!graph.floor[k] || graph.adj[k]!.some((nb) => blockOf[nb] !== b && blocks[blockOf[nb]!]!.zone <= blocks[b]!.zone); })));
    return v;
  };
  const place = (i: number) => {
    const b = blockOf[i]!; placed[i] = 1; blocks[b]!.left--; last = i;
    if (groupOf[b]! >= 0) { const t = template.get(groupOf[b]!) ?? template.set(groupOf[b]!, { lead: b, slots: [] }).get(groupOf[b]!)!; if (t.lead === b) t.slots.push(slot[i]!); }
    if (rank[i] !== seq.length) deferred++;
    seq.push(partAt[i]!); zone.push(blocks[b]!.zone); block.push(b);
    if (graph) for (const nb of graph.adj[i]!) ready[nb] = 1;
    for (const [j, side] of closes?.[i] ?? []) shut[j] = shut[j]! | side;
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
  let current = -1; // 지금 쌓는 블록 — 놓을 수 있는 부품이 있는 동안 이 블록만 쌓아요
  zones.zones.forEach((z, zi) => {
    for (;;) {
      if (current < 0 || blocks[current]!.zone !== zi || !blocks[current]!.parts.some(canPlace)) {
        // 첫 벌과 같은 차례로 놓을 수 있을 때까지 그 복사본은 뒤로 (다른 블록이 없으면 그냥 시작)
        current = blocks.findIndex((b, i) => b.zone === zi && b.parts.some(canPlace) && follows(i));
        if (current < 0) current = blocks.findIndex((b) => b.zone === zi && b.parts.some(canPlace));
        // 새 블록을 시작하기 전에: 이 블록이 더 낮은 블록의 길을 다 닫으면 그 블록부터 (낮은 곳으로만 옮겨서 반드시 끝나요)
        while (current >= 0) { const j = shutBelow(current, z.indices); if (j === undefined) break; current = blockOf[j]!; }
      }
      if (current >= 0) { place(next(current)); continue; }
      // 마무리: 앞 구역에 남았던 부품 가운데 이제 받침이 생긴 것. 이것이 이 구역의 부품을 받칠 수도 있어서 다시 돌아요
      const rest = blocks.flatMap((b) => (b.zone < zi && b.left ? b.parts.filter(canPlace) : []));
      if (rest.length) { place(pick(rest)); continue; }
      // 받침이 어디에서도 생기지 않는 덩어리: 제 구역 차례에 가장 낮은 것 하나를 받침 없이 놓고, 그것이 받치는 부품을 이어서
      const lost = z.indices.filter((i) => !placed[i] && floating[i]);
      if (!lost.length) return;
      ready[lost.reduce((m, k) => (layer[k]! < layer[m]! || (layer[k] === layer[m] && rank[k]! < rank[m]!) ? k : m), lost[0]!)] = 1; unsupported++;
    }
  });
  let run = 0; const unit = block.map((b, i) => (i && b !== block[i - 1] ? ++run : run)); // 조립 단위 = 이어서 쌓은 블록
  return { seq, unit, source, unsupported, deferred, graph, zone, block };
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
