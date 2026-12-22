// 띠(band) 시퀀스의 공통 뼈대 — Directional · Layer · Wave가 같이 쓴다. 모듈은 "부품을 어떻게 묶고(띠) 띠마다 어느 쪽에서 얼마나 날아오는가"만 정하고,
// 이 파일이 시간표(띠마다 트랙 하나, 이웃한 띠는 조금 겹쳐 시작) · 카메라 구도(이웃한 띠를 한 구도로, 가려지지 않는 방위) · beats / groups를 만든다.
// 순수 · 결정적. 숫자는 ../../media-assembly-sequence-config (TBD). 구도는 sequential.ts의 chooseView · boxOf를 그대로 쓴다 (가려짐 · 모델 안쪽 카메라 회피).
import { ASEQ_CONFIG as C } from '../../media-assembly-sequence-config';
import { CAS_CONFIG as CAS } from '../../media-cinematic-assembly-config';
import { worldBoxesOf } from '../approach';
import type { ModelInfo } from '../evaluate';
import { createAnimationTrack } from '../ops';
import type { AnimationDirection, AnimationTrack, Bounds, CameraShot, Vec3 } from '../schema';
import { boxOf, chooseView, split, unionBox, type Part, type View } from './sequential';
import { withTrackSettings } from './settings';
import { emptySequence, type AssemblySequence, type SeqBeat, type SeqGroup, type SequenceInput, type SequenceSource } from './types';

const K = C.band;
export type Dir = { name: AnimationDirection; vec: Vec3 | null };
/** 이름 있는 방향의 단위 벡터 (evaluate의 DIRS와 같다: 오는 쪽) */
export const DIR_VEC: Readonly<Record<Exclude<AnimationDirection, 'outward'>, Vec3>> = { above: [0, 1, 0], below: [0, -1, 0], left: [-1, 0, 0], right: [1, 0, 0], front: [0, 0, 1], back: [0, 0, -1] };
/** 방위각 · 높이각 → 오는 쪽의 단위 벡터 (0 = 앞(+z), 90 = 오른쪽(+x), 높이 90 = 위) */
export function angleVec(angleDeg: number, elevationDeg: number): Vec3 {
  const a = (angleDeg * Math.PI) / 180, e = (elevationDeg * Math.PI) / 180;
  const v: Vec3 = [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)];
  return v.map((x) => (Math.abs(x) < 1e-12 ? 0 : x)) as Vec3;
}
/** 맞춤 벡터에 가장 가까운 이름 (옛 코드가 읽는 direction 필드용) */
export function nearestDirection(v: Vec3): Exclude<AnimationDirection, 'outward'> {
  const ax = Math.abs(v[0]), ay = Math.abs(v[1]), az = Math.abs(v[2]);
  return ay >= ax && ay >= az ? (v[1] >= 0 ? 'above' : 'below') : ax >= az ? (v[0] >= 0 ? 'right' : 'left') : v[2] >= 0 ? 'front' : 'back';
}

/** 부품의 가운데 (상자를 알면 상자 가운데, 아니면 위치, 둘 다 모르면 null) */
export function centerOf(model: ModelInfo, p: Part): Vec3 | null {
  const w = worldBoxesOf(model); const o = p.idx * 6;
  if (w && !Number.isNaN(w.box[o]!)) return [(w.box[o]! + w.box[o + 3]!) / 2, (w.box[o + 1]! + w.box[o + 4]!) / 2, (w.box[o + 2]! + w.box[o + 5]!) / 2];
  return p.pos;
}
export const modelCenter = (b: Bounds): Vec3 => [0, 1, 2].map((k) => (b.min[k]! + b.max[k]!) / 2) as Vec3;
export const diagOf = (b: Bounds) => Math.max(1, Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]));
/** 모델 상자 모서리를 방향 d에 내린 가장 큰 값 (d 쪽 가장 바깥) */
export const maxProjection = (b: Bounds, d: Vec3): number => {
  let m = -Infinity;
  for (const x of [b.min[0], b.max[0]]) for (const y of [b.min[1], b.max[1]]) for (const z of [b.min[2], b.max[2]]) m = Math.max(m, x * d[0] + y * d[1] + z * d[2]);
  return m;
};

export type BandSpec = {
  /** 순서의 출처 (순서를 사람이 정한 것이 아니면 spatial) */
  source: SequenceSource;
  /** 띠들 (순서대로 조립) — 비어 있지 않은 것만 */
  bands: Part[][];
  /** 띠 b의 비행: 오는 쪽 (name + 맞춤 벡터) · 이동 거리 (모델 대각선의 비율 = 트랙 distanceFit) */
  dir: Dir; fitOf: (band: Part[], index: number) => number;
  /** 띠 사이 쉼 (프레임) · 띠 시간이 겹치는 비율 · 띠 안 부품 시간차 · 띠 하나의 가장 짧은 시간 (초) · 띠 수 위쪽 한도 */
  gap?: number; overlap?: number; stagger?: number; minSeconds?: number; maxBands?: number;
  /** 시간 가중치의 지수 (띠 시간 ∝ 부품 수 ^ power) */
  weightPower?: number; name?: string; idTag: string;
};

/** 띠 시퀀스: 모델이 없거나 조립할 부품이 없으면 트랙 없는 빈 결과. bands가 maxBands · 시간 한도보다 많으면 이웃한 띠를 합친다 */
export function bandPlan(o: SequenceInput, spec: BandSpec): AssemblySequence {
  const { model, fps } = o; const S = o.settings ?? {};
  const total = spec.bands.reduce((n, b) => n + b.length, 0);
  if (!total || o.frames < 6) return emptySequence(spec.source);
  const diag = diagOf(model.bounds); const center = modelCenter(model.bounds); void center;
  const tail = Math.min(Math.round(K.tailSeconds * fps), Math.floor(o.frames / 4));
  const window = Math.max(4, o.frames - tail); // 마지막 띠의 마지막 부품이 놓이는 프레임 = window − 1
  const minS = spec.minSeconds ?? K.groupMinSeconds; const gap = spec.gap ?? 0; const overlap = spec.overlap ?? K.overlap;
  const timeCap = Math.max(1, Math.floor(window / fps / minS));
  const cap = Math.max(1, Math.min(spec.maxBands ?? K.groupMax, timeCap));
  const bands = cap < spec.bands.length ? mergeBands(spec.bands, cap) : spec.bands;
  const n = bands.length;
  const usable = Math.max(n * 2, window - (n - 1) * gap);
  const lens = split(usable, bands.map((b) => b.length ** (spec.weightPower ?? K.weightPower)), Math.max(3, Math.min(Math.round(minS * fps), Math.floor(usable / n))));
  const spotlightLevel = S.spotlight === 'off' ? undefined : S.spotlight ?? o.spotlight; const sp = C.spotlight;
  const lead = Math.round(sp.leadSeconds * fps); const hold = Math.max(0, Math.min(Math.round(sp.holdSeconds * fps), Math.floor(tail / 2)));
  const stagger = S.stagger ?? spec.stagger ?? K.partStagger; const curve = K.curve;
  const tracks: AnimationTrack[] = []; const beats: SeqBeat[] = []; const groups: SeqGroup[] = [];
  let at = 0; const starts: number[] = []; const ends: number[] = [];
  bands.forEach((list, gi) => {
    const len = lens[gi]!; const gs = at; at = gs + len + gap; starts.push(gs); ends.push(gs + len);
    const dur = Math.max(1, Math.min(Math.round(len * (1 + overlap)), window - gs));
    const ids = list.map((p) => p.inst.id);
    const t = createAnimationTrack({
      id: `${o.idPrefix}-${spec.idTag}${gi + 1}`, kind: 'assemble', name: spec.name ?? 'Build up', unit: 'part', direction: spec.dir.name, distanceStuds: 1000, distanceFit: Math.max(0.02, Math.min(K.maxFit, spec.fitOf(list, gi))),
      order: spec.source === 'build-step' ? 'build-step' : 'bottom-up', easing: 'ease-out', curve, spinDeg: 0, seed: o.seed, targetIds: ids, startFrame: gs, durationFrames: dur, maxMovingParts: K.maxMovingParts, stagger,
      ...(spec.dir.vec ? { directionVec: spec.dir.vec } : {}), reach: C.band.reach, ...(spotlightLevel ? { spotlight: { dim: sp.dim, strength: sp.strength[spotlightLevel], lead, hold } } : {}),
    });
    tracks.push(withTrackSettings(t, S));
    beats.push({ kind: 'burst', ids, group: gi, startFrame: gs, durationFrames: dur });
    groups.push({ index: gi, parts: list.length, startFrame: gs, endFrame: gs + len, composition: 0 });
  });
  const lastArrival = Math.max(...tracks.map((t) => t.startFrame + t.durationFrames - 1));
  // ── 카메라: 이웃한 띠를 한 구도로 (합친 상자가 모델 대각선의 mergeDiag 이하) — 시간이 짧은 구도는 이웃과 합친다 · 구도마다 가려지지 않는 방위
  // 구도 상자 = 띠의 상자 + 날아오는 길의 앞쪽 일부 (flightBoxFrac) — 날아오는 부품이 화면 밖으로 나가지 않게
  const flightVec: Vec3 = spec.dir.vec ?? DIR_VEC[spec.dir.name as keyof typeof DIR_VEC] ?? [0, 1, 0];
  const boxes = bands.map((b, i) => {
    const base = boxOf(model, b, diag, 0); const f = Math.min(K.maxFit, spec.fitOf(b, i)) * diag * K.flightBoxFrac; const d = flightVec.map((v) => v * f);
    return unionBox(base, { min: base.min.map((v, k) => v + d[k]!) as Vec3, max: base.max.map((v, k) => v + d[k]!) as Vec3 });
  });
  const comps: { groups: number[]; box: Bounds }[] = [];
  boxes.forEach((b, gi) => { const last = comps[comps.length - 1]; const u = last ? unionBox(last.box, b) : b; if (last && diagOf(u) <= K.mergeDiag * diag) { last.groups.push(gi); last.box = u; } else comps.push({ groups: [gi], box: b }); });
  const partsIn = (c: { groups: number[] }) => c.groups.reduce((s, gi) => s + bands[gi]!.length, 0);
  const minHoldParts = (K.minHoldSeconds / Math.max(1, window / fps)) * total;
  for (let i = 0; i < comps.length && comps.length > 1;) {
    if (partsIn(comps[i]!) < minHoldParts) { const j = i === 0 ? 1 : i - 1; const a = Math.min(i, j), b = Math.max(i, j); comps.splice(a, 2, { groups: [...comps[a]!.groups, ...comps[b]!.groups], box: unionBox(comps[a]!.box, comps[b]!.box) }); i = Math.max(0, a - 1); } else i++;
  }
  comps.forEach((c, ci) => c.groups.forEach((gi) => { groups[gi]!.composition = ci; }));
  const travel = Math.max(2, Math.round(K.travelSeconds * fps)); const heroYaw = o.endView.yawDeg;
  const fill = Math.min(0.95, CAS.camera.fill.follow * (o.closeCamera ? CAS.camera.closeFillBoost : 1));
  const shots: CameraShot[] = []; let prev: View | null = null;
  comps.forEach((c, ci) => {
    const focus = c.groups.flatMap((gi) => bands[gi]!); const placed = bands.slice(0, c.groups[0]!).flat();
    const [a, b] = [-K.yawSweepDeg / 2, K.yawSweepDeg / 2]; const u = comps.length > 1 ? ci / (comps.length - 1) : 0.5;
    const box = c.box;
    const v = chooseView(model, focus, placed, box, 'follow', prev, heroYaw, fill, heroYaw + a + (b - a) * u); prev = v;
    const next = comps[ci + 1] ? starts[comps[ci + 1]!.groups[0]!]! : lastArrival;
    shots.push({ frame: starts[c.groups[0]!]!, box, yawDeg: v.yawDeg, elevationDeg: v.elevationDeg, fill, driftDeg: (ci % 2 ? -1 : 1) * K.driftDeg, travelFrames: Math.max(1, Math.min(travel, next - starts[c.groups[0]!]! - 1)) });
  });
  // 마지막 와이드: 마지막 부품이 놓이면 완성 모델 전체로 (Reveal 장면의 처음 자세와 같다)
  const wideFrame = Math.min(o.frames - 1, Math.max(shots.at(-1)!.frame + 1, lastArrival - Math.round(travel * 0.5)));
  shots.push({ frame: wideFrame, box: { min: [...model.bounds.min] as Vec3, max: [...model.bounds.max] as Vec3 }, yawDeg: o.endView.yawDeg, elevationDeg: o.endView.elevationDeg, fill: o.endView.fill, driftDeg: 0, travelFrames: 1 });
  const clean: CameraShot[] = [];
  for (const s of shots) { const p = clean[clean.length - 1]; if (p && s.frame <= p.frame) { clean[clean.length - 1] = { ...s, frame: p.frame }; continue; } clean.push(s); }
  clean.forEach((s, i) => { const nx = clean[i + 1]; if (nx) s.travelFrames = Math.max(1, Math.min(s.travelFrames ?? travel, nx.frame - s.frame - 1)); });
  return { tracks, shots: clean, groups, beats, source: spec.source, compositions: comps.length, featureCount: 0, individualParts: 0, lastArrival, parts: total };
}

/** 이웃한 띠를 n개가 되게 합친다 (부품 수가 비슷하게) */
function mergeBands(bands: Part[][], n: number): Part[][] {
  const total = bands.reduce((s, b) => s + b.length, 0); const out: Part[][] = []; let cur: Part[] = []; let acc = 0;
  bands.forEach((b, i) => {
    cur.push(...b); acc += b.length; const left = bands.length - i - 1; const need = n - out.length - 1;
    if (out.length < n - 1 && (acc >= (total * (out.length + 1)) / n || left <= need) && cur.length) { out.push(cur); cur = []; }
  });
  if (cur.length) out.push(cur);
  return out;
}

/** 값(key)이 작은 순으로 띠를 만든다: 값의 범위를 count 등분(같은 두께)해 부품을 넣고 빈 띠는 뺀다 — 같은 값은 model 순서(idx)가 정한다 */
export function slabsOf(parts: Part[], keyOf: (p: Part) => number, count: number): Part[][] {
  if (!parts.length) return [];
  const keys = parts.map(keyOf); const lo = keys.reduce((m, v) => Math.min(m, v), Infinity), hi = keys.reduce((m, v) => Math.max(m, v), -Infinity); const span = hi - lo;
  const n = Math.max(1, Math.round(count));
  const out: Part[][] = Array.from({ length: n }, () => []);
  parts.forEach((p, i) => { const k = span > 1e-9 ? Math.min(n - 1, Math.floor(((keys[i]! - lo) / span) * n)) : 0; out[k]!.push(p); });
  return out.filter((b) => b.length).map((b) => b.sort((p, q) => keyOf(p) - keyOf(q) || p.idx - q.idx));
}
