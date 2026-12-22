// 조립 시퀀스 "Exploded": 부품이 정돈된 분해 상태로 떠 있다가 묶음마다 시간차를 두고 제자리로 모이고, 마지막 묶음이 결합되며 완성이 드러난다.
// 분해 자리는 모델 정보에서 정해진다 (./explode-layout — 층 · 바깥으로, 무작위 없음, 서로 겹치지 않는다). 이 파일은 시간 · 카메라 · 묶음만 계획한다 — 부품의 움직임은 AnimationTrack.start(evaluate)가 그린다.
// 순서: 사람이 정한 순서가 없으면 실제 조립 단계(Step) → 서브모델 → 공간 추정(아래 → 위) — Sequential과 같다 (추정은 검증된 순서가 아니라서 source에 남긴다).
// 결합: 묶음(그룹) 하나 = 트랙 하나. 묶음 안의 부품은 stagger가 0이면 동시에, 클수록 차례로 모인다. 묶음은 앞 묶음이 끝나기 전에 조금 겹쳐 시작한다. 고무 · 오버슈트 없이 결합 직전에 길게 감속한다 (snap).
// 순수 · 결정적. 숫자는 ../../media-assembly-sequence-config (TBD).
import { ASEQ_CONFIG as C } from '../../media-assembly-sequence-config';
import type { ModelInfo } from '../evaluate';
import { createAnimationTrack } from '../ops';
import type { AnimationTrack, AssembleStart, CameraShot, ExplodeMode } from '../schema';
import { explodeLayout } from './explode-layout';
import { curveOf, withTrackSettings } from './settings';
import { emptySequence, type AssemblySequence, type SeqBeat, type SeqGroup, type SequenceInput, type SequenceSettings } from './types';
import { makePartList, structuralOrder, partition, split } from './sequential';

/** 이동 방향 설정 → 배치 방식: outward = 바깥으로 · above = 위로만 · 그 밖(없음) = 층 + 바깥을 섞은 기본 */
export const explodeModeOf = (s: SequenceSettings): ExplodeMode => (s.direction === 'outward' ? 'radial' : s.direction === 'above' ? 'vertical' : 'layered');
/** 설정 → 트랙의 start 필드 (기본값은 필드를 비워 둔다) */
export function explodeStartOf(s: SequenceSettings): AssembleStart {
  const mode = explodeModeOf(s);
  return { kind: 'explode', ...(mode !== 'layered' ? { mode } : {}), ...(s.distance !== undefined && s.distance !== C.explode.distanceDefault ? { distance: s.distance } : {}) };
}

/** Exploded의 시간표 · 카메라를 바꿔 쓰는 변형 (Floating이 같은 배치 · 같은 모으기 계획을 더 느리게 쓴다). 없으면 Exploded 그대로 */
export type ExplodedVariant = { timing?: Partial<Record<keyof typeof C.timing, number>>; camera?: Partial<Record<keyof typeof C.camera, number>>; idTag?: string };
export function explodedPlan(o: SequenceInput, variant: ExplodedVariant = {}): AssemblySequence {
  const { model, fps } = o; const S = o.settings ?? {}; const T = { ...C.timing, ...variant.timing }; const K = { ...C.camera, ...variant.camera };
  const tset = o.targetIds ? new Set(o.targetIds) : null;
  const sub: ModelInfo = tset ? { ...model, instances: model.instances.filter((i) => tset.has(i.id)) } : model;
  // 순서: 분해 배치가 층(아래 면 높이)으로 펼쳐지니 모일 때도 층 순서 — 아래 → 위, 같은 층은 안쪽 → 바깥 (structuralOrder). 실제 단계 순서로 모으면 늦은 단계의 낮은 부품이
  // 아직 떠 있는 자리를 먼저 모이는 높은 부품이 가로질러 뚫고 지나갔다 (2026-12-22 측정: Gingerbread House 1461부품 중 단계 순서 445 · 층 순서 32부품이 길이 막혔다)
  const ordered = { units: structuralOrder(sub, makePartList(sub)).map((p) => [p]), source: 'spatial' as const };
  const total = ordered.units.reduce((n, u) => n + u.length, 0);
  if (!total || o.frames < 6) return emptySequence(ordered.source);
  const start = explodeStartOf(S); const layout = explodeLayout(model, start);
  // ── 시간: [분해 상태 머묾][묶음들이 차례로 모임][완성 머묾]
  const tail = Math.min(Math.round(T.tailSeconds * fps), Math.floor(o.frames / 4));
  const lead = Math.min(Math.round(T.holdSeconds * fps), Math.floor(o.frames / 5));
  const window = Math.max(4, o.frames - lead - tail); const end = lead + window; // 마지막 묶음이 놓이는 프레임 = end − 1
  const timeCap = Math.max(1, Math.floor(window / fps / T.groupMinSeconds));
  const G = Math.max(1, Math.min(ordered.units.length, ordered.source === 'spatial' ? T.spatialGroups : T.groupMax, timeCap));
  const groupParts = partition(ordered.units, G);
  const weights = groupParts.map((g) => g.length ** T.weightPower);
  const lens = split(window, weights, Math.max(3, Math.min(Math.round(T.groupMinSeconds * fps), Math.floor(window / groupParts.length))));
  const curve = curveOf(S) ?? C.flight.curve; const stagger = S.stagger ?? T.partStagger;
  const sp = S.spotlight && S.spotlight !== 'off' ? C.spotlight : null;
  const lead2 = sp ? Math.round(sp.leadSeconds * fps) : 0; const hold2 = sp ? Math.max(0, Math.min(Math.round(sp.holdSeconds * fps), Math.floor(tail / 2))) : 0;
  const tracks: AnimationTrack[] = []; const beats: SeqBeat[] = []; const groups: SeqGroup[] = [];
  let at = lead;
  groupParts.forEach((list, gi) => {
    const len = lens[gi]!; const gs = at; at += len;
    const dur = Math.max(1, Math.min(Math.round(len * (1 + T.groupOverlap)), end - gs));
    const ids = list.map((p) => p.inst.id);
    tracks.push(withTrackSettings(createAnimationTrack({
      id: `${o.idPrefix}-${variant.idTag ?? 'x'}${gi + 1}`, kind: 'assemble', name: 'Build up', unit: 'part', direction: 'above', distanceStuds: 400, order: 'bottom-up',
      easing: 'ease-out', curve, spinDeg: 0, seed: o.seed, targetIds: ids, startFrame: gs, durationFrames: dur, maxMovingParts: C.flight.maxMovingParts, stagger, start,
      ...(sp && S.spotlight && S.spotlight !== 'off' ? { spotlight: { dim: sp.dim, strength: sp.strength[S.spotlight], lead: lead2, hold: hold2 } } : {}),
    }), S));
    beats.push({ kind: 'burst', ids, group: gi, startFrame: gs, durationFrames: dur });
    groups.push({ index: gi, parts: list.length, startFrame: gs, endFrame: gs + len, composition: 0 });
  });
  const lastArrival = Math.max(...tracks.map((t) => t.startFrame + t.durationFrames - 1));
  // ── 카메라: 분해 상태 전체를 담는 구도 하나(천천히 돈다) → 마지막 묶음이 놓일 즈음 완성 모델 와이드로 (Reveal 장면의 처음과 같게)
  const diag = Math.hypot(model.bounds.max[0] - model.bounds.min[0], model.bounds.max[1] - model.bounds.min[1], model.bounds.max[2] - model.bounds.min[2]);
  const pad = K.pad * diag; const L = layout.bounds;
  const box = { min: L.min.map((v) => v - pad) as [number, number, number], max: L.max.map((v) => v + pad) as [number, number, number] };
  const travel = Math.max(2, Math.round(K.travelSeconds * fps));
  const wideFrame = Math.min(o.frames - 1, Math.max(2, lastArrival - Math.round(travel * 0.6)));
  const shots: CameraShot[] = [
    { frame: 0, box, yawDeg: o.endView.yawDeg + K.yawOffsetDeg, elevationDeg: K.elevationDeg, fill: Math.min(0.95, K.explodedFill * (o.closeCamera ? 1.1 : 1)), driftDeg: K.driftDeg, travelFrames: Math.max(1, Math.min(travel, wideFrame - 1)) },
    { frame: wideFrame, box: { min: [...model.bounds.min] as [number, number, number], max: [...model.bounds.max] as [number, number, number] }, yawDeg: o.endView.yawDeg, elevationDeg: o.endView.elevationDeg, fill: o.endView.fill, driftDeg: 0, travelFrames: 1 },
  ];
  return { tracks, shots, groups, beats, source: ordered.source, compositions: 2, featureCount: 0, individualParts: 0, lastArrival, parts: total, explodedBounds: { min: [...L.min] as [number, number, number], max: [...L.max] as [number, number, number] } };
}
