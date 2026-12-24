// 조립 시퀀스 "Sequential" (Cinematic Assembly): 부품이 하나씩(또는 작은 묶음으로) 차례로 나타나 결합한다. 템플릿 파일 밖의 독립 모듈 — 입력(모델 · 시간 · 옵션)에서 assemble 트랙들과 카메라 구도 계획을 낸다.
// P1에서 Exploded · Dynamic 같은 다른 시퀀스를 끼울 때 같은 입력 · 같은 출력(AssemblySequence)을 맞추면 되고, 템플릿(cinematic-assembly.ts)은 이 함수 하나만 부른다.
// 순수 · 결정적 (같은 입력 → 같은 출력). 숫자는 모두 ../../media-cinematic-assembly-config의 CAS_CONFIG (TBD).
//
// 순서: 사람이 정한 순서가 없으면 실제 조립 단계(Step) → 서브모델 → 공간 추정(아래 → 위). "추정 순서"는 검증된 순서가 아니라서 source에 남겨 화면이 구별해 보인다.
// 박자: 조립 단위(그룹)마다 중요한 부품(처음 나오는 종류 · 큰 부품 · 서브모델의 끝)은 따로 느리고 크게(feature), 반복되는 작은 부품은 빠르게 한꺼번에(burst). 모든 부품에 같은 연출을 되풀이하지 않는다.
// 카메라: 이웃한 그룹은 한 구도로 묶고 구도는 가려지지 않는 방위에서 모델 밖에 선다. 중요한 순간(feature)에만 가까운 구도(macro)로 바꾼다 — 구도 수 ≪ 부품 수.
import { CAS_CONFIG as C, type CasSpotlightLevel } from '../../media-cinematic-assembly-config';
import { APPROACH_CONFIG } from '../../media-approach-config';
import { ASSEMBLY_ZONES_CONFIG } from '../../media-assembly-zones-config';
import { worldBoxesOf } from '../approach';
import { boundsSphere } from '../camera';
import type { ModelInfo, ModelInstanceInfo } from '../evaluate';
import { createAnimationTrack } from '../ops';
import type { AnimationTrack, Bounds, CameraShot, Vec3 } from '../schema';

import type { AssemblySequence, SequenceInput, SequenceSource, SeqBeat, SeqGroup } from './types';
export type { AssemblySequence, SequenceInput, SequenceSource, SeqBeat, SeqGroup } from './types';

export type Part = { inst: ModelInstanceInfo; idx: number; pos: Vec3 | null; area: number; score: number };
export const posOf = (i: ModelInstanceInfo): Vec3 | null => (i.transform && i.transform.length >= 15 ? [i.transform[12]!, i.transform[13]!, i.transform[14]!] : null);
export const diagOf = (b: Bounds) => Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]);
const areaOf = (model: ModelInfo, i: ModelInstanceInfo): number => {
  const hit = i.part != null ? /(\d+)\s*x\s*(\d+)/i.exec(model.parts?.[i.part]?.name ?? '') : null;
  return hit ? Number(hit[1]) * Number(hit[2]) : 1;
};
const byPos = (a: Part, b: Part) => (a.pos?.[1] ?? Infinity) - (b.pos?.[1] ?? Infinity) || (a.pos?.[0] ?? 0) - (b.pos?.[0] ?? 0) || (a.pos?.[2] ?? 0) - (b.pos?.[2] ?? 0) || a.idx - b.idx;

/** 모델의 부품 목록 (순서 없음 — model.instances 그대로) */
export const makePartList = (model: ModelInfo): Part[] => model.instances.map((inst, idx) => ({ inst, idx, pos: posOf(inst), area: areaOf(model, inst), score: 0 }));
/**
 * 똑같은 서브 조립: 부품 · 색 구성이 같은 배치가 둘 이상. 배치(submodel 번호) → 묶음 번호. minParts보다 작은 배치와, 부품을 모르는 인스턴스가 있는 배치(같은지 알 수 없어요)는 넣지 않아요
 */
export function copyPlacements(model: ModelInfo, minParts: number = ASSEMBLY_ZONES_CONFIG.copyMinParts): Map<number, number> {
  const kinds = new Map<number, (string | null)[]>();
  for (const i of model.instances) if (i.submodel != null) (kinds.get(i.submodel) ?? kinds.set(i.submodel, []).get(i.submodel)!).push(i.part == null ? null : partKind(i));
  const same = new Map<string, number[]>();
  for (const [s, list] of kinds) if (list.length >= minParts && !list.includes(null)) { const key = list.sort().join(' '); (same.get(key) ?? same.set(key, []).get(key)!).push(s); }
  return new Map([...same.values()].filter((g) => g.length >= 2).flatMap((g, n) => g.map((s) => [s, n] as const)));
}
/** 부품 종류와 색 — 복사본을 맞대는 열쇠 */
export const partKind = (i: ModelInstanceInfo) => `${i.part}/${i.color ?? ''}`;

/** 순서를 정한 부품과 단위(unit — 나눌 수 없는 이웃 부품 묶음: 단계 · 서브모델 · 부품 하나) */
export function orderParts(model: ModelInfo): { units: Part[][]; source: SequenceSource } {
  const parts = makePartList(model);
  const steps = [...new Set(parts.map((p) => p.inst.step).filter((s): s is number => typeof s === 'number'))].sort((a, b) => a - b);
  if (steps.length >= 2) {
    const by = new Map<number, Part[]>(); for (const p of parts) if (typeof p.inst.step === 'number') (by.get(p.inst.step) ?? by.set(p.inst.step, []).get(p.inst.step)!).push(p);
    return { units: steps.map((s) => structuralOrder(model, by.get(s)!)), source: 'build-step' }; // 단계 순서는 그대로, 한 단계 안은 아래 → 위 · 안쪽 → 바깥 (분해 자리에서 오는 부품이 아직 떠 있는 이웃을 가로지르지 않게)
  }
  const subs = new Map<number | null, Part[]>(); for (const p of parts) (subs.get(p.inst.submodel ?? null) ?? subs.set(p.inst.submodel ?? null, []).get(p.inst.submodel ?? null)!).push(p);
  if ([...subs.keys()].filter((k) => k !== null).length >= 2) {
    const units = [...subs].map(([k, list]) => ({ k, list: structuralOrder(model, list) })).sort((a, b) => byPos(a.list[0]!, b.list[0]!) || (a.k ?? -1) - (b.k ?? -1));
    return { units: units.map((u) => u.list), source: 'submodel' };
  }
  return { units: structuralOrder(model, parts).map((p) => [p]), source: 'spatial' };
}

/**
 * 단계 · 서브모델이 없는 모델의 조립 순서 = "속을 쌓아 가는" 순서 (2026-12-22 — 겉모습 순서가 아니다):
 *  1) 아래에서 위로: 부품 상자 아래 면 높이를 플레이트 한 장(SPATIAL_ORDER.layerMm) 단위 층으로 (평가의 planFor와 같은 기준) — 아래층이 놓여야 위층을 받친다 (바닥에서 이어진 받침의 깊이를 높이로 어림한다)
 *  2) 같은 층 안에서는 안쪽(모델 가운데에 가까운 것 — 코어 · 구조)이 먼저, 바깥 껍데기가 나중
 *  3) 같으면 모델 순서. 상자를 모르면 부품 원점 높이 · 위치로 같은 규칙
 * 보이는 순서(바깥에서 보이는 면부터)로 정렬하지 않는다
 */
export const SPATIAL_ORDER = APPROACH_CONFIG.order;
export function structuralOrder(model: ModelInfo, parts: readonly Part[]): Part[] {
  const wb = worldBoxesOf(model); const b = model.bounds; const cx = (b.min[0] + b.max[0]) / 2, cz = (b.min[2] + b.max[2]) / 2;
  const key = (p: Part): [number, number] => {
    const o = p.idx * 6;
    if (wb && !Number.isNaN(wb.box[o]!)) return [Math.round(wb.box[o + 1]! / SPATIAL_ORDER.layerMm), Math.hypot((wb.box[o]! + wb.box[o + 3]!) / 2 - cx, (wb.box[o + 2]! + wb.box[o + 5]!) / 2 - cz)];
    return p.pos ? [Math.round(p.pos[1] / SPATIAL_ORDER.layerMm), Math.hypot(p.pos[0] - cx, p.pos[2] - cz)] : [Infinity, 0];
  };
  const keys = new Map(parts.map((p) => [p, key(p)] as const));
  return [...parts].sort((x, y) => { const a = keys.get(x)!, c = keys.get(y)!; return (a[0] === c[0] ? 0 : a[0] - c[0]) || a[1] - c[1] || x.idx - y.idx; });
}

/** 이웃한 단위를 n개 그룹으로 (부품 수가 비슷하게, 단위는 쪼개지 않는다) */
export function partition(units: Part[][], n: number): Part[][] {
  const total = units.reduce((s, u) => s + u.length, 0); const out: Part[][] = []; let acc = 0; let cur: Part[] = [];
  units.forEach((u, i) => {
    cur.push(...u); acc += u.length;
    const left = units.length - i - 1; const need = n - out.length - 1;
    if (out.length < n - 1 && (acc >= (total * (out.length + 1)) / n || left <= need) && cur.length) { out.push(cur); cur = []; }
  });
  if (cur.length) out.push(cur);
  return out;
}

/** 부품 중요도: 처음 나오는 종류 · 큰 부품(상위 15% 넓이) · 서브모델의 마지막 부품 · 그룹의 마지막 */
function scoreParts(groups: Part[][]): void {
  const I = C.beats.importance; const seen = new Set<number>(); const all = groups.flat();
  const areas = all.map((p) => p.area).sort((a, b) => a - b); const big = areas[Math.floor(areas.length * 0.85)] ?? Infinity;
  const lastOfSub = new Map<number, Part>(); for (const p of all) if (typeof p.inst.submodel === 'number') lastOfSub.set(p.inst.submodel, p);
  for (const g of groups) for (const p of g) {
    let s = 0;
    if (p.inst.part != null && !seen.has(p.inst.part)) { s += I.firstKind; seen.add(p.inst.part); }
    if (p.area >= big && big > 1) s += I.size;
    if (typeof p.inst.submodel === 'number' && lastOfSub.get(p.inst.submodel) === p) s += I.submodelEnd;
    p.score = s;
  }
  for (const g of groups) { const l = g[g.length - 1]; if (l) l.score += 0.5; }
}

/** 합이 정확히 total인 프레임 배분 (가중치 비례, 각 min 이상) */
export function split(total: number, weights: readonly number[], min: number): number[] {
  const n = weights.length; if (!n) return [];
  const m = Math.min(min, Math.floor(total / n)); const sum = weights.reduce((a, b) => a + b, 0) || n; const rest = total - m * n; let acc = 0; let given = 0;
  return weights.map((w, i) => { acc += w || 1; const end = i === n - 1 ? rest : Math.round((acc / sum) * rest); const f = m + end - given; given = end; return f; });
}

export type View = { yawDeg: number; elevationDeg: number };
/** 이 구도에서 가려지지 않는 방위: 놓인 부품 상자가 부품 중심 → 카메라 선을 막는 정도 + 앞 구도에서 크게 돌아간 것 · 영웅 방위에서 먼 것에 작은 감점. 카메라가 모델 상자 안이 되는 후보는 버린다 */
export function chooseView(model: ModelInfo, focus: Part[], placed: Part[], box: Bounds, kind: 'wide' | 'follow' | 'macro', prev: View | null, heroYaw: number, fill: number, targetYaw: number, opt: { baseElevationDeg?: number; yawStepDeg?: number; sampleBoxes?: number; occlusionWeight?: number; yawJumpPenalty?: number; yawTargetPenalty?: number } = {}): View {
  const prevYaw = prev ? prev.yawDeg : null;
  const K = C.camera; const sphere = boundsSphere(box); const yawStep = opt.yawStepDeg ?? K.yawStepDeg; const maxBoxes = opt.sampleBoxes ?? K.occlusion.sampleBoxes;
  const wb = worldBoxesOf(model);
  const pts = (focus.length > K.occlusion.sampleParts ? focus.filter((_, i) => i % Math.ceil(focus.length / K.occlusion.sampleParts) === 0) : focus).flatMap((p) => (p.pos ? [p.pos] : []));
  const obstacles = (placed.length > maxBoxes ? placed.filter((_, i) => i % Math.ceil(placed.length / maxBoxes) === 0) : placed).flatMap((p) => (wb && !Number.isNaN(wb.box[p.idx * 6]!) ? [p.idx] : []));
  const dist = Math.max(sphere.radius * 1.6, (sphere.radius / Math.tan((C.fov * Math.PI) / 360)) / Math.max(0.2, fill) * 0.9);
  const base = opt.baseElevationDeg ?? K.elevationDeg[kind]; const elevs = kind === 'wide' ? [base] : [base, base + 18, Math.max(6, base - 8)];
  let best: { v: View; s: number } | null = null;
  for (let yaw = 0; yaw < 360; yaw += yawStep) for (const el of elevs) {
    const a = (yaw * Math.PI) / 180, e = (el * Math.PI) / 180;
    const dir: Vec3 = [Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)];
    const cam: Vec3 = [sphere.center[0] + dir[0] * dist, sphere.center[1] + dir[1] * dist, sphere.center[2] + dir[2] * dist];
    const gap = K.insideGapMm; const inside = cam.every((v, k) => v > model.bounds.min[k]! - gap && v < model.bounds.max[k]! + gap);
    let occ = 0;
    if (wb && pts.length && obstacles.length) {
      let blocked = 0;
      for (const p of pts) { for (const o of obstacles) if (segmentHitsBox(p, cam, wb.box, o * 6)) { blocked++; break; } }
      occ = blocked / pts.length;
    }
    const dyaw = prevYaw === null ? 0 : Math.abs(((yaw - prevYaw + 540) % 360) - 180); const dhero = Math.abs(((yaw - heroYaw + 540) % 360) - 180);
    const dtar = Math.abs(((yaw - targetYaw + 540) % 360) - 180); const del = prev ? Math.abs(el - prev.elevationDeg) : 0;
    const s = -(inside ? 100 : 0) - occ * (opt.occlusionWeight ?? K.occlusion.weight) - dyaw * (opt.yawJumpPenalty ?? K.yawJumpPenalty) - dhero * K.heroYawBias - dtar * (opt.yawTargetPenalty ?? K.yawTargetPenalty) - del * K.elevJumpPenalty - Math.abs(el - base) * 0.004;
    if (!best || s > best.s + 1e-9) best = { v: { yawDeg: yaw, elevationDeg: el }, s };
  }
  return best!.v;
}
/** 선분 a → b가 (줄이지 않은) 상자 box[o..o+5]를 지나는가 — 시작점이 상자 안이면 그 상자는 막는 것으로 세지 않는다 (놓인 이웃 · 아래의 부품) */
export function segmentHitsBox(a: Vec3, b: Vec3, box: Float64Array, o: number): boolean {
  let t0 = 0, t1 = 1; let startInside = true;
  for (let k = 0; k < 3; k++) {
    const lo = box[o + k]!, hi = box[o + 3 + k]!; const d = b[k]! - a[k]!;
    if (a[k]! < lo || a[k]! > hi) startInside = false;
    if (Math.abs(d) < 1e-9) { if (a[k]! < lo || a[k]! > hi) return false; continue; }
    let u0 = (lo - a[k]!) / d, u1 = (hi - a[k]!) / d; if (u0 > u1) [u0, u1] = [u1, u0];
    t0 = Math.max(t0, u0); t1 = Math.min(t1, u1); if (t0 > t1) return false;
  }
  return !startInside;
}

/** 부품들의 상자 (아는 상자가 있으면 그 합, 없으면 위치 ± 여유) — 여유 · 최소 크기는 모델 대각선의 비율 */
export function boxOf(model: ModelInfo, list: readonly Part[], diag: number, flightUp: number): Bounds {
  const wb = worldBoxesOf(model); const pad = C.camera.pad * diag; const lo: Vec3 = [Infinity, Infinity, Infinity]; const hi: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const p of list) {
    const o = p.idx * 6;
    if (wb && !Number.isNaN(wb.box[o]!)) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k]!, wb.box[o + k]!); hi[k] = Math.max(hi[k]!, wb.box[o + 3 + k]!); }
    else if (p.pos) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k]!, p.pos[k]!); hi[k] = Math.max(hi[k]!, p.pos[k]!); }
  }
  if (!Number.isFinite(lo[0]!)) return { min: [...model.bounds.min] as Vec3, max: [...model.bounds.max] as Vec3 };
  const min = C.camera.minBoxFrac * diag;
  for (let k = 0; k < 3; k++) { lo[k] = lo[k]! - pad; hi[k] = hi[k]! + pad + (k === 1 ? flightUp : 0); const w = hi[k]! - lo[k]!; if (w < min) { const c = (hi[k]! + lo[k]!) / 2; lo[k] = c - min / 2; hi[k] = c + min / 2; } }
  return { min: lo, max: hi };
}
export const unionBox = (a: Bounds, b: Bounds): Bounds => ({ min: a.min.map((v, k) => Math.min(v, b.min[k]!)) as Vec3, max: a.max.map((v, k) => Math.max(v, b.max[k]!)) as Vec3 });

/** 조립 시퀀스 (Sequential) — 모델이 없거나 조립할 부품이 없으면 트랙 없는 빈 결과 */
export function sequentialPlan(o: SequenceInput): AssemblySequence {
  const { model, fps } = o; const diag = Math.max(1, diagOf(model.bounds));
  const ordered = orderParts(model);
  const empty: AssemblySequence = { tracks: [], shots: [], groups: [], beats: [], source: ordered.source, compositions: 0, featureCount: 0, individualParts: 0, lastArrival: 0, parts: 0 };
  const total = ordered.units.reduce((s, u) => s + u.length, 0);
  if (!total || o.frames < 4) return empty;
  const tail = Math.min(Math.round(C.spotlight.holdSeconds * fps) + 2, Math.floor(o.frames / 4));
  const A = o.frames - tail; // 마지막 부품이 놓이는 프레임 = A − 1
  const heroYaw = o.endView.yawDeg;
  // ── 그룹 수: 시간이 정한다 (한 그룹이 minSeconds 이상), 상한 max — fullBuild는 상한 없이 시간 · id 수만
  // 짧은 목표 길이(compact)에서도 그룹마다 따로 나오는 부품 하나(앞뒤 묶음 포함)는 들어가게 — 그룹은 적어지고 길어진다
  const minGroupS = o.compact && !o.fullBuild ? Math.max(C.groups.minSeconds, C.beats.featureSeconds + 2 * C.beats.burstMinSeconds) : C.groups.minSeconds;
  const timeCap = Math.max(1, Math.floor(A / fps / minGroupS));
  const G = Math.max(1, Math.min(ordered.units.length, o.fullBuild ? timeCap : Math.min(C.groups.max, timeCap), ordered.source === 'spatial' ? C.groups.spatialMax * (o.fullBuild ? 4 : 1) : Infinity));
  const groupParts = partition(ordered.units, G); scoreParts(groupParts);
  // ── 구도(composition): 이웃한 그룹을 한 구도로 — 합친 상자가 모델 대각선의 mergeDiag 이하이고 구도 시간이 minHold 이상이 되게
  const groupBoxes = groupParts.map((g) => boxOf(model, g, diag, 0));
  const comps: { groups: number[]; box: Bounds }[] = [];
  const mergeLimit = C.camera.mergeDiag * (o.compact ? 1.5 : 1);
  groupBoxes.forEach((b, gi) => {
    const last = comps[comps.length - 1]; const u = last ? unionBox(last.box, b) : b;
    if (last && diagOf(u) <= mergeLimit * diag) { last.groups.push(gi); last.box = u; } else comps.push({ groups: [gi], box: b });
  });
  // 너무 짧은 구도(시간이 minHold보다 짧은 것)는 이웃과 합친다 — 시간은 부품 수에 비례해 어림한다
  const parts = (c: { groups: number[] }) => c.groups.reduce((s, gi) => s + groupParts[gi]!.length, 0);
  const minHoldParts = (C.camera.minHoldSeconds / Math.max(1, A / fps)) * total * (o.compact ? 1.4 : 1);
  for (let i = 0; i < comps.length && comps.length > 1;) {
    if (parts(comps[i]!) < minHoldParts) { const j = i === 0 ? 1 : i - 1; const a = Math.min(i, j), b = Math.max(i, j); comps.splice(a, 2, { groups: [...comps[a]!.groups, ...comps[b]!.groups], box: unionBox(comps[a]!.box, comps[b]!.box) }); i = Math.max(0, a - 1); } else i++;
  }
  const compOf = new Map<number, number>(); comps.forEach((c, ci) => c.groups.forEach((gi) => compOf.set(gi, ci)));
  // ── 시간 배분: 구도가 바뀌는 곳에 카메라가 옮겨 갈 틈 → 그룹마다 부품 수 ^ weightPower ÷ 배속(처음 천천히 → 점점 빠르게)
  const travel = Math.max(2, Math.round(C.camera.travelSeconds * fps)); const gap = Math.round(travel * 0.6);
  const gaps = (comps.length - 1) * gap;
  const usable = Math.max(G * 2, A - gaps);
  let before = 0;
  const weights = groupParts.map((g) => { const p = g.length; const pos = (before + p / 2) / total; before += p; const speed = 1 + (C.pace.endSpeed - 1) * pos; return (p ** C.groups.weightPower) / speed; });
  const lens = split(usable, weights, Math.max(2, Math.round(minGroupS * fps)));
  // ── 박자와 트랙
  const sp = C.spotlight; const lead = Math.round(sp.leadSeconds * fps); const hold = Math.max(0, Math.min(Math.round(sp.holdSeconds * fps), tail - 2)); // 꼬리가 짧으면 하이라이트도 그 안에서 끝낸다 (마지막 프레임에 amount가 남지 않게)
  const spot = (): NonNullable<AnimationTrack['spotlight']> => ({ dim: sp.dim, strength: sp.strength[o.spotlight ?? 'normal'], lead, hold });
  const tracks: AnimationTrack[] = []; const beats: SeqBeat[] = []; const groups: SeqGroup[] = [];
  const featFrames = Math.max(3, Math.round(C.beats.featureSeconds * fps)); const burstMin = Math.max(2, Math.round(C.beats.burstMinSeconds * fps));
  let at = 0; let featureCount = 0; let individual = 0;
  const idsOf = (l: readonly Part[]) => l.map((p) => p.inst.id);
  const mk = (kind: SeqBeat['kind'], list: readonly Part[], gi: number, start: number, dur: number) => {
    const feature = kind === 'feature'; const F = feature ? C.flight.feature : C.flight.burst;
    tracks.push(createAnimationTrack({
      id: `${o.idPrefix}-b${tracks.length + 1}`, kind: 'assemble', name: 'Build up', unit: 'part', direction: 'above', distanceStuds: 400, distanceFit: F.distanceFit, order: ordered.source === 'build-step' ? 'build-step' : 'bottom-up',
      easing: 'ease-out', curve: F.curve, ...(feature ? { path: { kind: 'arc' as const, bulge: C.flight.feature.bulge } } : {}), spinDeg: 0, seed: o.seed, targetIds: idsOf(list), startFrame: start, durationFrames: Math.max(1, dur),
      maxMovingParts: kind === 'run' ? 3 : C.flight.maxMovingParts, reach: C.flight.reach, ...(o.spotlight ? { spotlight: spot() } : {}), // 하이라이트는 사람이 고를 때만 (기본 꺼짐 — 조립 중 부품이 밝아지는 것은 2026-12-22 주인이 문제로 짚었다)
    }));
    beats.push({ kind, ids: idsOf(list), group: gi, startFrame: start, durationFrames: Math.max(1, dur) });
  };
  // fullBuild: 개별로 나올 부품 수는 시간이 정한다 (한 부품 minPartSeconds 이상) — 넘치는 뒤쪽 부품은 묶음(burst)으로
  const perPart = Math.max(1, Math.round(C.beats.fullBuildMinPartSeconds * fps));
  let individualBudget = o.fullBuild ? Math.floor((0.85 * usable) / perPart) : 0;
  groupParts.forEach((list, gi) => {
    const w = lens[gi]!; const ci = compOf.get(gi)!;
    if (gi > 0 && compOf.get(gi - 1) !== ci) at += gap;
    const gs = at; at = gs + w;
    groups.push({ index: gi, parts: list.length, startFrame: gs, endFrame: gs + w, composition: ci });
    if (o.fullBuild) {
      const n = Math.min(list.length, individualBudget); individualBudget -= n; individual += n;
      const head = list.slice(0, n); const rest = list.slice(n);
      if (head.length && rest.length) { const hw = Math.max(2, Math.round((w * head.length) / list.length)); mk('run', head, gi, gs, hw); mk('burst', rest, gi, gs + hw, w - hw); }
      else mk(head.length ? 'run' : 'burst', head.length ? head : rest, gi, gs, w);
      return;
    }
    // 따로 나오는 부품: 점수 순 상위 featuresPerGroup (시간이 허락하는 만큼), 점수가 0이 아닌 것
    const room = Math.max(0, Math.floor(w / featFrames));
    const maxF = list.length < C.beats.minPartsToSplit ? 0 : Math.min(C.beats.featuresPerGroup, room, o.compact ? 1 : C.beats.featuresPerGroup);
    // 따로 나오는 부품은 그 사이의 묶음(burst)이 최소 시간을 갖는 만큼만: F개면 묶음은 최대 F + 1 구간
    let fit = maxF; while (fit > 0 && fit * featFrames + (fit + 1) * burstMin > w) fit--;
    const feats = [...list].filter((p) => p.score > 0).sort((a, b) => b.score - a.score || a.idx - b.idx).slice(0, fit).sort((a, b) => list.indexOf(a) - list.indexOf(b));
    if (!feats.length) { mk('burst', list, gi, gs, w); return; }
    featureCount += feats.length;
    // 그룹의 순서 그대로: [burst][feature][burst]…
    const segs: { kind: 'feature' | 'burst'; list: Part[] }[] = []; let cur: Part[] = [];
    for (const p of list) { if (feats.includes(p)) { if (cur.length) segs.push({ kind: 'burst', list: cur }); segs.push({ kind: 'feature', list: [p] }); cur = []; } else cur.push(p); }
    if (cur.length) segs.push({ kind: 'burst', list: cur });
    const fixed = segs.filter((s) => s.kind === 'feature').length * featFrames; const bursts = segs.filter((s) => s.kind === 'burst');
    const burstTotal = Math.max(bursts.length * 2, w - fixed);
    const bl = split(burstTotal, bursts.map((s) => s.list.length ** 0.7), Math.min(burstMin, Math.floor(burstTotal / Math.max(1, bursts.length))));
    const durs = segs.map((s) => (s.kind === 'feature' ? featFrames : bl[bursts.indexOf(s)]!));
    const over = durs.reduce((a, b) => a + b, 0) - w; if (over !== 0) durs[durs.length - 1] = Math.max(1, durs[durs.length - 1]! - over); // 반올림 오차 · 시간이 모자랄 때 끝을 맞춘다
    let t = gs; segs.forEach((s, k) => { mk(s.kind, s.list, gi, t, durs[k]!); t += durs[k]!; });
  });
  const lastArrival = Math.max(...tracks.map((t) => t.startFrame + t.durationFrames - 1));
  // ── 카메라 구도: 구도마다 하나 (+ 중요한 순간의 macro) + 마지막 와이드
  const shots: CameraShot[] = []; let prevView: View | null = null;
  const yawAt = (ci: number) => { const [a, b] = C.camera.yawSweepDeg; const u = comps.length > 1 ? ci / (comps.length - 1) : 0; return heroYaw + a + (b - a) * u; };
  const placedBefore = (gi: number) => groupParts.slice(0, gi).flat();
  const flightUp = C.flight.feature.distanceFit * diag * 0.4;
  const kindFill = (k: 'wide' | 'follow' | 'macro') => Math.min(0.95, C.camera.fill[k] * (o.closeCamera ? C.camera.closeFillBoost : 1));
  // 가까운 구도(macro): 시간을 macroMax칸으로 나눠 칸마다 점수가 가장 높은 feature 하나 — 한 곳에 몰리지 않게 (목표 길이 모드는 하나)
  const score = new Map(groupParts.flat().map((p) => [p.inst.id, p.score] as const));
  const slots = o.compact ? 1 : C.camera.macroMax; const macroBeats: SeqBeat[] = [];
  for (let k = 0; k < slots; k++) {
    const lo = (A * (k + 0.35)) / slots; const hi = (A * (k + 1)) / slots;
    const best = beats.filter((b) => b.kind === 'feature' && (score.get(b.ids[0]!) ?? 0) >= 1.5 && b.startFrame >= lo && b.startFrame < hi).sort((x, y) => (score.get(y.ids[0]!) ?? 0) - (score.get(x.ids[0]!) ?? 0) || x.startFrame - y.startFrame)[0];
    if (best) macroBeats.push(best);
  }
  comps.forEach((c, ci) => {
    const first = groups[c.groups[0]!]!; const lastG = groups[c.groups.at(-1)!]!;
    const focus = c.groups.flatMap((gi) => groupParts[gi]!); const placed = placedBefore(c.groups[0]!);
    const box = boxOf(model, focus, diag, flightUp);
    const v = chooseView(model, focus, placed, box, 'follow', prevView, heroYaw, kindFill('follow'), yawAt(ci)); prevView = v;
    const sign = ci % 2 ? -1 : 1;
    const settle = Math.round(C.camera.macroSeconds * fps * 0.3); const lead = Math.round(travel * 0.4); const room = Math.max(6, Math.round(travel * 0.3));
    const inside = macroBeats.filter((b) => b.startFrame >= first.startFrame && b.startFrame + b.durationFrames + settle + room <= lastG.endFrame);
    let from = first.startFrame;
    const pushShot = (frame: number, bx: Bounds, view: View, fill: number, drift: number, nextFrame: number) => shots.push({ frame, box: bx, yawDeg: view.yawDeg, elevationDeg: view.elevationDeg, fill, driftDeg: drift, travelFrames: Math.max(1, Math.min(travel, Math.max(1, nextFrame - frame - 1))) });
    for (const mb of inside) {
      const part = groupParts.flat().find((p) => p.inst.id === mb.ids[0])!;
      const mf = Math.max(from, mb.startFrame - lead);
      if (mf - from >= room) pushShot(from, box, v, kindFill('follow'), sign * C.camera.driftDeg * 0.5, mf);
      const mbox = boxOf(model, [part], diag * 0.5, flightUp * 0.5);
      const mv = chooseView(model, [part], placedBefore(mb.group), mbox, 'macro', v, heroYaw, kindFill('macro'), v.yawDeg + (ci % 2 ? -45 : 45));
      const back = mb.startFrame + mb.durationFrames + settle;
      pushShot(mf, mbox, mv, kindFill('macro'), -sign * C.camera.driftDeg * 0.4, back);
      from = back;
    }
    pushShot(from, box, v, kindFill('follow'), sign * C.camera.driftDeg, (ci < comps.length - 1 ? groups[comps[ci + 1]!.groups[0]!]!.startFrame : lastArrival));
  });
  // 마지막 와이드: 마지막 부품이 놓이면 완성 모델 전체로 물러난다 (Reveal 장면의 처음 자세와 같다 — 이어서 공개한다)
  const wideFrame = Math.min(o.frames - 1, Math.max(shots.at(-1)!.frame + 1, lastArrival - Math.round(travel * 0.5)));
  shots.push({ frame: wideFrame, box: { min: [...model.bounds.min] as Vec3, max: [...model.bounds.max] as Vec3 }, yawDeg: o.endView.yawDeg, elevationDeg: o.endView.elevationDeg, fill: o.endView.fill, driftDeg: 0, travelFrames: 1 });
  // 프레임이 엄격히 늘어나게 (같은 프레임의 구도는 뒤의 것을 쓴다) · travelFrames가 앞 구도와 겹치지 않게
  const clean: CameraShot[] = [];
  for (const s of shots) { const p = clean[clean.length - 1]; if (p && s.frame <= p.frame) { clean[clean.length - 1] = { ...s, frame: p.frame }; continue; } clean.push(s); }
  clean.forEach((s, i) => { const n = clean[i + 1]; if (n) s.travelFrames = Math.max(1, Math.min(s.travelFrames ?? travel, n.frame - s.frame - 1)); });
  return { tracks, shots: clean, groups, beats, source: ordered.source, compositions: comps.length, featureCount, individualParts: individual, lastArrival, parts: total };
}
