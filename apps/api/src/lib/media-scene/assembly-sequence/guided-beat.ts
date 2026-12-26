// Guided의 박자 (설계서 H4 ~ H7 · H11 · H12): 중요도 점수 → 개별 · 묶음 구간(대칭 쌍 포함) → 시간표(길이에 맞춰 늘이고 줄인다) → assemble 트랙 · beats. 순수 · 결정적.
// 어느 부품이 어느 구도인지와 회전 박자에 드는 시간은 guided-camera의 guidedStage가 먼저 정해서 준다. 놓는 순서는 guided-order.
import { ASM_CONFIG } from '../../media-assembly-config';
import { ASSEMBLY_GROUPS_CONFIG as GC } from '../../media-assembly-groups-config';
import { GUIDED_CONFIG as G } from '../../media-assembly-guided-config';
import { CAS_CONFIG as C } from '../../media-cinematic-assembly-config';
import { worldBoxesOf } from '../approach';
import { createAnimationTrack } from '../ops';
import type { AnimationTrack } from '../schema';
import type { GuidedStage } from './guided-camera';
import type { PlannedLump } from './guided-lump';
import { activeFaces, type GuidedOrder } from './guided-order';
import type { SeqBeat, SequenceInput } from './types';

/** 부품 수에 따라 자연스러운 총 길이의 위쪽 (프레임 — GUIDED_CONFIG.natural) */
const naturalMaxFrames = (n: number, fps: number) => Math.round(G.natural.maxSecondsByParts.find(([max]) => n <= max)![1] * fps);

export type GuidedSeg = { kind: 'ind' | 'burst'; idxs: number[]; comp: number; rest: boolean };

/** 프레임으로 바꾼 박자: 비행(개별 fI · 묶음 fB) · 간격(pI · pB) · 쉼(rI) · 꼬리(tail) */
export function guidedTiming(fps: number) {
  const B = G.beat; const sec = (s: number) => Math.max(1, Math.round(s * fps));
  return {
    fI: sec(B.individual.flightSeconds), fB: sec(B.burst.flightSeconds),
    pI: B.individual.pitchSeconds * fps, rI: B.individual.restSeconds * fps, pB: B.burst.pitchSeconds * fps,
    tail: Math.max(sec(B.tailSeconds), 8),
  };
}

/** 점수: 처음 나오는 종류 · 큰 부품 · 서브모델의 끝 · 조립 단위의 끝 */
export function partScores(order: GuidedOrder): Float64Array {
  const K = G; const seq = order.seq; const N = seq.length;
  const I = K.feature.importance; const score = new Float64Array(N);
  const seen = new Set<number>(); const areas = seq.map((p) => p.area).sort((a, b) => a - b); const big = areas[Math.floor(areas.length * K.feature.bigQuantile)] ?? Infinity;
  const lastSub = new Map<number, number>(); seq.forEach((p, i) => { if (typeof p.inst.submodel === 'number') lastSub.set(p.inst.submodel, i); });
  seq.forEach((p, i) => {
    let s = 0;
    if (p.inst.part != null && !seen.has(p.inst.part)) { s += I.firstKind; seen.add(p.inst.part); }
    if (p.area >= big && big > 1) s += I.size;
    if (typeof p.inst.submodel === 'number' && lastSub.get(p.inst.submodel) === i) s += I.submodelEnd;
    if (order.source !== 'spatial' && (i === N - 1 || order.unit[i + 1] !== order.unit[i])) s += I.unitEnd;
    score[i] = s;
  });
  return score;
}

/** 순서의 [lo, hi)를 보이는 데 드는 대략의 프레임 (점수가 있으면 개별 간격, 없으면 묶음 간격) — 구도를 나눌 때 읽는다 */
export function compositionCost(score: Float64Array, fps: number): (lo: number, hi: number) => number {
  const { pI, pB } = guidedTiming(fps);
  return (lo, hi) => { let t = 0; for (let i = lo; i < hi; i++) t += score[i]! > 0 ? pI : pB; return t; };
}

/** 덩어리를 옮겨 붙이는 때 (장면 프레임): start = 들기 시작 · end = 제자리에 눌려 붙는 프레임 */
export type GuidedDock = { lump: number; start: number; end: number };

/**
 * 속도 · 고정 각도가 박자에 거는 것 (사용자 덩어리 · 전체 느리게 — 없으면 null: 예전과 비트 단위로 같다).
 * timeAt(순서의 칸) = 그 부품의 시간 배율 (1 = 보통 · 2 = 두 배 느리게): 간격은 배율 그대로, 비행은 flightScaleOf로 자른 만큼.
 * gapAt(순서의 칸) = 그 부품이 덩어리의 첫 부품일 때 앞에 두는 "부품이 날지 않는 틈"의 가장 짧은 프레임 (각도를 고정한 덩어리로 카메라가 옮겨 가는 시간 — 아니면 0)
 */
export type GuidedPace = { timeAt: (i: number) => number; gapAt: (i: number) => number };
/** 시간 배율 → 비행(운반 → 정렬 → 누르기)의 배율 (ASSEMBLY_GROUPS_CONFIG.flightScale 안) */
export const flightScaleOf = (time: number): number => Math.max(GC.flightScale.min, Math.min(GC.flightScale.max, time));

/** lumps = 옆에서 만들어 붙일 서브 조립 (guided-lump — 순서의 이어진 구간). 비어 있으면 덩어리가 없던 때와 같다 */
export function guidedBeat(o: SequenceInput, order: GuidedOrder, score: Float64Array, stage: GuidedStage, lumps: readonly PlannedLump[] = [], pace: GuidedPace | null = null) {
  const { model, fps } = o; const S = o.settings ?? {}; const K = G; const B = K.beat;
  const seq = order.seq; const N = seq.length; const graph = order.graph;
  const sec = (s: number) => Math.max(1, Math.round(s * fps));
  const { fI, fB, pI, rI, pB } = guidedTiming(fps);
  /** 시간 배율 (순서의 칸) · 그 구간의 비행 프레임 */
  // neutral = 구조(개별 부품 수 · 면을 하나씩 놓을지)를 정하는 동안은 속도를 걸지 않는다 — 한 덩어리를 느리게 해도 다른 덩어리의 묶음 · 간격이 달라지지 않게
  let neutral = false;
  const tm = (i: number): number => (pace && !neutral ? pace.timeAt(i) : 1);
  const flightOf = (sg: GuidedSeg): number => { const F = sg.kind === 'ind' ? fI : fB; const g = tm(sg.idxs[0]!); return g === 1 ? F : Math.max(2, Math.round(F * flightScaleOf(g))); };
  const { compOf, windows, groupOfIdx, tailFrames, turnOf } = stage;
  const zoneMin = turnOf ? sec(B.zoneMinSeconds) : 0; let hold = zoneMin; // 구역마다 첫 출발 ~ 마지막 도착의 가장 짧은 프레임 (길이가 안 되면 들어가는 만큼)
  const wb = worldBoxesOf(model);
  const pos = new Map<number, number>(); seq.forEach((p, i) => pos.set(p.idx, i)); // 부품 칸 → 순서
  const W = o.frames - tailFrames; // 마지막 부품이 놓이는 프레임 ≤ W − 1

  // ── 덩어리: 순서의 칸 → 덩어리 번호 (없으면 -1) · 옮겨 붙이는 프레임 (길이를 줄여 맞출 때는 dockScale만큼 짧게) ──
  const lumpOf = new Int32Array(N).fill(-1); lumps.forEach((l, k) => lumpOf.fill(k, l.lo, l.hi));
  const L = K.lump; let dockScale = 1;
  const dockFrames = () => {
    const f = (s: number) => Math.max(1, Math.round(s * dockScale * fps));
    return { hold: f(L.holdSeconds), carry: f(L.carrySeconds), press: f(L.pressSeconds), settle: f(L.settleSeconds) };
  };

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
  /** 맞닿은 부품은 한 쌍으로 묶지 않아요: 옆 스터드로 서로 물린 이웃(모델 가운데 면이 둘 사이를 지나는 큐브의 가운데 기둥들)이 같은 순간 날면 서로의 길을 뚫어요 (M20) */
  const touching = (i: number, j: number): boolean => !!graph && graph.adj[seq[i]!.idx]!.includes(seq[j]!.idx);
  const between = (i: number, j: number, jj: number): boolean => !graph || !graph.adj[jj]!.some((nb) => { const q = pos.get(nb); return q !== undefined && q > i && q < j; });

  // 구역 순서일 때만 생기는 경계 (구역이 하나면 order.zone · block이 없어서 아무것도 달라지지 않는다)
  const zoneAt = (i: number) => order.zone?.[i] ?? 0;
  /** 대칭 쌍은 같은 블록 안에서만 — 똑같은 서브 조립의 복사본이 섞이지 않고 구역도 넘지 않게 */
  const sameBlock = (i: number, j: number) => order.block?.[i] === order.block?.[j];

  // 면 (GUIDED_CONFIG.face): 판 먼저, 위의 것은 하나씩 — 개별 부품 후보의 맨 앞이고, 면이 바뀔 때마다 faceTurn 프레임 동안 부품이 날지 않는다 (카메라가 그 면 앞으로 돈다)
  const faces = activeFaces(model); let faceSkip: Uint8Array | null = null; // 하나씩 놓지 않는 면 (시간 예산 — 아래에서 정한다)
  let facePitch = 1; // 면 안에서 타일이 놓이는 간격의 배율 (시간 예산 — face.minPitchScale까지)
  const faceAt = (i: number) => { const f = faces ? faces.of[seq[i]!.idx]! : -1; return f >= 0 && faceSkip?.[f] ? -1 : f; }; const faceTurn = faces ? sec(K.face.turnSeconds) : 0;
  /** 면 a → b로 바뀌는 틈 (프레임): 두 면의 방향이 벌어진 만큼 길다 (맞은편 면이면 카메라가 반 바퀴 돈다 — camera.follow.face.degPerSecond 안에서) */
  const faceGap = (a: number, b: number): number => { if (!faces || a < 0 || b < 0) return faceTurn; const p = faces.normal[a]!, q = faces.normal[b]!; const deg = (Math.acos(Math.max(-1, Math.min(1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2]))) * 180) / Math.PI; return Math.max(faceTurn, Math.min(sec(K.face.maxTurnSeconds), Math.ceil((deg / K.camera.follow.face.degPerSecond) * fps))); };
  /** 순서의 i번째 부품이 놓일 때, 먼저 놓인 부품이 맞은편 두 쪽(±x 또는 ±z)에서 tightMm 안에 서 있는가 */
  const tight = (i: number): boolean => {
    if (!wb) return false; const b = wb.box; const p = seq[i]!.idx * 6; if (Number.isNaN(b[p]!)) return false; const m = K.seat.tightMm; let sides = 0;
    for (let j = 0; j < i && sides !== 15; j++) {
      const q = seq[j]!.idx * 6; if (Number.isNaN(b[q]!) || b[q + 4]! <= b[p + 1]! + 1) continue;
      const ox = Math.min(b[p + 3]!, b[q + 3]!) - Math.max(b[p]!, b[q]!) > 0.5, oz = Math.min(b[p + 5]!, b[q + 5]!) - Math.max(b[p + 2]!, b[q + 2]!) > 0.5;
      if (oz && b[q]! >= b[p + 3]! - 1 && b[q]! <= b[p + 3]! + m) sides |= 1; if (oz && b[q + 3]! <= b[p]! + 1 && b[q + 3]! >= b[p]! - m) sides |= 2;
      if (ox && b[q + 2]! >= b[p + 5]! - 1 && b[q + 2]! <= b[p + 5]! + m) sides |= 4; if (ox && b[q + 5]! <= b[p + 2]! + 1 && b[q + 5]! >= b[p + 2]! - m) sides |= 8;
    }
    return (sides & 3) === 3 || (sides & 12) === 12;
  };
  // ── 박자: 어떤 부품을 개별로 보일까 → 구간(seg) → 시간표 ──
  const cand = Array.from({ length: N }, (_, i) => i).filter((i) => o.fullBuild || N <= K.feature.allIndividualMax || score[i]! > 0).sort((a, b) => score[b]! - score[a]! || a - b);
  let forced = false; // 면의 부품은 점수 · 개별 부품 수와 상관없이 하나씩 (길이에 들어갈 때 — 아래에서 켠다)
  const maxInd = Math.min(cand.length, o.fullBuild ? N : K.feature.individualMax);
  const build = (k: number): { segs: GuidedSeg[]; pairs: number } => {
    const ind = new Uint8Array(N); for (let t = 0; t < k; t++) ind[cand[t]!] = 1;
    if (forced) for (let i = 0; i < N; i++) if (faceAt(i) >= 0) ind[i] = 1;
    const used = new Uint8Array(N); const segs: GuidedSeg[] = []; let pairs = 0; let run: number[] = [];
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
        for (let j = i + 1; j < Math.min(N, i + 1 + K.pair.lookahead); j++) if (!used[j] && !(forced && faceAt(i) >= 0) && compOf[j] === compOf[i] && lumpOf[j] === lumpOf[i] && (!pace || zoneAt(j) === zoneAt(i)) && sameBlock(i, j) && isMirror(i, j) && !touching(i, j) && canJoin(i, j)) { used[j] = 1; idxs.push(j); pairs++; break; }
        segs.push({ kind: 'ind', idxs, comp: compOf[i]!, rest: score[i]! >= 1 });
      } else { if (run.length && (compOf[run[run.length - 1]!] !== compOf[i] || zoneAt(run[run.length - 1]!) !== zoneAt(i) || lumpOf[run[run.length - 1]!] !== lumpOf[i] || (forced && faceAt(run[run.length - 1]!) !== faceAt(i)))) flush(); run.push(i); }
    }
    flush();
    return { segs, pairs };
  };
  /** 시간표 (프레임, 소수): 부품마다 놓이는 때. 합이 간격(variable)과 고정(fixed)으로 갈린다 — 간격은 scaleI · scaleB로 늘이고 줄인다 */
  // extra = 구간(개별 부품 · 묶음) 사이에 더 넣는 프레임 (묶음 안 간격 · 비행 · 회전 박자는 그대로)
  const layout = (segs: readonly GuidedSeg[], sI: number, sB: number, extra = 0) => {
    const at: number[] = new Array(N).fill(0); let t = 0; let fixed = 0, varI = 0, varB = 0; let prevComp = -1; let prevZone = 0; let prevRest = false; let first = true; let prevFace = -1;
    let prevLump = -1; const docks: GuidedDock[] = []; const turnDocks: GuidedDock[] = [];
    // 지금 차례인 구역: 첫 도착(head) · 그 비행(headFl) · 제 부품의 마지막 도착(own) · 이 차례에 놓은 칸
    let turn = -1, head = 0, headFl = 0, own = 0, pad = 0; const inTurn: number[] = [];
    /** 구역 차례가 hold보다 짧으면 그 안의 간격을 고르게 늘려요 (날 부품이 한 순간뿐이면 뒤에 쉬어요) */
    const closeTurn = () => {
      const span = own - head + headFl; if (turn < 0 || span >= hold) return;
      const was = t;
      if (own > head) { const f = (hold - headFl) / (own - head); for (const i of inTurn) at[i] = head + (at[i]! - head) * f; for (const d of turnDocks) { d.start = Math.round(head + (d.start - head) * f); d.end = Math.round(head + (d.end - head) * f); } t = head + (t - head) * f; } else t += hold - span;
      pad += t - was;
    };
    /** 지금까지 옆에서 만든 덩어리(prevLump)를 옮겨 붙인다: 마지막 부품이 놓이고 → 쉼 → 옮기기 → 누르기. settle = 뒤에 부품이 더 있을 때의 틈 */
    const dock = (settle: boolean) => {
      const d = dockFrames(); const start = Math.round(t) + d.hold; const end = start + d.carry + d.press; const next = end + (settle ? d.settle : 0);
      const rec = { lump: prevLump, start, end }; docks.push(rec); turnDocks.push(rec); fixed += next - Math.round(t); t = next;
      if (turn >= 0 && zoneAt(lumps[prevLump]!.lo) === turn) own = end;
    };
    segs.forEach((sg) => {
      const lump = lumpOf[sg.idxs[0]!]!; const moved = lump !== prevLump; if (moved && prevLump >= 0) dock(true);
      const nextTurn = turnOf?.[sg.idxs[0]!] ?? -1; const opens = nextTurn !== turn;
      if (opens && hold) closeTurn();
      const g = tm(sg.idxs[0]!); const fl = flightOf(sg); const gapI = pI * sI * g; const gapB = pB * sB * g; let arr: number;
      // 각도를 고정한 덩어리로 들어가는 틈 (사용자 덩어리): 구도가 바뀌는 틈보다 길면 그만큼
      const gapG = pace && !neutral && !first && zoneAt(sg.idxs[0]!) !== prevZone ? pace.gapAt(sg.idxs[0]!) : 0;
      if (first) { arr = fl; fixed += fl; first = false; }
      else if (sg.comp !== prevComp) { const win = Math.max((neutral ? stage.autoWindows ?? windows : windows)[sg.comp]!, gapG); t = Math.round(t); arr = t + win + fl + extra; fixed += win + fl; }
      else if (gapG > 0) { t = Math.round(t); arr = t + gapG + fl + extra; fixed += gapG + fl; }
      else if (forced && faceAt(sg.idxs[0]!) !== prevFace) { const g = faceGap(prevFace, faceAt(sg.idxs[0]!)); t = Math.round(t); arr = t + g + fl + extra; fixed += g + fl; } // 면이 바뀐다 (면에 들어가고 나올 때도): 앞 부품이 놓인 뒤 카메라가 도는 틈
      else if (zoneAt(sg.idxs[0]!) !== prevZone || moved) { t = Math.round(t); arr = t + fl + extra; fixed += fl; } // 덩어리를 만들기 시작할 때 · 붙인 뒤도 같다. 다음 구역은 앞 구역의 마지막 부품이 놓인 뒤에 날기 시작한다
      else if (sg.kind === 'ind') { const f = forced && faceAt(sg.idxs[0]!) >= 0 ? facePitch : 1; arr = t + gapI * f + (prevRest ? rI * sI * g : 0) + extra; varI += pI * g * f + (prevRest ? rI * g : 0); }
      else { arr = t + gapB + (prevRest ? rI * sI * g : 0) + extra; varB += pB * g; varI += prevRest ? rI * g : 0; }
      if (sg.kind === 'ind') { for (const i of sg.idxs) at[i] = arr; t = arr; }
      else { sg.idxs.forEach((i, m) => { at[i] = arr + m * gapB; }); t = arr + (sg.idxs.length - 1) * gapB; varB += (sg.idxs.length - 1) * pB * g; }
      if (opens) { turn = nextTurn; inTurn.length = 0; turnDocks.length = 0; head = arr; headFl = fl; own = t; } else if (zoneAt(sg.idxs[0]!) === turn) own = t;
      inTurn.push(...sg.idxs);
      prevComp = sg.comp; prevZone = zoneAt(sg.idxs[0]!); prevRest = sg.kind === 'ind' && sg.rest; prevLump = lump; prevFace = faceAt(sg.idxs[0]!);
    });
    if (prevLump >= 0) dock(false);
    if (hold) closeTurn();
    return { at, last: t, fixed: fixed + pad, varI, varB, docks };
  };
  // ── 흐름 (G.beat.flow): 놓는 순서 · 구간은 위 그대로, 때만 덩어리 안에서 고르게. 옆에서 만드는 덩어리(lumps)가 있으면 예전 박자 ──
  const FL = B.flow; const flow = FL.enabled && !lumps.length;
  /** 비행 프레임 (덩어리 속도 1) — 간격을 정할 때 같이 정한다 */
  let flowF = sec(FL.maxFlightSeconds);
  const flowFlight = (i: number): number => { const g = tm(i); return g === 1 ? flowF : Math.max(2, Math.round(flowF * flightScaleOf(g))); };
  /** cap = 마지막 부품이 놓이는 프레임. null = 자연 길이 (예전 박자의 자연 길이 base × paceScale) */
  const flowLayout = (segs: readonly GuidedSeg[], cap: number | null, base = 0) => {
    const slots = segs.flatMap((sg) => (sg.kind === 'ind' ? [sg.idxs] : sg.idxs.map((i) => [i])));
    // 덩어리가 바뀌는 곳에서만 쉰다 — 카메라가 크게 도는 틈(windows)이 있으면 그만큼
    const plainGap = (k: number): number => {
      const i = slots[k]![0]!; const prev = slots[k - 1]![0]!; if (zoneAt(i) === zoneAt(prev)) return 0;
      const turnGap = compOf[i] !== compOf[prev] ? (stage.autoWindows ?? windows)[compOf[i]!]! : 0;
      return Math.max(sec(FL.zoneGapSeconds), turnGap);
    };
    const gap = slots.map((x, k) => (k && zoneAt(x[0]!) !== zoneAt(slots[k - 1]![0]!) ? Math.max(plainGap(k), pace && !neutral ? pace.gapAt(x[0]!) : 0) + 1 : 0)); // +1 = 프레임 반올림 몫
    // 덩어리의 첫 부품은 앞 덩어리의 마지막 부품이 놓이고 gap을 쉰 뒤에 출발한다 (간격 대신 gap + 비행)
    const weight = slots.map((x, k) => (k && !gap[k] ? tm(x[0]!) : 0)); const sum = weight.reduce((n, w) => n + w, 0); const gaps = gap.reduce((n, g) => n + g, 0); const turns = gap.filter((g) => g > 0).length;
    // 보통 속도의 간격 · 비행을 먼저 정하고(덩어리 속도는 그 덩어리의 간격 · 비행만 늘이고 줄인다) 영상 길이는 그 합
    // 고정 각도 덩어리의 더 긴 틈은 간격을 줄이지 않고 영상 길이에 더한다 (extra)
    const gapsPlain = gap.reduce((t, g, k) => t + (g ? plainGap(k) : 0), 0); const fixed0 = sec(FL.maxFlightSeconds) * (turns + 1) + gaps; const n = Math.max(1, slots.length - 1 - turns);
    const plainEnd = Math.max(base * FL.paceScale, (N / ASM_CONFIG.pace.maxPartsPerSecond) * fps);
    // cap을 보통 속도로 환산한 길이. 길이가 늘어도 비행은 자연 길이의 것 그대로, 짧아지면 같이 빨라진다
    const own = cap === null ? plainEnd : Math.max(0, fixed0 + (Math.max(0, cap - fixed0) * n) / Math.max(1e-6, sum));
    const paced = Math.min(own, base > 0 ? plainEnd : own);
    flowF = Math.max(sec(FL.minFlightSeconds), Math.min(sec(FL.maxFlightSeconds), Math.round((FL.inAir * Math.max(0, paced - gapsPlain)) / Math.max(1, slots.length))));
    const first = slots.length ? flowFlight(slots[0]![0]!) : 0; const fixed = first + gap.reduce((t, g, k) => t + (g ? g + flowFlight(slots[k]![0]!) : 0), 0);
    const plain = Math.max(0, plainEnd - flowF * (turns + 1) - gapsPlain) / n;
    // 덩어리마다: 간격의 무게(w)와 첫 부품의 비행(fl). 구역마다의 가장 짧은 시간(zoneMinSeconds)에 못 미치는 덩어리는 그 안의 간격을 고르게 늘려요 (날 부품이 하나뿐이면 뒤에 쉬어요)
    const zones: { w: number; fl: number }[] = []; const zoneOfSlot = slots.map((x, k) => { if (!k || gap[k]) zones.push({ w: 0, fl: flowFlight(x[0]!) }); const z = zones.length - 1; zones[z]!.w += weight[k]!; return z; });
    const floorOf = (z: { fl: number }, h: number) => Math.max(0, h - z.fl);
    const total = (p: number, h: number) => fixed + zones.reduce((t, z) => t + Math.max(floorOf(z, h), z.w * p), 0);
    /** ok를 지키는 가장 큰 값 (0 ~ max) */
    const largest = (max: number, ok: (v: number) => boolean) => { let lo = 0, hi = max; for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (ok(mid)) lo = mid; else hi = mid; } return lo; };
    // 길이가 정해져 있으면: 작은 덩어리의 가장 짧은 시간을 먼저 지키고 큰 덩어리의 간격을 줄여요. 그러면 큰 덩어리가 너무 몰릴 만큼(고른 간격의 zonePaceShare 미만) 모자랄 때만 가장 짧은 시간도 줄여요
    let p = plain, h = zoneMin;
    if (cap !== null) {
      const least = sum > 0 ? Math.min(plain, (Math.max(0, cap - fixed) / sum) * FL.zonePaceShare) : 0;
      if (total(least, zoneMin) > cap) h = largest(zoneMin, (v) => total(least, v) <= cap);
      p = largest(Math.max(plain, cap), (v) => total(v, h) <= cap);
    }
    const pitches = zones.map((z) => (z.w > 0 ? Math.max(p, floorOf(z, h) / z.w) : 0));
    const at: number[] = new Array(N).fill(0); let t = first;
    slots.forEach((x, k) => {
      const z = zoneOfSlot[k]!;
      if (gap[k]) { const before = zones[z - 1]!; t += (before.w > 0 ? 0 : floorOf(before, h)) + gap[k]! + flowFlight(x[0]!); } else t += weight[k]! * pitches[z]!;
      for (const i of x) at[i] = t;
    });
    return { at, last: t, fixed, varI: t - fixed, varB: 0, docks: [] as GuidedDock[] };
  };
  const limit = (cap: number, sBv = 1) => { // cap 프레임 안에 마지막 부품이 놓이는 가장 큰 개별 부품 수 (이진 탐색 — 같은 크기에서 시간이 크게 줄지 않는 곳은 선형으로 마무리)
    let lo = 0, hi = maxInd; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (layout(build(mid).segs, 1, sBv).last <= cap) lo = mid; else hi = mid - 1; }
    while (lo > 0 && layout(build(lo).segs, 1, sBv).last > cap) lo--;
    return lo;
  };
  const natCap0 = o.fullBuild || o.compact ? Infinity : naturalMaxFrames(N, fps);
  // 개별 부품 수 (이진 탐색): 보통 속도(묶음 간격 pB)로 minIndividual개 이상 들어가면 그만큼, 안 들어가면(부품이 많고 시간이 짧다) 묶음 간격을 편안한 값(comfortPitchFrames)까지 줄여서 더 들인다.
  // 비행은 어느 쪽에서도 줄이지 않는다 (H6). 묶음 간격이 편안한 값에서도 못 들어가면 마지막 수단으로 minIndividual개만 남기고 더 줄인다 (compress)
  const comfort = Math.min(1, B.burst.comfortPitchFrames / Math.max(1e-6, pB)); const minPitch = B.burst.minPitchFrames / Math.max(1e-6, pB);
  const pick = (cap: number): { k: number; sb: number } => {
    const normal = limit(cap, 1); if (normal >= Math.min(K.feature.minIndividual, maxInd)) return { k: normal, sb: 1 };
    const eased = limit(cap, comfort); return { k: Math.max(eased, Math.min(limit(cap, minPitch), K.feature.minIndividual)), sb: comfort };
  };
  // 개별 부품 수는 면이 없던 때와 같게 고르고(자연 길이의 위쪽 natural 안에서), 그 위에 면의 부품을 하나씩 놓는 시간을 더 준다 (face.maxExtraSeconds까지 — 넘으면 면도 점수대로)
  neutral = !!pace;
  const nat = pick(Math.min(natCap0, 1e9)); let natural = layout(build(nat.k).segs, 1, nat.sb); let natCap = natCap0;
  /** 속도를 건 계획의 개별 부품 수: 보통 속도의 자연 길이 장면이 고르는 수 그대로 (그 장면의 W − 1 = 반올림한 자연 길이) — 덩어리 하나의 속도가 다른 덩어리의 묶음을 바꾸지 않게 */
  let kN = nat.k; const neutralK = () => { kN = pick(Math.min(natCap, Math.round(natural.last))).k; };
  let plainLast = natural.last; // 면에 더 쓰는 시간을 뺀 자연 길이 — 속도 슬라이더의 빠른 쪽 끝은 이 길이로 잰다 (면 시간은 빨라지면 같이 줄어든다)
  let neutralLast = natural.last; // 덩어리 속도를 걸기 전의 자연 길이 (흐름의 기준)
  if (faces) {
    let plain = natural.last; const lay = () => layout(build(nat.k).segs, 1, nat.sb);
    /** 면에 더 쓰는 시간을 budget 프레임 안에 맞춘다: 먼저 면 안의 타일 간격을 줄이고(face.minPitchScale까지), 그래도 넘으면 타일이 많은 면부터 하나씩 놓는다(카메라도 그 면 앞으로 간다).
     *  남는 작은 면은 놓는 차례(판 먼저 · 면을 끝까지 · 겉 타일 마지막)만 지킨 채 점수대로 온다. 면 사이 틈은 줄이지 않는다 (줄이면 카메라가 못 따라간다) */
    const fitFaces = (budget: number) => {
      forced = true; facePitch = 1; faceSkip = null; let withFaces = lay();
      if (withFaces.last - plain > budget) { facePitch = K.face.minPitchScale; withFaces = lay(); if (withFaces.last - plain <= budget) { let lo: number = K.face.minPitchScale, hi = 1; for (let n = 0; n < 8; n++) { facePitch = (lo + hi) / 2; if (lay().last - plain > budget) hi = facePitch; else lo = facePitch; } facePitch = lo; withFaces = lay(); } }
      if (withFaces.last - plain > budget) {
        const size = new Int32Array(faces.normal.length); for (let i = 0; i < N; i++) { const f = faces.of[seq[i]!.idx]!; if (f >= 0) size[f]!++; }
        const byMost = [...size.keys()].sort((a, b) => size[b]! - size[a]! || a - b); const skip = new Uint8Array(size.length); faceSkip = skip;
        const keep = (k: number) => { skip.fill(1); for (let n = 0; n < k; n++) skip[byMost[n]!] = 0; return lay(); };
        let lo = 0, hi = byMost.length; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (keep(mid).last - plain > budget) hi = mid; else lo = mid; }
        withFaces = keep(lo); if (lo === 0) { forced = false; faceSkip = null; }
      }
      return withFaces;
    };
    const full = fitFaces(sec(K.face.maxExtraSeconds));
    if (forced) { natCap = natCap0 === Infinity ? Infinity : Math.max(natCap0, Math.ceil(full.last) + 1); natural = full; neutralLast = full.last; }
    if (pace) {
      // 속도를 건 길이로 다시 잰다 (구조는 위에서 보통 속도로 정한 그대로)
      neutralK(); neutral = false; const was = { forced, facePitch, faceSkip } as { forced: boolean; facePitch: number; faceSkip: Uint8Array | null };
      forced = false; plain = lay().last; plainLast = plain; forced = was.forced; facePitch = was.facePitch; faceSkip = was.faceSkip;
      natural = lay(); if (forced) natCap = natCap0 === Infinity ? Infinity : Math.max(natCap0, Math.ceil(natural.last) + 1);
    }
    // 장면이 자연 길이보다 짧으면(목표 길이 · 빠르게): 면에 쓰는 시간부터 그 길이에 맞춘다 — 묶음을 눌러 담으면 부품이 몰려 서로 뚫는다 (2026-12-25. 자연 길이(Auto 1×)에서는 모든 면을 하나씩 놓는다)
    if (forced && W - 1 < natural.last) fitFaces(Math.max(0, W - 1 - plain));
  }
  else if (pace) { neutralK(); neutral = false; natural = layout(build(nat.k).segs, 1, nat.sb); plainLast = natural.last; }
  neutral = false;
  // 장면이 면을 하나씩 놓기에도 모자라면 면도 점수대로
  if (!flow && forced && layout(build(0).segs, 0.35, B.burst.minPitchFrames / Math.max(1e-6, pB)).last > W - 1) forced = false; // 간격을 다 줄여도 안 들어갈 때만 (2026-12-25 — 예전에는 보통 간격으로 안 들어가면 껐다)
  if (flow) { neutral = false; natural = flowLayout(build(nat.k).segs, null, neutralLast); plainLast = natural.last; }
  const naturalFrames = Math.round(natural.last) + 1 + tailFrames;
  const paceFrames = Math.round(plainLast) + 1 + tailFrames;
  // 길이를 줄여 맞추면 옮기는 시간도 같은 비율로 (minTimeScale까지) — 속도를 올린 영상에서 붙이는 동작만 느리지 않게
  if (lumps.length) dockScale = Math.max(L.minTimeScale, Math.min(1, (W - 1) / Math.max(1, natural.last)));
  // 속도를 건 계획: 장면이 그 자연 길이를 담으면 보통 속도에서 고른 구조 그대로 (다른 덩어리가 달라지지 않는다). 모자랄 때만 그 길이에 맞춰 다시 고른다
  // 흐름은 길이가 짧아도 구조(개별 부품 · 면)를 바꾸지 않는다 — 간격만 달라진다
  const k = flow ? nat.k : pace ? (W - 1 >= Math.round(natural.last) ? kN : pick(W - 1).k) : pick(Math.min(natCap, W - 1)).k; const built = build(k); let lay = flow ? flowLayout(built.segs, o.target ? W - 1 : Math.min(W - 1, Math.round(natural.last * B.stretch)), neutralLast) : layout(built.segs, 1, 1);
  // 늘이거나 줄인다: 남으면 간격만 stretch까지(Target이면 아래에서 마저 채운다), 모자라면 묶음 간격 → 개별 간격 순으로 (비행 · 회전 박자는 그대로)
  let compressed = false; let sI = 1, sB = 1; const cap = W - 1;
  /** 묶음 간격 → 개별 간격 → 둘 다의 차례로 줄여서 cap에 맞춘다 */
  const squeeze = () => {
    const minB = B.burst.minPitchFrames / Math.max(1e-6, pB);
    // 면을 하나씩 놓는 계획은 개별 간격부터 줄인다 (face.minPitchScale까지) — 묶음 간격부터 줄이면 면이 아닌 부품들이 한꺼번에 몰려와 서로 뚫는다 (2026-12-25)
    if (forced && lay.varI > 0) { sI = Math.max(K.face.minPitchScale, Math.min(1, (cap - lay.fixed - lay.varB) / lay.varI)); lay = layout(built.segs, sI, 1); if (lay.last <= cap) return; }
    const roomB = cap - lay.fixed - lay.varI * sI; sB = lay.varB > 0 ? Math.max(minB, Math.min(1, roomB / lay.varB)) : 1;
    if (lay.fixed + lay.varI * sI + lay.varB * sB > cap) sI = Math.max(0.35, Math.min(sI, (cap - lay.fixed - lay.varB * sB) / Math.max(1e-6, lay.varI)));
    lay = layout(built.segs, sI, sB);
    // 구역의 가장 짧은 시간 몫은 간격을 줄이면 늘어나서, 그것이 있으면 몇 번 더 줄인다
    for (let n = 0; n < (hold ? 6 : 1) && lay.last > cap; n++) { const f = Math.max(0.01, (cap - lay.fixed) / Math.max(1e-6, lay.last - lay.fixed)); sI *= f; sB *= f; lay = layout(built.segs, sI, sB); }
  };
  if (flow) compressed = W - 1 < natural.last - 1;
  else if (lay.last > cap) {
    compressed = true; squeeze();
    // 구역마다의 가장 짧은 시간까지 지키면 들어가지 않는 길이: 0으로 만들지 않고 들어가는 가장 큰 값을 찾는다 (이진 탐색)
    if (lay.last > cap && hold) {
      const fits = (h: number) => { hold = h; sI = sB = 1; lay = layout(built.segs, sI, sB); if (lay.last > cap) squeeze(); return lay.last <= cap; };
      let lo = 0, hi = hold - 1;
      while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (fits(mid)) lo = mid; else hi = mid - 1; }
      fits(lo);
    }
  } else if (!o.compact) { const s = Math.min(B.stretch, lay.varI + lay.varB > 0 ? (cap - lay.fixed) / (lay.varI + lay.varB) : 1); if (s > 1) { sI = s; sB = s; lay = layout(built.segs, sI, sB); } }
  // 길이를 사람이 정했는데(Target) 위의 늘이기(stretch)로도 남으면, 남는 시간을 구간 사이에 고르게 넣는다 — 일찍 끝나 멈춘 그림이 남지 않게
  let extra = 0;
  if (!flow && o.target && built.segs.length > 1) {
    // 구역의 가장 짧은 시간 몫은 간격을 넣으면 줄어들어서, 구역이 있으면 남는 시간을 몇 번에 나눠 마저 채운다
    for (let n = 0; n < (hold ? 4 : 1); n++) {
      const room = cap - lay.last - stage.views.length; // 구도가 바뀌는 곳의 반올림 몫을 남긴다
      if (room <= 0) break;
      extra += room / (built.segs.length - 1); lay = layout(built.segs, sI, sB, extra);
    }
  }
  // 늘이기 · 사이 넣기 뒤의 프레임 반올림(회전 마감 · 구역 · 붙이기)으로 몇 프레임 넘칠 수 있다. 덩어리가 있으면 넘친 만큼 되돌려 다시 놓은 뒤에 판정한다 — 그러지 않으면 긴 길이에서 덩어리가 1초 차이로 켜졌다 꺼진다
  for (let n = 0; lumps.length && !compressed && n < 8 && lay.last > cap; n++) {
    const over = lay.last - cap + 1;
    if (extra > 0) extra = Math.max(0, extra - over / Math.max(1, built.segs.length - 1));
    else { const f = Math.max(0, 1 - over / Math.max(1, lay.last - lay.fixed)); sI *= f; sB *= f; }
    lay = layout(built.segs, sI, sB, extra);
  }

  // ── 트랙 ──
  const spot = o.settings?.spotlight === 'off' ? undefined : o.settings?.spotlight ?? o.spotlight; // H12: 강조는 사람이 고를 때만 (기본 꺼짐)
  const sp = (): NonNullable<AnimationTrack['spotlight']> => ({ dim: C.spotlight.dim, strength: C.spotlight.strength[spot ?? 'normal'], lead: Math.round(C.spotlight.leadSeconds * fps), hold: Math.max(0, Math.min(Math.round(C.spotlight.holdSeconds * fps), tailFrames - 2)) });
  const tracks: AnimationTrack[] = []; const beats: SeqBeat[] = []; let individual = 0; let bursts = 0; let lastArrival = 0; const flights: number[] = [];
  const idsOf = (idxs: readonly number[]) => idxs.map((i) => seq[i]!.inst.id);
  const sourceOrder: AnimationTrack['order'] = order.source === 'build-step' ? 'build-step' : 'bottom-up';
  built.segs.forEach((sg) => {
    // 흐름은 모든 부품이 같은 움직임 (묶음의 것): 느려졌다 빨라지는 구간이 없게
    const ind = sg.kind === 'ind'; const eased = ind && !flow; const F = flow ? flowFlight(sg.idxs[0]!) : flightOf(sg); const fs = F / (eased ? fI : fB); const cfg = eased ? K.seat.individual : K.seat.burst; const m = sg.idxs.length; flights.push(F);
    const arr0 = Math.round(lay.at[sg.idxs[0]!]!); const arrLast = Math.round(Math.max(...sg.idxs.map((i) => lay.at[i]!)));
    const startFrame = Math.max(0, arr0 - F); const span = Math.max(F, arrLast - startFrame); const duration = Math.min(span + 1, o.frames - startFrame);
    const k = lumpOf[sg.idxs[0]!]!; const dock = k >= 0 ? lay.docks.find((d) => d.lump === k)! : null;
    // 덩어리 트랙은 덩어리가 붙는 프레임까지 이어진다 — 부품 비행은 앞 build, 옮기기는 from 뒤
    const total = dock ? Math.max(duration + 2, Math.min(dock.end - startFrame + 1, o.frames - startFrame)) : duration;
    const lumpField = (): NonNullable<AnimationTrack['lump']> => {
      const l = lumps[k]!; const d = dockFrames(); const whole = Math.max(1, total - 1);
      const from = Math.max(0.0001, Math.min(0.9999, (dock!.start - startFrame) / whole));
      return { offset: l.offset, via: l.via, press: Math.max(0.05, Math.min(0.95, d.press / (d.carry + d.press))), build: Math.min(from, (duration - 1) / whole), from };
    };
    const realSpan = duration - 1; const stagger = !ind && m > 1 ? Math.min(0.95, Math.max(0, 1 - F / Math.max(F, realSpan))) : 0;
    // 좁은 자리(이미 놓인 부품이 맞은편 두 쪽에서 감싼 자리 — 벽 사이 · 우물 안)에 들어가는 부품은 돌리지 않는다: 돌면서 내려가면 옆 부품의 스터드를 스친다 (지표 M20)
    const spin = eased && !(forced && faceAt(sg.idxs[0]!) >= 0) && !sg.idxs.some(tight) ? S.rotation ?? cfg.spinDeg : 0; // 면의 부품(이웃 타일 사이에 앉는다)도 돌리지 않는다
    tracks.push(createAnimationTrack({
      id: `${o.idPrefix}-p${tracks.length + 1}`, kind: 'assemble', name: 'Build up', unit: 'part', direction: 'above', distanceStuds: 400, distanceFit: K.reach.distanceFit, order: sourceOrder,
      easing: eased ? 'ease-in-out' : 'ease-out', curve: eased ? 'ease-in-out' : 'ease-out', spinDeg: spin, seed: o.seed, targetIds: idsOf(sg.idxs), startFrame, durationFrames: total,
      reach: eased ? K.reach.individual : K.reach.burst, insert: 'axis', seat: { hoverMm: cfg.hoverMm, alignFrames: Math.min(60, Math.round(cfg.alignSeconds * fps * fs)), pressFrames: Math.min(60, sec(cfg.pressSeconds * fs)), creep: cfg.creep, listed: true },
      ...(dock ? { lump: lumpField() } : {}), ...(ind && m > 1 ? { stagger: 0 } : !ind && m > 1 ? { stagger } : {}), ...(ind && spot ? { spotlight: sp() } : {}),
    }));
    lastArrival = Math.max(lastArrival, startFrame + total - 1);
    beats.push({ kind: ind ? 'feature' : 'burst', ids: idsOf(sg.idxs), group: groupOfIdx[sg.idxs[0]!]!, startFrame, durationFrames: duration });
    if (ind) individual += m; else bursts++;
  });

  // 옮기는 시간을 빼고 부품을 놓는 데 남는 시간이, 부품이 서로 뚫지 않는 가장 짧은 길이(조립 속도 상한과 같은 값)보다 짧은가
  const carried = lay.docks.reduce((n, d) => n + d.end - d.start + dockFrames().hold + dockFrames().settle, 0);
  const crowded = lay.last - carried < (N / ASM_CONFIG.pace.maxPartsPerSecond) * fps;
  return { /** 면을 하나씩 놓는 계획인가 (길이가 모자라면 아니다 — 카메라도 면 구도를 쓰지 않는다) */ faced: forced, faceSkip, segs: built.segs, pairs: built.pairs, tracks, /** 구간(segs)마다 부품 하나의 비행 프레임 (속도가 걸린 값) */ flights, beats, individual, bursts, lastArrival, naturalFrames, paceFrames, compressed, /** 덩어리를 넣으면 길이에 들어가지 않거나, 구역의 가장 짧은 시간을 지킬 수 없거나, 부품이 너무 빽빽해진다 — 부르는 쪽이 덩어리 없이 다시 짠다 */ overflow: lumps.length > 0 && (lay.last > cap || hold < zoneMin || crowded) };
}
