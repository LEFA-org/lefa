// Guided의 카메라 (설계서 H8 · H10): 구도 묶음(이웃 부품 → 구도) · 구도마다 방위와 상자 · 회전 박자(부품이 하나도 날지 않는 구간)의 길이 → 구도(shots) · 회전 박자(turns) · 묶음(groups). 순수 · 결정적.
// 부르는 순서는 ./guided: guidedStage(박자보다 먼저 — 어떤 부품이 어느 구도인지, 회전에 드는 시간) → guided-beat의 guidedBeat → guidedShots(놓인 때를 보고 구도의 프레임을 정한다).
import { GUIDED_CONFIG as G } from '../../media-assembly-guided-config';
import { CAS_CONFIG as C } from '../../media-cinematic-assembly-config';
import type { AnimationTrack, Bounds, CameraShot } from '../schema';
import type { GuidedSeg } from './guided-beat';
import type { GuidedOrder } from './guided-order';
import { boxOf, chooseView, diagOf, partition, unionBox, type Part, type View } from './sequential';
import type { SeqGroup, SeqTurn, SequenceInput } from './types';

type Comp = { lo: number; hi: number; box: Bounds; est: number };

const wrap = (d: number) => ((d % 360) + 540) % 360 - 180;

export type GuidedStage = {
  /** 묶음마다 순서(order.seq)의 [lo, hi) */ groupBounds: { lo: number; hi: number }[];
  /** 순서의 칸 → 묶음 · 구도 */ groupOfIdx: Int32Array; compOf: Int32Array;
  /** 구도마다: 방위 · 카메라 상자 · 돌아 들어가는 프레임 수 · 그 앞에서 부품이 하나도 날지 않는 프레임 수 */
  views: View[]; camBoxes: Bounds[]; turnTo: number[]; windows: number[];
  /** 끝 구도로 도는 프레임 수 · 카메라가 움직이기 전 · 멈춘 뒤의 틈 · 채움 · 마지막 부품 뒤에 남기는 꼬리 */
  endTurn: number; pre: number; post: number; fill: number; tailFrames: number;
};

/** estCost = 순서의 [lo, hi)를 보이는 데 드는 대략의 프레임 (박자가 정한다) · tail = 박자가 바라는 꼬리 프레임 */
export function guidedStage(o: SequenceInput, order: GuidedOrder, beat: { estCost: (lo: number, hi: number) => number; tail: number }): GuidedStage {
  const { model, fps } = o; const K = G; const seq = order.seq; const N = seq.length; const { estCost, tail } = beat;
  const sec = (s: number) => Math.max(1, Math.round(s * fps));
  const diag = Math.max(1, diagOf(model.bounds));

  // ── 구도 묶음: 이웃 부품을 그룹으로 → 구도(comp)로 (부품 상자가 합쳐도 작은 이웃끼리) ──
  const units: Part[][] = []; { let last = -1; seq.forEach((p, i) => { if (order.unit[i] !== last || order.source === 'spatial') { units.push([]); last = order.unit[i]!; } units[units.length - 1]!.push(p); }); }
  const groupCount = Math.max(1, Math.min(units.length, 16, Math.round(Math.sqrt(N) / 1.5)));
  const groupParts = partition(units, groupCount); const groupBounds: { lo: number; hi: number }[] = []; { let at = 0; for (const g of groupParts) { groupBounds.push({ lo: at, hi: at + g.length }); at += g.length; } }
  const boxRange = (lo: number, hi: number) => boxOf(model, seq.slice(lo, hi), diag, 0);
  let comps: Comp[] = [];
  for (const g of groupBounds) {
    const b = boxRange(g.lo, g.hi); const last = comps[comps.length - 1]; const u = last ? unionBox(last.box, b) : b;
    if (last && diagOf(u) <= K.camera.mergeDiag * diag) { last.hi = g.hi; last.box = u; last.est = estCost(last.lo, g.hi); } else comps.push({ lo: g.lo, hi: g.hi, box: b, est: estCost(g.lo, g.hi) });
  }
  const W0 = o.frames - tail; // 마지막 부품이 놓일 수 있는 가장 늦은 프레임 + 1
  const turnFrames = sec((K.camera.turnSeconds.min + K.camera.turnSeconds.max) / 2);
  const maxComps = Math.max(1, Math.min(K.camera.maxCompositions, Math.floor((0.2 * W0) / turnFrames) + 1, Math.floor(W0 / sec(K.camera.minHoldSeconds))));
  const minHold = sec(K.camera.minHoldSeconds);
  while (comps.length > 1 && (comps.length > maxComps || comps.some((c) => c.est < minHold))) {
    let k = 0; comps.forEach((c, i) => { if (c.est < comps[k]!.est) k = i; });
    const left = k > 0 ? diagOf(unionBox(comps[k - 1]!.box, comps[k]!.box)) : Infinity; const right = k < comps.length - 1 ? diagOf(unionBox(comps[k]!.box, comps[k + 1]!.box)) : Infinity;
    const a = left <= right ? k - 1 : k; const m: Comp = { lo: comps[a]!.lo, hi: comps[a + 1]!.hi, box: unionBox(comps[a]!.box, comps[a + 1]!.box), est: comps[a]!.est + comps[a + 1]!.est };
    comps.splice(a, 2, m);
  }
  const compOf = new Int32Array(N); comps.forEach((c, ci) => { for (let i = c.lo; i < c.hi; i++) compOf[i] = ci; });
  const groupOfIdx = new Int32Array(N); groupBounds.forEach((g, gi) => { for (let i = g.lo; i < g.hi; i++) groupOfIdx[i] = gi; });

  // ── 카메라 방위 (회전 박자의 길이를 정한다) ──
  const heroYaw = o.endView.yawDeg; const elev = K.camera.elevationDeg; const fill = Math.min(0.95, K.camera.fill * (o.closeCamera ? C.camera.closeFillBoost : 1));
  const flightPad = 0.12 * diag; const views: View[] = []; const camBoxes: Bounds[] = [];
  comps.forEach((c, ci) => {
    const focus = seq.slice(c.lo, c.hi); const bx = boxOf(model, focus, diag, 0);
    const box: Bounds = { min: bx.min.map((v) => v - flightPad) as Bounds['min'], max: bx.max.map((v) => v + flightPad) as Bounds['max'] }; camBoxes.push(box);
    const [a, b] = K.camera.yawSweepDeg; const target = heroYaw + a + (b - a) * (comps.length > 1 ? ci / (comps.length - 1) : 0.5);
    const prev = views[ci - 1] ?? null;
    const v = chooseView(model, focus, seq.slice(0, c.lo), box, 'wide', prev, heroYaw, fill, target, { baseElevationDeg: elev });
    if (prev) { const d = wrap(v.yawDeg - prev.yawDeg); if (Math.abs(d) > K.camera.maxTurnDeg) views.push({ yawDeg: prev.yawDeg + Math.sign(d) * K.camera.maxTurnDeg, elevationDeg: v.elevationDeg }); else views.push(v); } else views.push(v);
  });
  const turnLen = (from: number, to: number) => Math.round(Math.min(K.camera.turnSeconds.max, Math.max(K.camera.turnSeconds.min, Math.abs(wrap(to - from)) / K.camera.turnDegPerSecond)) * fps);
  const pre = Math.round(K.camera.holdBeforeSeconds * fps), post = Math.round(K.camera.settleAfterSeconds * fps);
  const turnTo = comps.map((_, ci) => (ci === 0 ? 0 : turnLen(views[ci - 1]!.yawDeg, views[ci]!.yawDeg)));  // 구도 ci로 돌아 들어가는 시간 (카메라가 움직이는 프레임 수)
  const windows = turnTo.map((t, ci) => (ci === 0 ? 0 : pre + t + post)); // 부품이 하나도 날지 않는 구간 (움직이기 전 틈 + 돌기 + 멈춘 뒤 틈)
  const endTurn = turnLen(views[views.length - 1]!.yawDeg, o.endView.yawDeg);
  const tailFrames = Math.max(tail, pre + endTurn + 8);
  return { groupBounds, groupOfIdx, compOf, views, camBoxes, turnTo, windows, endTurn, pre, post, fill, tailFrames };
}

/** tracks는 segs와 같은 칸 · lastArrival = 마지막 부품이 놓이는 프레임 */
export function guidedShots(o: SequenceInput, stage: GuidedStage, beat: { segs: readonly GuidedSeg[]; tracks: readonly AnimationTrack[]; lastArrival: number }): { shots: CameraShot[]; turns: SeqTurn[]; groups: SeqGroup[] } {
  const { model } = o; const K = G; const { segs, tracks, lastArrival } = beat;
  const { groupBounds, groupOfIdx, compOf, views, camBoxes, turnTo, windows, endTurn, pre, post, fill } = stage;

  // ── 구도 · 회전 박자: 구도가 바뀌는 곳은 앞 구도의 마지막 부품이 놓인 뒤 ~ 다음 구도의 첫 부품이 날기 전 ──
  const compEnd = views.map(() => 0);
  segs.forEach((sg, si) => { const tr = tracks[si]!; compEnd[sg.comp] = Math.max(compEnd[sg.comp]!, tr.startFrame + tr.durationFrames - 1); });
  const shots: CameraShot[] = []; const turns: SeqTurn[] = []; const driftSign = (ci: number) => (ci % 2 ? -1 : 1);
  views.forEach((_, ci) => {
    const frame = ci === 0 ? 0 : compEnd[ci - 1]! + pre + turnTo[ci]!; const nextTurn = ci < views.length - 1 ? turnTo[ci + 1]! : endTurn;
    if (ci > 0) turns.push({ frame: compEnd[ci - 1]!, durationFrames: windows[ci]!, fromYawDeg: views[ci - 1]!.yawDeg, toYawDeg: views[ci]!.yawDeg });
    shots.push({ frame, box: camBoxes[ci]!, yawDeg: views[ci]!.yawDeg, elevationDeg: views[ci]!.elevationDeg, fill, driftDeg: driftSign(ci) * K.camera.driftDeg, travelFrames: Math.max(1, nextTurn) });
  });
  turns.push({ frame: lastArrival, durationFrames: pre + endTurn + post, fromYawDeg: views[views.length - 1]!.yawDeg, toYawDeg: o.endView.yawDeg });
  const wideFrame = Math.min(o.frames - 1, lastArrival + pre + endTurn);
  shots.push({ frame: wideFrame, box: { min: [...model.bounds.min] as Bounds['min'], max: [...model.bounds.max] as Bounds['max'] }, yawDeg: o.endView.yawDeg, elevationDeg: o.endView.elevationDeg, fill: o.endView.fill, driftDeg: 0, travelFrames: 1 });
  // 구도의 전환 시간이 앞 구도와 겹치지 않게 (프레임이 엄격히 늘어난다)
  const clean: CameraShot[] = [];
  for (const s of shots) { const p = clean[clean.length - 1]; if (p && s.frame <= p.frame) { clean[clean.length - 1] = { ...s, frame: p.frame }; continue; } clean.push(s); }
  clean.forEach((s, i) => { const n = clean[i + 1]; if (n) s.travelFrames = Math.max(1, Math.min(s.travelFrames ?? 1, n.frame - s.frame - 1)); });

  const groups: SeqGroup[] = groupBounds.map((g, gi) => {
    const rows = segs.flatMap((sg, si) => (sg.idxs.some((i) => groupOfIdx[i] === gi) ? [tracks[si]!] : []));
    return { index: gi, parts: g.hi - g.lo, startFrame: rows.length ? Math.min(...rows.map((t) => t.startFrame)) : 0, endFrame: rows.length ? Math.max(...rows.map((t) => t.startFrame + t.durationFrames)) : 0, composition: compOf[g.lo]! };
  });
  return { shots: clean, turns, groups };
}
