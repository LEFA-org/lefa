// 조립 시퀀스 "Guided" (설명서처럼): 사람이 설명서를 보며 조립하는 규칙 한 벌을 코드로 (설계서 3.2 H1 ~ H7 · H11 · H12, 2026-12-24 조립 재설계 S1). 템플릿 파일 밖의 독립 모듈 — 입력(모델 · 시간 · 옵션)에서 assemble 트랙들 · 카메라 구도 · 회전 박자를 낸다.
// 순수 · 결정적 (같은 입력 → 같은 출력). 숫자는 모두 ../../media-assembly-guided-config의 GUIDED_CONFIG (TBD). 손은 그리지 않는다 — 손이 있는 느낌은 궤적(운반 → 정렬 → 누르기 → 쉼)과 박자로 낸다.
// 이 파일은 셋을 잇기만 한다: 순서(./guided-order) · 박자(./guided-beat) · 카메라(./guided-camera).
//
//  H1 순서   : (asm-r1부터 먼저) 보이는 조립 — 겉이 먼저 서고 안이 나중에 채워지지 않게, 아직 안 놓인 부품을 가리거나 덮는 부품을 미뤄요 (./guided-order 맨 위). 그 안에서 단계 → 서브모델 → 구조(아래에서 위 · 안에서 밖). 단계가 없으면(서로 다른 step 값이 둘 미만) 서브모델, 그다음 구조 순서 (sequential의 orderParts).
//             조립 구역(./zones)이 둘 이상이거나 똑같은 서브 조립이 있으면 구역 → 블록 → 판 한 장 층 → 방금 놓은 부품과 가까운 것 (guided-order의 zoneOrder) — 한 번에 한 곳만 쌓는다.
//  H2 받침   : 새로 놓이는 부품은 이미 놓인 부품이나 바닥에 닿아 있다 — connections.json(model.links)이 있으면 그것, 없으면 부품 상자가 맞닿은 것 (guided-order). 받침을 알 수 없는 부품 수는 결과(guided.unsupported)에 남는다.
//  H3 축     : 부품은 자기 로컬 축 6방향 중 스터드 축(+Y)부터 막히지 않는 첫 방향으로 들어온다 (AnimationTrack.insert = 'axis' — evaluate · approach).
//  H4 · H5   : 운반(먼 자리 → hover 높이, 이때만 부품이 돈다) → 정렬(거의 멈춘 듯 감속) → 축을 따라 누르기(회전 0 · 오버슈트 없음) → 쉼 (AnimationTrack.seat — assembly-sequence/seat).
//  H6 시간   : 개별 부품은 비행 flightSeconds 이상 (묶음 부품은 그보다 짧게). 시간이 모자라면 비행을 줄이지 않고 간격을 줄여 묶음을 키운다 (한 프레임에 여러 부품이 놓이는 데까지).
//  H7 반복   : 중요하지 않은 부품은 한 묶음(burst)으로 빠르게 연달아, 같은 부품 · 같은 색이 모델 가운데 면에서 거울 위치인 쌍은 같은 순간에.
//  H8 · H10  : 구도는 부품이 하나도 날지 않는 회전 박자(turns)에서만 바뀐다. 조립 구역이 둘 이상이면 구역마다 구도 하나 (책상 앞 높이각 · 방위가 천천히 지나간다), 아니면 이웃 부품 묶음마다.
//  H11 · H12 : 모델은 처음부터 제 높이에 있다 (아직 놓이지 않은 부품만 숨는다) · 강조(spotlight)는 사람이 고를 때만 — 방금 끼운 부품은 색이 바뀌지 않는다.
//  H9 덩어리 : 길이 막히지 않는 큰 서브 조립은 옆자리에서 부품 단위로 만든 뒤 통째로 옮겨 붙인다 (./guided-lump · AnimationTrack.lump). 길이에 다 안 들어가면 제자리 조립으로.
import { ASSEMBLY_GROUPS_CONFIG as GC } from '../../media-assembly-groups-config';
import { GUIDED_CONFIG as G } from '../../media-assembly-guided-config';
import { planGroups } from './groups';
import { compositionCost, guidedBeat, guidedTiming, partScores, type GuidedPace } from './guided-beat';
import { guidedShots, guidedStage } from './guided-camera';
import type { View } from './sequential';
import { planLumps, type PlannedLump } from './guided-lump';
import { guidedOrder, type GuidedOrder } from './guided-order';
import { emptySequence, type AssemblySequence, type SeqUserGroup, type SequenceInput } from './types';
import { assemblyZones } from './zones';

/** lead = 이 계획의 앞에 다른 구도가 있다 (Spread의 펼친 모습 — 첫 구도는 거기서 frames 안에 돌아올 수 있는 방위에서 고른다) */
export type GuidedExtra = { lead?: { view: View; frames: number }; /** 따라가는 구도 수의 위쪽 */ maxShots?: number };

export function guidedPlan(o: SequenceInput, x: GuidedExtra = {}): AssemblySequence {
  // 사용자 덩어리 (settings.groups — ./groups): 있으면 순서 · 구역표가 덩어리에서 나온다 (덩어리 하나 = 구역 하나). 없으면 자동 순서 그대로
  const gp = o.settings?.groups?.length ? planGroups(o.model, o.settings.groups) : null;
  const table = gp ? gp.table : assemblyZones(o.model); const base = gp ? gp.order : guidedOrder(o.model, table); const N = base.seq.length;
  const empty = (): AssemblySequence => ({ ...emptySequence(base.source), turns: [] });
  if (!N || o.frames < 4) return empty();
  const { fI, tail } = guidedTiming(o.fps);
  if (o.frames < fI + tail + 2) return empty();
  const stageOf = (order: GuidedOrder, side: { lumps: readonly PlannedLump[]; keep: readonly View[] } | null) => {
    const score = partScores(order);
    const stage = guidedStage(o, order, { estCost: compositionCost(score, o.fps), tail }, table, side, gp ? (z) => gp.groups[z]?.view ?? null : null);
    return o.frames - stage.tailFrames < fI + 2 ? null : { order, score, stage }; // 회전 박자와 꼬리를 빼면 부품 하나도 날 시간이 없다
  };
  // 속도: 전체 느리게(o.timeScale) × 덩어리 속도. 각도를 고정한 덩어리 앞에는 카메라가 옮겨 갈 틈 (모자라면 아래에서 한 번 더 짠다)
  const slow = o.timeScale !== undefined && Number.isFinite(o.timeScale) && o.timeScale > 1 ? o.timeScale : 1; const turnGap = Math.max(1, Math.round(GC.turn.seconds * o.fps)); const needGap = new Map<number, number>();
  const pace: GuidedPace | null = gp || slow !== 1 ? {
    timeAt: (i) => slow / (gp ? gp.groups[gp.of[i]!]!.speed : 1),
    gapAt: (i) => (gp && gp.groups[gp.of[i]!]!.view ? Math.min(Math.round(GC.turn.maxSeconds * o.fps), Math.max(turnGap, needGap.get(gp.of[i]!) ?? 0)) : 0),
  } : null;
  const draft = (s: ReturnType<typeof stageOf>, lumps: readonly PlannedLump[]) => (s ? { ...s, beat: guidedBeat(o, s.order, s.score, s.stage, lumps, pace) } : null);
  const plain = stageOf(base, null);
  if (!plain) return empty();
  // 덩어리의 옆자리는 그 구역을 보는 방위를 기준으로 정해요 (집 뒤에 가려 만들지 않게)
  const views = plain.stage.views;
  const side = !gp && (o.sideBuild ?? G.lump.enabled) ? planLumps(o, base, (i) => views[plain.stage.compOf[i]!]!.yawDeg) : null;
  let plan = side?.lumps.length ? draft(stageOf(side.order, { lumps: side.lumps, keep: views }), side.lumps) : null; let lumps: readonly PlannedLump[] = side?.lumps ?? [];
  if (!plan || plan.beat.overflow) { plan = draft(plain, [])!; lumps = []; } // 덩어리가 없거나, 옮기는 시간까지는 들어가지 않는 길이
  let { order, stage, beat } = plan;
  const follow = (short?: (g: number, frames: number) => void) => guidedShots(o, stage, order, beat, lumps, gp ? { ...x, groups: { of: gp.of, views: gp.groups.map((g) => g.view), ...(short ? { short } : {}) } } : x);
  let shot = follow(gp ? (g, frames) => { needGap.set(g, Math.max(needGap.get(g) ?? 0, frames)); } : undefined);
  // 고정 각도로 옮겨 갈 틈이 모자란 덩어리가 있으면 그만큼 벌려서 한 번 더 짠다 (박자 → 카메라)
  if (needGap.size) { const again = draft(stageOf(base, null), []); if (again) { ({ order, stage, beat } = again); shot = follow(); } }
  const { shots, turns, groups, ...extra } = shot; // extra = 카메라가 더 내는 필드 — 늘어나도 이 파일은 안 고친다
  const userGroups: SeqUserGroup[] | null = gp ? gp.groups.map((g, gi) => { const z = extra.zones?.[gi]; return { id: g.id, ...(g.name ? { name: g.name } : {}), parts: g.parts, view: g.view ?? 'auto', speed: g.speed, startFrame: z?.startFrame ?? 0, endFrame: z?.endFrame ?? 0 }; }) : null;
  return {
    tracks: beat.tracks, shots, groups, beats: beat.beats, source: order.source, compositions: stage.views.length, featureCount: beat.segs.filter((s) => s.kind === 'ind').length, individualParts: beat.individual, lastArrival: beat.lastArrival, parts: N,
    turns, naturalFrames: beat.naturalFrames, paceFrames: beat.paceFrames, guided: { unsupported: order.unsupported, individual: beat.individual, bursts: beat.bursts, pairs: beat.pairs, compressed: beat.compressed, supportSource: order.graph ? order.graph.source : 'none' },
    ...extra,
    ...(gp && userGroups ? { userGroups, groupWarnings: gp.warnings } : {}),
  };
}

/** Guided가 이 모델에 들일 자연스러운 총 길이(프레임)와 개별 부품 수의 안내 — 길이 Auto가 읽는다 (넉넉한 장면에서 계획한 naturalFrames와 같은 값) */
export function guidedNaturalFrames(input: Omit<SequenceInput, 'frames'> & { frames?: number }): number {
  const seq = guidedPlan({ ...input, frames: input.frames ?? 60 * 30 * 60 });
  return seq.naturalFrames ?? 0;
}
/** 속도 슬라이더의 빠른 쪽 끝을 재는 길이(프레임): 자연 길이에서 면마다 하나씩 놓느라 더 쓰는 시간을 뺀 값 (면이 없으면 자연 길이와 같다) */
export function guidedPaceFrames(input: Omit<SequenceInput, 'frames'> & { frames?: number }): number {
  const seq = guidedPlan({ ...input, frames: input.frames ?? 60 * 30 * 60 });
  return seq.paceFrames ?? seq.naturalFrames ?? 0;
}
