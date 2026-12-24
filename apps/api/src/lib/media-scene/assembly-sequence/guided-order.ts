// Guided의 순서 (설계서 H1 · H2): 단계 → 서브모델 → 구조(아래에서 위 · 안에서 밖)의 기본 순서(sequential의 orderParts)를 지키되, 새로 놓이는 부품은 이미 놓인 부품이나 바닥에 닿아 있게 다시 고른다
// (받침 없는 부품 금지). 닿음 = connections.json의 연결(model.links) ∪ 부품 상자(바깥 상자)가 support.toleranceMm 안으로 맞닿은 것. 순수 · 결정적.
//
// 방법: 우선순위가 기본 순서의 번호인 최소 힙. 바닥에 닿은 부품(과 연결로 이어진 이웃)이 "놓을 수 있는 부품"이고, 놓을 때마다 그 이웃이 놓을 수 있게 된다.
// 기본 순서가 이미 받침을 지키고 있으면 결과가 기본 순서 그대로다 — 받침이 아직 없는 부품(뒤 단계의 부품이 받치는 것)만 받치는 부품 바로 뒤로 미뤄진다. 이웃이 하나도 없는 부품(받침을 알 수 없는 것)은 기본 순서의 자리에서 "받침 없음"으로 센다.
import { GUIDED_CONFIG as G } from '../../media-assembly-guided-config';
import { worldBoxesOf } from '../approach';
import type { ModelInfo } from '../evaluate';
import { orderParts, type Part } from './sequential';
import type { SequenceSource } from './types';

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
};

export function guidedOrder(model: ModelInfo): GuidedOrder {
  const base = orderParts(model); const flat: Part[] = []; const unitOfBase: number[] = [];
  base.units.forEach((u, k) => { for (const p of u) { flat.push(p); unitOfBase.push(k); } });
  const n = flat.length; const graph = supportGraph(model);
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
