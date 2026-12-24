// 조립 시퀀스 "Spread" (퍼져서 모이기 — 2026-12-24 재설계): 모든 부품이 모델 옆 바닥에 가지런히 펼쳐져 있고, 사람이 하나씩 집어 옆의 빈 자리에서 모델을 쌓는다.
// 펼친 쪽은 점점 비고 모델 쪽은 점점 자란다. 순수 · 결정적. 숫자는 ../../media-assembly-spread-config (TBD).
//
//  순서   : "설명서처럼"과 같은 순서 함수를 그대로 부른다 (assemblyZones → guidedOrder — 구역 · 받침 규칙이 그대로 따라온다. 그쪽이 바뀌면 이 스타일도 같이 바뀐다).
//  묶음   : 조립 구역을 따라 묶음(봉지)으로 나눈다. 묶음 하나 = 펼친 자리의 구획 하나 = 구도 하나. 먼저 조립하는 묶음이 모델에서 가장 멀다 —
//           먼 구획부터 비워 가니 남은 부품과 모델이 늘 한 화면에 있고, 화면이 모델 쪽으로 조여 든다 (큰 모델도 뒤로 갈수록 부품이 크게 보인다).
//  박자   : 한 번에 하나씩 집는다 (beat마다 트랙 하나). 부품이 많으면 박자를 두 배로 늘리고 이웃한 차례의 부품 몇 개를 한 줌으로 집는다 — 동시에 나는 것은 한두 줌.
//  길     : 펼친 자리 → 들어 올림 → 옮김 → 내려앉음 (AnimationTrack.start 'table' — evaluate · approach가 막히지 않는 길을 고른다). 돌지 않는다.
//  카메라 : 묶음 사이의 쉬는 박자(부품이 날지 않는다)에만 구도를 바꾼다. 구도 = 모델 + 아직 남은 구획. 마지막은 완성 모델 와이드 (Reveal 장면의 처음과 같다).
import { SPREAD_CONFIG as C } from '../../media-assembly-spread-config';
import { tableLayoutOf } from '../evaluate';
import { createAnimationTrack } from '../ops';
import { TABLE_BAG_MAX, type AnimationTrack, type Bounds, type CameraShot, type Vec3 } from '../schema';
import { guidedOrder } from './guided-order';
import { tableSideOf } from './table-layout';
import { emptySequence, type AssemblySequence, type SeqBeat, type SeqGroup, type SeqTurn, type SequenceInput } from './types';
import { assemblyZones } from './zones';

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

/** 순서의 칸마다 묶음 번호 (0부터, 늘어나기만 한다). zone = 순서의 칸마다 구역 번호 (없으면 한 구역) */
export function spreadBags(n: number, zone?: readonly number[], maxBags: number = C.bags.maxBags): number[] {
  // 구역이 이어진 구간 — 짧은 구간(뒤늦게 마무리하는 부품 몇 개)은 앞 구간에 붙인다
  const runs: number[] = []; const minRun = Math.max(1, Math.floor(C.bags.min / 2));
  for (let i = 0; i < n; ) { let j = i + 1; while (j < n && zone && zone[j] === zone[i]) j++; if (!zone) j = n; if (runs.length && j - i < minRun) runs[runs.length - 1]! += j - i; else runs.push(j - i); i = j; }
  if (runs.length > 1 && runs[0]! < minRun) { runs[1]! += runs[0]!; runs.shift(); }
  const cap = Math.max(1, Math.min(maxBags, C.bags.maxBags, TABLE_BAG_MAX + 1));
  for (let grow = 1; ; grow *= 1.3) {
    const target = clamp(n / C.bags.count, C.bags.min, C.bags.max) * grow; const out: number[] = []; let bag = 0;
    for (const len of runs) { const pieces = Math.max(1, Math.round(len / target)); for (let k = 0; k < len; k++) out.push(bag + Math.min(pieces - 1, Math.floor((k * pieces) / len))); bag += pieces; }
    if (bag <= cap) return out;
    if (grow > 1e3) return out.map((b) => Math.floor((b * cap) / bag)); // 구역이 상한보다 많다: 이웃 구역끼리 합친다
  }
}

type Beat = { bag: number; from: number; to: number };
/** 박자 계획: 부품 수 → 박자 간격(프레임) · 박자들 (순서의 [from, to) 칸을 한 번에 집는다). 자연스러운 빠르기 — 장면 길이에 맞추는 것은 spreadPlan */
function naturalBeats(bags: readonly number[], fps: number): { gap: number; beats: Beat[] } {
  const T = C.timing; const n = bags.length; const base = n * T.beatSeconds;
  const seconds = base > T.longSeconds ? T.longSeconds * Math.sqrt(base / T.longSeconds) : base;
  const perBeat = base / Math.max(1e-6, seconds); const wide = perBeat > T.handfulAt;
  const gap = Math.max(1, fps * T.beatSeconds * (wide ? 2 : 1)); const total = Math.max(1, Math.round((seconds * fps) / gap));
  return { gap, beats: beatsFor(bags, total) };
}
/** 박자 total개 안팎을 묶음마다 부품 수에 비례해 나눈다 (묶음마다 하나 이상, 묶음을 넘지 않는다) */
function beatsFor(bags: readonly number[], total: number): Beat[] {
  const n = bags.length; const out: Beat[] = [];
  for (let i = 0; i < n; ) {
    let j = i; while (j < n && bags[j] === bags[i]) j++;
    const len = j - i; const m = clamp(Math.round((len * total) / n), 1, len);
    for (let k = 0; k < m; k++) { const a = i + Math.floor((k * len) / m), b = i + Math.floor(((k + 1) * len) / m); if (b > a) out.push({ bag: bags[i]!, from: a, to: b }); }
    i = j;
  }
  return out;
}
const framesOf = (fps: number) => { const T = C.timing; const flight = Math.max(4, Math.round(T.flightSeconds * fps)); return { lead: Math.round(T.leadSeconds * fps), flight, hand: Math.round(flight / (1 - T.stagger)), pause: Math.max(2, Math.round(T.pauseSeconds * fps)), tail: Math.max(3, Math.round(T.tailSeconds * fps)) }; };
/** 박자 간격 gap으로 놓았을 때의 총 프레임 수 (펼쳐 둔 모습 + 묶음들 + 쉬는 박자 + 완성 구도로 가는 시간) */
function totalFrames(beats: readonly Beat[], gap: number, f: ReturnType<typeof framesOf>, k = 1): number {
  let t = Math.round(f.lead * k); let prev = -1; const dur = beats.some((b) => b.to - b.from > 1) ? f.hand : f.flight; // 한 줌이 하나라도 있으면 긴 쪽으로 잡는다 (넉넉하게)
  for (const [i, b] of beats.entries()) { const last = i === beats.length - 1 || beats[i + 1]!.bag !== b.bag; if (b.bag !== prev && prev >= 0) t += Math.max(2, Math.round(f.pause * k)) + 1; prev = b.bag; t += last ? dur : gap; }
  return Math.ceil(t) + Math.max(3, Math.round(f.tail * k)) + 2;
}

function ordered(o: Pick<SequenceInput, 'model' | 'targetIds'>) {
  const ord = guidedOrder(o.model, assemblyZones(o.model)); const tset = o.targetIds ? new Set(o.targetIds) : null;
  const keep = ord.seq.map((_, i) => i).filter((i) => !tset || tset.has(ord.seq[i]!.inst.id));
  return { source: ord.source, ids: keep.map((i) => ord.seq[i]!.inst.id), zone: ord.zone ? keep.map((i) => ord.zone![i]!) : undefined };
}

/** 이 모델을 자연스러운 빠르기로 조립하는 데 드는 프레임 수 (길이 Auto가 읽는다) */
export function spreadNaturalFrames(input: Pick<SequenceInput, 'model' | 'fps' | 'targetIds'>): number {
  const { ids, zone } = ordered(input); if (!ids.length) return 0;
  const { gap, beats } = naturalBeats(spreadBags(ids.length, zone), input.fps);
  return totalFrames(beats, gap, framesOf(input.fps));
}

const union = (a: Bounds, b: Bounds | null): Bounds => (b ? { min: a.min.map((v, k) => Math.min(v, b.min[k]!)) as Vec3, max: a.max.map((v, k) => Math.max(v, b.max[k]!)) as Vec3 } : a);

export function spreadPlan(o: SequenceInput): AssemblySequence {
  const { model, fps } = o; const { ids, zone, source } = ordered(o); const N = ids.length;
  if (!N || o.frames < 8) return emptySequence(source);
  const T = C.timing; const f = framesOf(fps); let bags = spreadBags(N, zone);
  let { gap, beats } = naturalBeats(bags, fps);
  // 자연 길이보다 짧은 장면: 묶음 사이의 쉬는 시간이 길이의 bags.pauseShare를 넘지 않게 묶음을 줄인다 (짧은 영상에서 쉬다가 끝나지 않게)
  if (totalFrames(beats, gap, f) > o.frames) { bags = spreadBags(N, zone, Math.floor((C.bags.pauseShare * o.frames) / (f.hand + f.pause))); ({ gap, beats } = naturalBeats(bags, fps)); }
  // 장면 길이에 맞춘다: 모자라면 쉬는 시간부터 줄이고(절반까지), 그래도 모자라면 박자 간격을 줄이고(절반까지), 그다음은 한 번에 더 많이 집는다. 남으면(사람이 정한 길이) 간격을 늘린다
  let k = 1;
  const fits = () => totalFrames(beats, gap, f, k) <= o.frames;
  if (!fits()) {
    k = 0.5; const nat = gap;
    if (!fits()) {
      gap = nat / 2;
      for (let total = beats.length; !fits() && total > 1; ) { total = Math.max(1, Math.floor(total * 0.8)); beats = beatsFor(bags, total); }
      if (!fits()) { gap = 1; if (!fits()) return emptySequence(source); }
    } else { let lo = nat / 2, hi = nat; for (let i = 0; i < 20; i++) { gap = (lo + hi) / 2; if (fits()) lo = gap; else hi = gap; } gap = lo; }
  } else if (o.target) {
    let lo = gap, hi = gap * T.stretchMax; gap = hi;
    if (!fits()) { for (let i = 0; i < 20; i++) { gap = (lo + hi) / 2; if (fits()) lo = gap; else hi = gap; } gap = lo; }
  }
  const lead = Math.round(f.lead * k), pause = Math.max(2, Math.round(f.pause * k)), tail = Math.max(3, Math.round(f.tail * k));
  const wait = Math.round(pause * T.pauseWait), travel = Math.max(1, Math.round(pause * T.pauseTravel)), settle = Math.max(0, pause - wait - travel);
  const landscape = (() => { const [w, h] = String(o.aspect ?? '').split(':').map(Number); return !!w && !!h && w > h; })();
  const side = tableSideOf(o.endView.yawDeg + (landscape ? 90 : 0)); const wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;
  const yaw = landscape ? o.endView.yawDeg : side * 90 + (wrap(o.endView.yawDeg - side * 90) < 0 ? -1 : 1) * C.camera.sideAngleDeg;
  const tracks: AnimationTrack[] = []; const seqBeats: SeqBeat[] = []; const groups: SeqGroup[] = []; const turns: SeqTurn[] = [];
  const bagStart: number[] = []; let t = lead; let prevBag = -1; let lastEnd = lead; const bagNos: number[] = [];
  beats.forEach((b, i) => {
    if (b.bag !== prevBag) {
      if (prevBag >= 0) { t = lastEnd; turns.push({ frame: Math.round(t) + wait, durationFrames: travel, fromYawDeg: yaw, toYawDeg: yaw }); t += pause; }
      bagStart.push(Math.round(t)); bagNos.push(b.bag); groups.push({ index: groups.length, parts: 0, startFrame: Math.round(t), endFrame: Math.round(t), composition: groups.length }); prevBag = b.bag;
    }
    const many = b.to - b.from > 1; const dur = many ? f.hand : f.flight; const start = Math.round(t); const list = ids.slice(b.from, b.to);
    tracks.push(createAnimationTrack({
      id: `${o.idPrefix}-s${i + 1}`, kind: 'assemble', name: 'Build up', unit: 'part', direction: 'above', distanceStuds: 400, order: 'bottom-up', easing: 'ease-in-out', spinDeg: 0, seed: o.seed,
      targetIds: list, startFrame: start, durationFrames: dur, ...(many ? { stagger: T.stagger } : {}), start: { kind: 'table', side, bag: groups.length - 1 },
    }));
    seqBeats.push({ kind: many ? 'burst' : 'feature', ids: list, group: groups.length - 1, startFrame: start, durationFrames: dur });
    const g = groups[groups.length - 1]!; g.parts += list.length; g.endFrame = start + dur; lastEnd = Math.max(lastEnd, start + dur);
    t += gap;
  });
  const lastArrival = Math.max(...tracks.map((a) => a.startFrame + a.durationFrames - 1));
  if (lastArrival >= o.frames) return emptySequence(source);
  // ── 카메라: 묶음마다 "모델 + 아직 남은 구획" (쉬는 박자에 옮겨 간다) → 마지막 부품이 놓이면 완성 모델 와이드
  const layout = tableLayoutOf(model, tracks); const modelBox: Bounds = { min: [...model.bounds.min] as Vec3, max: [...model.bounds.max] as Vec3 };
  const shots: CameraShot[] = []; const endFrame = Math.min(o.frames - 1, lastArrival + tail);
  const fill = Math.min(0.95, C.camera.fill * (o.closeCamera ? 1.05 : 1));
  // 마지막 부품이 놓인 뒤 잠깐 멈췄다가 완성 구도로 옮겨 간다 (나는 부품이 있는 동안 구도를 바꾸지 않는다)
  const tailWait = Math.max(0, Math.min(wait, endFrame - lastArrival - 1 - Math.round(tail / 2)));
  groups.forEach((g, gi) => {
    let box = modelBox; for (let j = gi; j < groups.length; j++) box = union(box, layout?.bagBounds[j] ?? null);
    const next = gi + 1 < groups.length;
    shots.push({ frame: gi === 0 ? 0 : g.startFrame - settle, box, yawDeg: yaw, elevationDeg: C.camera.elevationDeg, fill, driftDeg: C.camera.driftDeg, travelFrames: next ? travel : Math.max(1, endFrame - lastArrival - 1 - tailWait) });
  });
  if (endFrame > (shots[shots.length - 1]?.frame ?? 0)) shots.push({ frame: endFrame, box: modelBox, yawDeg: o.endView.yawDeg, elevationDeg: o.endView.elevationDeg, fill: o.endView.fill, driftDeg: 0, travelFrames: 1 });
  const natural = naturalBeats(bags, fps);
  return {
    tracks, shots, groups, beats: seqBeats, source, compositions: shots.length, featureCount: 0, individualParts: seqBeats.filter((b) => b.ids.length === 1).length, lastArrival, parts: N,
    turns, naturalFrames: totalFrames(natural.beats, natural.gap, f),
    ...(layout ? { explodedBounds: { min: [...layout.bounds.min] as [number, number, number], max: [...layout.bounds.max] as [number, number, number] } } : {}),
  };
}
