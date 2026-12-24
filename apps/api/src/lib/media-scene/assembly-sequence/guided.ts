// 조립 시퀀스 "Guided" (설명서처럼): 사람이 설명서를 보며 조립하는 규칙 한 벌을 코드로 (설계서 3.2 H1 ~ H7 · H11 · H12, 2026-12-24 조립 재설계 S1). 템플릿 파일 밖의 독립 모듈 — 입력(모델 · 시간 · 옵션)에서 assemble 트랙들 · 카메라 구도 · 회전 박자를 낸다.
// 순수 · 결정적 (같은 입력 → 같은 출력). 숫자는 모두 ../../media-assembly-guided-config의 GUIDED_CONFIG (TBD). 손은 그리지 않는다 — 손이 있는 느낌은 궤적(운반 → 정렬 → 누르기 → 쉼)과 박자로 낸다.
//
//  H1 순서   : 단계 → 서브모델 → 구조(아래에서 위 · 안에서 밖). 단계가 없으면(서로 다른 step 값이 둘 미만) 서브모델, 그다음 구조 순서 (sequential의 orderParts).
//  H2 받침   : 새로 놓이는 부품은 이미 놓인 부품이나 바닥에 닿아 있다 — connections.json(model.links)이 있으면 그것, 없으면 부품 상자가 맞닿은 것 (guided-order). 받침을 알 수 없는 부품 수는 결과(guided.unsupported)에 남는다.
//  H3 축     : 부품은 자기 로컬 축 6방향 중 스터드 축(+Y)부터 막히지 않는 첫 방향으로 들어온다 (AnimationTrack.insert = 'axis' — evaluate · approach).
//  H4 · H5   : 운반(먼 자리 → hover 높이, 이때만 부품이 돈다) → 정렬(거의 멈춘 듯 감속) → 축을 따라 누르기(회전 0 · 오버슈트 없음) → 쉼 (AnimationTrack.seat — assembly-sequence/seat).
//  H6 시간   : 개별 부품은 비행 flightSeconds 이상 (묶음 부품은 그보다 짧게). 시간이 모자라면 비행을 줄이지 않고 간격을 줄여 묶음을 키운다 (한 프레임에 여러 부품이 놓이는 데까지).
//  H7 반복   : 중요하지 않은 부품은 한 묶음(burst)으로 빠르게 연달아, 같은 부품 · 같은 색이 모델 가운데 면에서 거울 위치인 쌍은 같은 순간에.
//  H8 · H10  : 구도는 부품이 하나도 날지 않는 회전 박자(turns)에서만 바뀐다 — 지금은 기본 구도 (책상 앞 높이각 · 방위가 천천히 지나간다). 실제 카메라 연출은 S3.
//  H11 · H12 : 모델은 처음부터 제 높이에 있다 (아직 놓이지 않은 부품만 숨는다) · 강조(spotlight)는 사람이 고를 때만 — 방금 끼운 부품은 색이 바뀌지 않는다.
// 큰 서브모델을 옆에서 만들어 붙이기(H9)는 S5에서 이 모듈에 얹는다.
import { GUIDED_CONFIG as G } from '../../media-assembly-guided-config';
import { CAS_CONFIG as C } from '../../media-cinematic-assembly-config';
import { worldBoxesOf } from '../approach';
import { createAnimationTrack } from '../ops';
import type { AnimationTrack, Bounds, CameraShot } from '../schema';
import { guidedOrder } from './guided-order';
import { boxOf, chooseView, diagOf, partition, unionBox, type Part, type View } from './sequential';
import { emptySequence, type AssemblySequence, type SeqBeat, type SeqGroup, type SeqTurn, type SequenceInput } from './types';

/** 부품 수에 따라 자연스러운 총 길이의 위쪽 (초 — 설계서 7.4): 이 시간 안에 들어가게 개별 부품 수를 정한다. 길이를 직접 정했거나(compact) Full Build면 쓰지 않는다 */
const NATURAL_MAX_SECONDS: readonly (readonly [number, number])[] = [[30, 15], [300, 30], [1500, 45], [Infinity, 60]];
const naturalMaxFrames = (n: number, fps: number) => Math.round(NATURAL_MAX_SECONDS.find(([max]) => n <= max)![1] * fps);

type Seg = { kind: 'ind' | 'burst'; idxs: number[]; comp: number; rest: boolean };
type Comp = { lo: number; hi: number; box: Bounds; est: number };

const wrap = (d: number) => ((d % 360) + 540) % 360 - 180;

export function guidedPlan(o: SequenceInput): AssemblySequence {
  const { model, fps } = o; const S = o.settings ?? {}; const K = G; const B = K.beat;
  const order = guidedOrder(model); const seq = order.seq; const N = seq.length;
  const empty = (): AssemblySequence => ({ ...emptySequence(order.source), turns: [] });
  if (!N || o.frames < 4) return empty();
  const sec = (s: number) => Math.max(1, Math.round(s * fps));
  const fI = sec(B.individual.flightSeconds), fB = sec(B.burst.flightSeconds);
  const pI = B.individual.pitchSeconds * fps, rI = B.individual.restSeconds * fps, pB = B.burst.pitchSeconds * fps;
  const tail = Math.max(sec(B.tailSeconds), 8);
  if (o.frames < fI + tail + 2) return empty();
  const diag = Math.max(1, diagOf(model.bounds)); const wb = worldBoxesOf(model); const graph = order.graph;
  const pos = new Map<number, number>(); seq.forEach((p, i) => pos.set(p.idx, i)); // 부품 칸 → 순서

  // ── 점수: 처음 나오는 종류 · 큰 부품 · 서브모델의 끝 · 조립 단위의 끝 ──
  const I = K.feature.importance; const score = new Float64Array(N);
  { const seen = new Set<number>(); const areas = seq.map((p) => p.area).sort((a, b) => a - b); const big = areas[Math.floor(areas.length * K.feature.bigQuantile)] ?? Infinity;
    const lastSub = new Map<number, number>(); seq.forEach((p, i) => { if (typeof p.inst.submodel === 'number') lastSub.set(p.inst.submodel, i); });
    seq.forEach((p, i) => {
      let s = 0;
      if (p.inst.part != null && !seen.has(p.inst.part)) { s += I.firstKind; seen.add(p.inst.part); }
      if (p.area >= big && big > 1) s += I.size;
      if (typeof p.inst.submodel === 'number' && lastSub.get(p.inst.submodel) === i) s += I.submodelEnd;
      if (order.source !== 'spatial' && (i === N - 1 || order.unit[i + 1] !== order.unit[i])) s += I.unitEnd;
      score[i] = s;
    }); }

  // ── 구도 묶음: 이웃 부품을 그룹으로 → 구도(comp)로 (부품 상자가 합쳐도 작은 이웃끼리) ──
  const units: Part[][] = []; { let last = -1; seq.forEach((p, i) => { if (order.unit[i] !== last || order.source === 'spatial') { units.push([]); last = order.unit[i]!; } units[units.length - 1]!.push(p); }); }
  const groupCount = Math.max(1, Math.min(units.length, 16, Math.round(Math.sqrt(N) / 1.5)));
  const groupParts = partition(units, groupCount); const groupBounds: { lo: number; hi: number }[] = []; { let at = 0; for (const g of groupParts) { groupBounds.push({ lo: at, hi: at + g.length }); at += g.length; } }
  const estCost = (lo: number, hi: number) => { let t = 0; for (let i = lo; i < hi; i++) t += score[i]! > 0 ? pI : pB; return t; };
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
  const W = o.frames - tailFrames; // 마지막 부품이 놓이는 프레임 ≤ W − 1
  if (W < fI + 2) return empty();

  // ── 대칭 쌍 (같은 부품 · 같은 색, 모델 가운데 면에서 거울 위치) ──
  const cx = (model.bounds.min[0] + model.bounds.max[0]) / 2, cz = (model.bounds.min[2] + model.bounds.max[2]) / 2; const tolP = K.pair.toleranceMm;
  const centerOf = (i: number): [number, number, number] | null => {
    const p = seq[i]!; const o6 = p.idx * 6;
    if (wb && !Number.isNaN(wb.box[o6]!)) return [(wb.box[o6]! + wb.box[o6 + 3]!) / 2, (wb.box[o6 + 1]! + wb.box[o6 + 4]!) / 2, (wb.box[o6 + 2]! + wb.box[o6 + 5]!) / 2];
    return p.pos ? [p.pos[0], p.pos[1], p.pos[2]] : null;
  };
  const centers = seq.map((_, i) => centerOf(i));
  const isMirror = (i: number, j: number): boolean => {
    const a = centers[i], b = centers[j]; const pi = seq[i]!.inst, pj = seq[j]!.inst; if (!a || !b || pi.part == null || pi.part !== pj.part || (pi.color ?? null) !== (pj.color ?? null)) return false;
    if (Math.abs(a[1] - b[1]) > tolP) return false;
    const mx = Math.abs(a[0] + b[0] - 2 * cx) <= tolP && Math.abs(a[2] - b[2]) <= tolP && Math.abs(a[0] - b[0]) > 2 * tolP;
    const mz = Math.abs(a[2] + b[2] - 2 * cz) <= tolP && Math.abs(a[0] - b[0]) <= tolP && Math.abs(a[2] - b[2]) > 2 * tolP;
    return mx || mz;
  };
  /** j가 i보다 먼저(i의 순서 앞의 부품 · 바닥에) 받쳐지는가, 그리고 사이의 부품 가운데 j에 기대는 부품이 없는가 */
  const canJoin = (i: number, j: number): boolean => {
    if (!graph) return true; const jj = seq[j]!.idx; if (graph.floor[jj]) return between(i, j, jj);
    return graph.adj[jj]!.some((nb) => { const q = pos.get(nb); return q !== undefined && q < i; }) && between(i, j, jj);
  };
  const between = (i: number, j: number, jj: number): boolean => !graph || !graph.adj[jj]!.some((nb) => { const q = pos.get(nb); return q !== undefined && q > i && q < j; });

  // ── 박자: 어떤 부품을 개별로 보일까 → 구간(seg) → 시간표 ──
  const cand = Array.from({ length: N }, (_, i) => i).filter((i) => N <= K.feature.allIndividualMax || score[i]! > 0).sort((a, b) => score[b]! - score[a]! || a - b);
  const maxInd = Math.min(cand.length, o.fullBuild ? N : K.feature.individualMax);
  const build = (k: number): { segs: Seg[]; pairs: number } => {
    const ind = new Uint8Array(N); for (let t = 0; t < k; t++) ind[cand[t]!] = 1;
    const used = new Uint8Array(N); const segs: Seg[] = []; let pairs = 0; let run: number[] = [];
    const flush = () => {
      if (!run.length) return;
      if (run.length < B.burst.minParts) for (const i of run) segs.push({ kind: 'ind', idxs: [i], comp: compOf[i]!, rest: false });
      else {
        const per = Math.max(1, Math.min(B.burst.maxParts, Math.floor(19 * fB / Math.max(0.1, pB)) + 1)); const chunks = Math.ceil(run.length / per); let at = 0;
        for (let c = 0; c < chunks; c++) { const size = Math.round(((c + 1) * run.length) / chunks) - at; segs.push({ kind: 'burst', idxs: run.slice(at, at + size), comp: compOf[run[at]!]!, rest: false }); at += size; }
      }
      run = [];
    };
    for (let i = 0; i < N; i++) {
      if (used[i]) continue;
      if (ind[i]) {
        flush(); used[i] = 1; const idxs = [i];
        for (let j = i + 1; j < Math.min(N, i + 1 + K.pair.lookahead); j++) if (!used[j] && compOf[j] === compOf[i] && isMirror(i, j) && canJoin(i, j)) { used[j] = 1; idxs.push(j); pairs++; break; }
        segs.push({ kind: 'ind', idxs, comp: compOf[i]!, rest: score[i]! >= 1 });
      } else { if (run.length && compOf[run[run.length - 1]!] !== compOf[i]) flush(); run.push(i); }
    }
    flush();
    return { segs, pairs };
  };
  /** 시간표 (프레임, 소수): 부품마다 놓이는 때. 합이 간격(variable)과 고정(fixed)으로 갈린다 — 간격은 scaleI · scaleB로 늘이고 줄인다 */
  const layout = (segs: readonly Seg[], sI: number, sB: number) => {
    const at: number[] = new Array(N).fill(0); let t = 0; let fixed = 0, varI = 0, varB = 0; let prevComp = -1; let prevRest = false; let first = true;
    segs.forEach((sg) => {
      const fl = sg.kind === 'ind' ? fI : fB; const gapI = pI * sI; const gapB = pB * sB; let arr: number;
      if (first) { arr = fl; fixed += fl; first = false; }
      else if (sg.comp !== prevComp) { t = Math.round(t); arr = t + windows[sg.comp]! + fl; fixed += windows[sg.comp]! + fl; }
      else if (sg.kind === 'ind') { arr = t + gapI + (prevRest ? rI * sI : 0); varI += pI + (prevRest ? rI : 0); }
      else { arr = t + gapB + (prevRest ? rI * sI : 0); varB += pB; varI += prevRest ? rI : 0; }
      if (sg.kind === 'ind') { for (const i of sg.idxs) at[i] = arr; t = arr; }
      else { sg.idxs.forEach((i, m) => { at[i] = arr + m * gapB; }); t = arr + (sg.idxs.length - 1) * gapB; varB += (sg.idxs.length - 1) * pB; }
      prevComp = sg.comp; prevRest = sg.kind === 'ind' && sg.rest;
    });
    return { at, last: t, fixed, varI, varB };
  };
  const limit = (cap: number, sBv = 1) => { // cap 프레임 안에 마지막 부품이 놓이는 가장 큰 개별 부품 수 (이진 탐색 — 같은 크기에서 시간이 크게 줄지 않는 곳은 선형으로 마무리)
    let lo = 0, hi = maxInd; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (layout(build(mid).segs, 1, sBv).last <= cap) lo = mid; else hi = mid - 1; }
    while (lo > 0 && layout(build(lo).segs, 1, sBv).last > cap) lo--;
    return lo;
  };
  const natCap = o.fullBuild || o.compact ? Infinity : naturalMaxFrames(N, fps);
  // 개별 부품 수 (이진 탐색): 보통 속도(묶음 간격 pB)로 minIndividual개 이상 들어가면 그만큼, 안 들어가면(부품이 많고 시간이 짧다) 묶음 간격을 편안한 값(comfortPitchFrames)까지 줄여서 더 들인다.
  // 비행은 어느 쪽에서도 줄이지 않는다 (H6). 묶음 간격이 편안한 값에서도 못 들어가면 마지막 수단으로 minIndividual개만 남기고 더 줄인다 (compress)
  const comfort = Math.min(1, B.burst.comfortPitchFrames / Math.max(1e-6, pB)); const minPitch = B.burst.minPitchFrames / Math.max(1e-6, pB);
  const pick = (cap: number): { k: number; sb: number } => {
    const normal = limit(cap, 1); if (normal >= Math.min(K.feature.minIndividual, maxInd)) return { k: normal, sb: 1 };
    const eased = limit(cap, comfort); return { k: Math.max(eased, Math.min(limit(cap, minPitch), K.feature.minIndividual)), sb: comfort };
  };
  const nat = pick(Math.min(natCap, 1e9)); const natural = layout(build(nat.k).segs, 1, nat.sb);
  const naturalFrames = Math.round(natural.last) + 1 + tailFrames;
  const k = pick(Math.min(natCap, W - 1)).k; const built = build(k); let lay = layout(built.segs, 1, 1);
  // 늘이거나 줄인다: 남으면 간격만 stretch까지, 모자라면 묶음 간격 → 개별 간격 순으로 (비행 · 회전 박자는 그대로)
  let compressed = false; let sI = 1, sB = 1; const cap = W - 1;
  if (lay.last > cap) {
    compressed = true; const minB = B.burst.minPitchFrames / Math.max(1e-6, pB);
    const roomB = cap - lay.fixed - lay.varI; sB = lay.varB > 0 ? Math.max(minB, Math.min(1, roomB / lay.varB)) : 1;
    if (lay.fixed + lay.varI + lay.varB * sB > cap) sI = Math.max(0.35, Math.min(1, (cap - lay.fixed - lay.varB * sB) / Math.max(1e-6, lay.varI)));
    lay = layout(built.segs, sI, sB);
    if (lay.last > cap) { const f = Math.max(0.01, (cap - lay.fixed) / Math.max(1e-6, lay.last - lay.fixed)); sI *= f; sB *= f; lay = layout(built.segs, sI, sB); }
  } else if (!o.compact) { const s = Math.min(B.stretch, lay.varI + lay.varB > 0 ? (cap - lay.fixed) / (lay.varI + lay.varB) : 1); if (s > 1) { sI = s; sB = s; lay = layout(built.segs, sI, sB); } }

  // ── 트랙 ──
  const spot = o.settings?.spotlight === 'off' ? undefined : o.settings?.spotlight ?? o.spotlight; // H12: 강조는 사람이 고를 때만 (기본 꺼짐)
  const sp = (): NonNullable<AnimationTrack['spotlight']> => ({ dim: C.spotlight.dim, strength: C.spotlight.strength[spot ?? 'normal'], lead: Math.round(C.spotlight.leadSeconds * fps), hold: Math.max(0, Math.min(Math.round(C.spotlight.holdSeconds * fps), tailFrames - 2)) });
  const tracks: AnimationTrack[] = []; const beats: SeqBeat[] = []; let individual = 0; let bursts = 0; let lastArrival = 0;
  const idsOf = (idxs: readonly number[]) => idxs.map((i) => seq[i]!.inst.id);
  const groupOfIdx = new Int32Array(N); groupBounds.forEach((g, gi) => { for (let i = g.lo; i < g.hi; i++) groupOfIdx[i] = gi; });
  const sourceOrder: AnimationTrack['order'] = order.source === 'build-step' ? 'build-step' : 'bottom-up';
  built.segs.forEach((sg) => {
    const ind = sg.kind === 'ind'; const F = ind ? fI : fB; const cfg = ind ? K.seat.individual : K.seat.burst; const m = sg.idxs.length;
    const arr0 = Math.round(lay.at[sg.idxs[0]!]!); const arrLast = Math.round(Math.max(...sg.idxs.map((i) => lay.at[i]!)));
    const startFrame = Math.max(0, arr0 - F); const span = Math.max(F, arrLast - startFrame); const duration = Math.min(span + 1, o.frames - startFrame);
    const realSpan = duration - 1; const stagger = !ind && m > 1 ? Math.min(0.95, Math.max(0, 1 - F / Math.max(F, realSpan))) : 0;
    const spin = ind ? S.rotation ?? cfg.spinDeg : 0;
    tracks.push(createAnimationTrack({
      id: `${o.idPrefix}-p${tracks.length + 1}`, kind: 'assemble', name: 'Build up', unit: 'part', direction: 'above', distanceStuds: 400, distanceFit: K.reach.distanceFit, order: sourceOrder,
      easing: ind ? 'ease-in-out' : 'ease-out', curve: ind ? 'ease-in-out' : 'ease-out', spinDeg: spin, seed: o.seed, targetIds: idsOf(sg.idxs), startFrame, durationFrames: duration,
      reach: ind ? K.reach.individual : K.reach.burst, insert: 'axis', seat: { hoverMm: cfg.hoverMm, alignFrames: Math.round(cfg.alignSeconds * fps), pressFrames: sec(cfg.pressSeconds), creep: cfg.creep, listed: true },
      ...(ind && m > 1 ? { stagger: 0 } : !ind && m > 1 ? { stagger } : {}), ...(ind && spot ? { spotlight: sp() } : {}),
    }));
    lastArrival = Math.max(lastArrival, startFrame + duration - 1);
    beats.push({ kind: ind ? 'feature' : 'burst', ids: idsOf(sg.idxs), group: groupOfIdx[sg.idxs[0]!]!, startFrame, durationFrames: duration });
    if (ind) individual += m; else bursts++;
  });

  // ── 구도 · 회전 박자: 구도가 바뀌는 곳은 앞 구도의 마지막 부품이 놓인 뒤 ~ 다음 구도의 첫 부품이 날기 전 ──
  const compEnd = comps.map(() => 0);
  built.segs.forEach((sg, si) => { const tr = tracks[si]!; compEnd[sg.comp] = Math.max(compEnd[sg.comp]!, tr.startFrame + tr.durationFrames - 1); });
  const shots: CameraShot[] = []; const turns: SeqTurn[] = []; const driftSign = (ci: number) => (ci % 2 ? -1 : 1);
  comps.forEach((_, ci) => {
    const frame = ci === 0 ? 0 : compEnd[ci - 1]! + pre + turnTo[ci]!; const nextTurn = ci < comps.length - 1 ? turnTo[ci + 1]! : endTurn;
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
    const rows = built.segs.flatMap((sg, si) => (sg.idxs.some((i) => groupOfIdx[i] === gi) ? [tracks[si]!] : []));
    return { index: gi, parts: g.hi - g.lo, startFrame: rows.length ? Math.min(...rows.map((t) => t.startFrame)) : 0, endFrame: rows.length ? Math.max(...rows.map((t) => t.startFrame + t.durationFrames)) : 0, composition: compOf[g.lo]! };
  });
  return {
    tracks, shots: clean, groups, beats, source: order.source, compositions: comps.length, featureCount: built.segs.filter((s) => s.kind === 'ind').length, individualParts: individual, lastArrival, parts: N,
    turns, naturalFrames, guided: { unsupported: order.unsupported, individual, bursts, pairs: built.pairs, compressed, supportSource: graph ? graph.source : 'none' },
  };
}

/** Guided가 이 모델에 들일 자연스러운 총 길이(프레임)와 개별 부품 수의 안내 — 길이 Auto가 읽는다 (넉넉한 장면에서 계획한 naturalFrames와 같은 값) */
export function guidedNaturalFrames(input: Omit<SequenceInput, 'frames'> & { frames?: number }): number {
  const seq = guidedPlan({ ...input, frames: input.frames ?? 60 * 30 * 60 });
  return seq.naturalFrames ?? 0;
}
