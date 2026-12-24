// 조립 구역 나누기: "물체 → 장(章)" 두 단계. 순서를 정하는 쪽(guided) · 카메라 · 지표가 같은 표를 읽어요.
// 순수 · 결정적 — 입력은 ModelInfo뿐이고 시간을 몰라요. 동률은 모두 model.instances의 칸 번호로 가려요 (인스턴스 id의 값은 연결을 찾는 데만 써요).
//
//  1) 물체 = 닿음 그래프(supportGraph: 연결 ∪ 상자 닿음)의 연결 성분. 작은 성분은 같은 서브모델이 가장 많이 든 물체, 없으면 가장 가까운 물체에 붙여요.
//     부품 상자를 모르면 서브모델 배치가 물체예요 (연결만으로는 성분이 잘게 부서져서 쓰지 않아요).
//  2) 블록(쪼개지 않는 단위) = 서브 조립 배치 하나. 본체는 단계 하나, 단계가 없으면 브릭 한 장 높이의 띠 하나. 똑같은 배치(부품 · 색 구성이 같은 것)는 아무리 커도 본체로 보지 않아요 — 한 벌씩 끝나야 해요.
//  3) 큰 물체는 블록 차례를 이어진 구간(장)으로 잘라요. 4) 작은 물체는 이웃한 것끼리 묶어요. 5) 넘치면 이웃을 합치기만 해요.
import { ASSEMBLY_ZONES_CONFIG as C } from '../../media-assembly-zones-config';
import { worldBoxesOf } from '../approach';
import type { ModelInfo } from '../evaluate';
import { supportGraph } from './guided-order';
import { copyPlacements, makePartList, orderParts, posOf, structuralOrder } from './sequential';

export type AssemblyZone = {
  /** 조립 차례 (0부터) */
  index: number;
  /** 이 구역에 든 물체 번호 (조립 차례대로 0부터. 작은 물체 묶음이면 여럿, 한 물체의 장들은 같은 번호) */
  objects: number[];
  /** 부품(model.instances의 칸) — 블록 차례, 블록 안은 아래 → 위 · 안 → 밖 */
  indices: number[];
  /** 쪼개지 않는 블록 (indices를 차례대로 나눈 것) */
  blocks: number[][];
};
export type AssemblyZones = {
  /** 조립 차례대로. 1개이거나 3 ~ 10개 (부품이 없으면 0개) */
  zones: AssemblyZone[];
  /** 부품(model.instances의 칸)마다 구역 번호 */
  zoneOf: number[];
};
export type AssemblyZonesOptions = { /** 구역 수 상한 (길이가 짧을 때 이웃을 더 합쳐요. 3보다 작으면 구역 하나) */ maxZones?: number };

type Group = { objects: number[]; blocks: number[][] };
type Zoned = Group & { /** 장으로 자른 조각이 아니라 물체 통째 */ whole: boolean };

const sizeOf = (g: Group) => g.blocks.reduce((s, b) => s + b.length, 0);
const join = (a: Zoned, b: Zoned): Zoned => ({ objects: [...new Set([...a.objects, ...b.objects])], blocks: [...a.blocks, ...b.blocks], whole: a.whole && b.whole });

function result(model: ModelInfo, groups: Group[]): AssemblyZones {
  const zoneOf = new Array<number>(model.instances.length).fill(0);
  const zones = groups.map((g, index) => {
    const indices = g.blocks.flat(); for (const k of indices) zoneOf[k] = index;
    return { index, objects: g.objects, indices, blocks: g.blocks };
  });
  return { zones, zoneOf };
}
/**
 * 나눌 것이 없는 모델(부품이 적거나 근거가 없음)의 구역 하나: 순서는 지금 guided의 기본 순서 그대로.
 * 단계가 일부 부품에만 있으면 orderParts가 나머지를 빼므로, 빠진 부품을 마지막 블록으로 붙여요. 똑같은 배치는 단계를 건너 한 블록으로 모아요
 */
function single(model: ModelInfo): AssemblyZones {
  const blocks = orderParts(model).units.map((u) => u.map((p) => p.idx));
  const seen = new Set(blocks.flat()); const rest = makePartList(model).filter((p) => !seen.has(p.idx));
  if (rest.length) blocks.push(structuralOrder(model, rest).map((p) => p.idx));
  const copies = copyPlacements(model); const whole = new Map<string, number[]>();
  blocks.forEach((u, n) => { for (const k of u) { const s = model.instances[k]!.submodel; const key = s != null && copies.has(s) ? `s${s}` : `u${n}`; (whole.get(key) ?? whole.set(key, []).get(key)!).push(k); } });
  return result(model, [{ objects: [0], blocks: [...whole.values()] }]);
}

/** 부품마다 세계 상자 [minX..maxZ]. 상자를 모르는 부품은 원점 한 점, 위치도 모르면 NaN */
function boxesOf(model: ModelInfo): Float64Array {
  const w = worldBoxesOf(model); const out = new Float64Array(model.instances.length * 6).fill(NaN);
  model.instances.forEach((inst, i) => {
    const o = i * 6;
    if (w && !Number.isNaN(w.box[o]!)) { out.set(w.box.subarray(o, o + 6), o); return; }
    const p = posOf(inst); if (p) out.set([...p, ...p], o);
  });
  return out;
}

/** 물체의 씨앗이 되는 성분 목록 (성분은 첫 부품 차례, 성분 안은 칸 번호 차례) */
function components(model: ModelInfo, subCount: number): number[][] {
  const n = model.instances.length;
  const graph = worldBoxesOf(model) ? supportGraph(model) : null;
  if (graph) {
    const seen = new Uint8Array(n); const out: number[][] = [];
    for (let s = 0; s < n; s++) {
      if (seen[s]) continue;
      const list = [s]; seen[s] = 1;
      for (let h = 0; h < list.length; h++) for (const nb of graph.adj[list[h]!]!) if (!seen[nb]) { seen[nb] = 1; list.push(nb); }
      out.push(list.sort((a, b) => a - b));
    }
    return out;
  }
  if (subCount < 2) return [model.instances.map((_, i) => i)];
  const by = new Map<number | null, number[]>();
  model.instances.forEach((inst, i) => { const s = inst.submodel ?? null; const l = by.get(s); if (l) l.push(i); else by.set(s, [i]); });
  return [...by.values()];
}

/** 부품마다 물체 번호 (큰 성분부터 0) */
function objectsOf(model: ModelInfo, comps: number[][], box: Float64Array): Int32Array {
  const objOf = new Int32Array(model.instances.length).fill(-1);
  const big = comps.filter((c) => c.length >= C.minObjectParts).sort((a, b) => b.length - a.length || a[0]! - b[0]!);
  if (!big.length) return objOf.fill(0);
  big.forEach((c, o) => { for (const k of c) objOf[k] = o; });
  const votesOfSub = new Map<number, Map<number, number>>(); // 서브모델 → 물체별 부품 수
  big.forEach((c, o) => { for (const k of c) { const s = model.instances[k]!.submodel; if (s == null) continue; const m = votesOfSub.get(s) ?? votesOfSub.set(s, new Map()).get(s)!; m.set(o, (m.get(o) ?? 0) + 1); } });
  const anchors = big.flat();
  const gap2 = (a: number, b: number) => { let d = 0; for (let x = 0; x < 3; x++) { const v = (box[a * 6 + x]! + box[a * 6 + 3 + x]! - box[b * 6 + x]! - box[b * 6 + 3 + x]!) / 2; d += v * v; } return d; };
  for (const c of comps) {
    if (c.length >= C.minObjectParts) continue;
    const votes = new Map<number, number>();
    for (const k of c) { const s = model.instances[k]!.submodel; for (const [o, v] of (s == null ? undefined : votesOfSub.get(s)) ?? []) votes.set(o, (votes.get(o) ?? 0) + v); }
    let best = 0;
    if (votes.size) best = [...votes].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]![0];
    else { let bd = Infinity; for (const k of c) for (const a of anchors) { const d = gap2(k, a); if (d < bd) { bd = d; best = objOf[a]!; } } }
    for (const k of c) objOf[k] = best;
  }
  return objOf;
}

/**
 * 블록 차례를 이어진 K개 이하의 장으로. 값 = Σ 부품 수 × (구간 상자 대각선 ÷ 모델 대각선)² + 크기 고르기 벌점 (동적계획).
 * 시작점 a를 앞에서부터 한 번만 훑고 상자를 늘려 가요 (블록이 많아도 표를 저장하지 않아요)
 */
function chapters(blocks: number[][], K: number, box: Float64Array, diag: number): number[][][] {
  const m = blocks.length; const size = blocks.reduce((s, b) => s + b.length, 0); const even = size / K;
  const minCount = Math.max(C.minObjectParts, even * C.minChapterShare);
  const bb = blocks.map((ks) => {
    const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (const k of ks) for (let x = 0; x < 3; x++) { const lo = box[k * 6 + x]!, hi = box[k * 6 + 3 + x]!; if (lo < b[x]!) b[x] = lo; if (hi > b[x + 3]!) b[x + 3] = hi; }
    return b;
  });
  const cost = Array.from({ length: K + 1 }, () => new Float64Array(m + 1).fill(Infinity)); const from = Array.from({ length: K + 1 }, () => new Int32Array(m + 1).fill(-1));
  cost[0]![0] = 0;
  for (let a = 0; a < m; a++) {
    if (!cost.some((row) => row[a]! < Infinity)) continue;
    const u = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; let count = 0;
    for (let b = a + 1; b <= m; b++) {
      const add = bb[b - 1]!; count += blocks[b - 1]!.length;
      for (let x = 0; x < 3; x++) { if (add[x]! < u[x]!) u[x] = add[x]!; if (add[x + 3]! > u[x + 3]!) u[x + 3] = add[x + 3]!; }
      if (count < minCount) continue;
      let d2 = 0; for (let x = 0; x < 3; x++) { const e = u[x + 3]! - u[x]!; if (e > 0) d2 += e * e; }
      const seg = count * (d2 / (diag * diag)) + C.evenWeight * even * ((count - even) / even) ** 2;
      for (let k = 1; k <= K; k++) { const v = cost[k - 1]![a]! + seg; if (v < cost[k]![b]! - 1e-12) { cost[k]![b] = v; from[k]![b] = a; } }
    }
  }
  let k = K; while (k > 0 && cost[k]![m] === Infinity) k--;
  if (!k) return [blocks];
  const out: number[][][] = [];
  for (let b = m; k > 0; k--) { const a = from[k]![b]!; out.unshift(blocks.slice(a, b)); b = a; }
  return out;
}

export function assemblyZones(model: ModelInfo, options: AssemblyZonesOptions = {}): AssemblyZones {
  const n = model.instances.length;
  if (!n) return { zones: [], zoneOf: [] };
  if (n < C.minParts) return single(model);
  const asked = options.maxZones;
  const maxZones = asked !== undefined && Number.isFinite(asked) ? Math.min(C.maxZones, Math.floor(asked)) : C.maxZones;
  const limit = maxZones < C.minZones ? 1 : maxZones; // 구역 수는 1이거나 3 이상

  const subSize = new Map<number, number>();
  for (const i of model.instances) if (i.submodel != null) subSize.set(i.submodel, (subSize.get(i.submodel) ?? 0) + 1);
  const hasSteps = new Set(model.instances.map((i) => i.step).filter((s) => typeof s === 'number')).size >= 2;
  if (!worldBoxesOf(model) && !hasSteps && subSize.size < 2) return single(model); // 나눌 근거가 없어요

  const box = boxesOf(model);
  const objOf = objectsOf(model, components(model, subSize.size), box);
  const target = Math.max(C.targetMinParts, Math.round(n / C.targetDivisor));
  const mainSub = [...subSize].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? null;
  const copies = copyPlacements(model);
  const isBody = (s: number | null | undefined) => s == null || (!copies.has(s) && (s === mainSub || subSize.get(s)! > target * C.bodyTargetFactor));

  // 서브 조립 배치는 통째로 한 물체에 (가장 많이 든 물체)
  const bySub = new Map<number, number[]>();
  model.instances.forEach((i, k) => { if (!isBody(i.submodel)) { const l = bySub.get(i.submodel!); if (l) l.push(k); else bySub.set(i.submodel!, [k]); } });
  for (const ks of bySub.values()) {
    const votes = new Map<number, number>(); for (const k of ks) votes.set(objOf[k]!, (votes.get(objOf[k]!) ?? 0) + 1);
    const to = [...votes].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]![0]; for (const k of ks) objOf[k] = to;
  }

  const objects: number[][] = []; for (let k = 0; k < n; k++) (objects[objOf[k]!] ??= []).push(k);
  const stepOf = (k: number) => model.instances[k]!.step ?? Infinity;
  const floorY = model.bounds.min[1];
  const lowY = (ks: number[]) => ks.reduce((y, k) => { const v = box[k * 6 + 1]!; return v < y ? v : y; }, Infinity);
  const layerOf = (y: number) => (Number.isFinite(y) ? Math.floor((y - floorY + C.bandToleranceMm) / C.bandMm) : 0);
  const num = (a: number, b: number) => (a === b ? 0 : a < b ? -1 : 1); // Infinity끼리도 0
  // 물체 차례: 단계가 있으면 설명서 순서(첫 단계), 없으면 큰 것부터
  const ordered = objects
    .flatMap((ks, o) => (ks ? [{ ks, o, first: hasSteps ? ks.reduce((s, k) => Math.min(s, stepOf(k)), Infinity) : 0 }] : []))
    .sort((a, b) => num(a.first, b.first) || b.ks.length - a.ks.length || a.o - b.o);

  const parts = makePartList(model);
  const b = model.bounds; const diag = Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) || 1;
  const raw: Zoned[] = [];
  ordered.forEach(({ ks }, object) => {
    const blocks = new Map<string, number[]>();
    for (const k of ks) {
      const s = model.instances[k]!.submodel;
      const key = !isBody(s) ? `s${s}` : hasSteps ? `t${stepOf(k)}` : `l${layerOf(lowY([k]))}`;
      const l = blocks.get(key); if (l) l.push(k); else blocks.set(key, [k]);
    }
    const seq = [...blocks.values()]
      .map((list) => { const y = lowY(list); return { list, first: hasSteps ? list.reduce((s, k) => Math.min(s, stepOf(k)), Infinity) : layerOf(y), y, sub: model.instances[list[0]!]!.submodel ?? -1 }; })
      .sort((p, q) => num(p.first, q.first) || num(p.y, q.y) || p.sub - q.sub || p.list[0]! - q.list[0]!)
      .map((blk) => structuralOrder(model, blk.list.map((k) => parts[k]!)).map((p) => p.idx));
    const large = ks.length > Math.max(n * C.splitShare, target * C.splitTargetFactor);
    const K = large ? Math.min(seq.length, C.maxChapters, Math.max(2, Math.round(ks.length / target))) : 1;
    const cut = K > 1 ? chapters(seq, K, box, diag) : [seq];
    for (const c of cut) raw.push({ objects: [object], blocks: c, whole: cut.length === 1 });
  });

  // 작은 물체는 차례가 이웃한 작은 물체끼리
  const groups: Zoned[] = [];
  for (const z of raw) {
    const last = groups[groups.length - 1];
    if (last && last.whole && z.whole && sizeOf(z) < C.minZoneParts && sizeOf(last) < C.minZoneParts) groups[groups.length - 1] = join(last, z);
    else groups.push(z);
  }
  // 넘치면 가장 작은 이웃 쌍부터 합쳐요 (경계를 새로 긋지 않아요)
  while (groups.length > limit) {
    let at = 0; let best = Infinity;
    for (let i = 0; i + 1 < groups.length; i++) { const s = sizeOf(groups[i]!) + sizeOf(groups[i + 1]!); if (s < best) { best = s; at = i; } }
    groups.splice(at, 2, join(groups[at]!, groups[at + 1]!));
  }
  // 셋이 안 되면 하나로. 만든 블록은 그대로 둬요 (서브 조립 복사본이 섞이지 않게)
  if (groups.length > 1 && groups.length < C.minZones) return result(model, [groups.reduce(join)]);
  return result(model, groups);
}
