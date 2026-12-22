// 조립 시퀀스 "Layer": 모델을 높이(기본) 또는 정한 축(settings.axis) 기준으로 층으로 나누고, 각 층이 차례로 조립된다 (건축물 · 대형 모델에 맞다).
// 층 수 · 두께는 자동 (부품 수 ^ countPower × countScale — 높이를 같은 두께로 나눠 빈 층은 뺀다), settings.layers로 고친다. 층 사이에는 짧은 쉼, 층 안은 빠른 묶음 비행 (부품 시간차는 작게).
// 부품은 축의 + 쪽(아직 아무것도 놓이지 않은 쪽)에서 짧게 날아온다 — 낮은 층부터 쌓으니 막힘이 없다. 카메라 구도는 층 단위 (이웃한 층은 한 구도로 묶인다).
// 순서는 공간 추정 (검증된 순서가 아니라서 source = spatial). 순수 · 결정적. 숫자는 ../../media-assembly-sequence-config (TBD).
import { ASEQ_CONFIG as C } from '../../media-assembly-sequence-config';
import type { ModelInfo } from '../evaluate';
import type { AnimationDirection } from '../schema';
import { bandPlan, centerOf, diagOf, modelCenter, slabsOf } from './band-plan';
import { makePartList } from './sequential';
import type { AssemblySequence, SequenceInput } from './types';

const AXIS = { x: 0, y: 1, z: 2 } as const;
/** 축의 + 쪽 = 아직 아무것도 놓이지 않은 쪽 (낮은 값부터 쌓는다) */
const OPEN_SIDE: Record<'x' | 'y' | 'z', AnimationDirection> = { x: 'right', y: 'above', z: 'front' };
/** 층 수 (settings.layers가 없으면 부품 수로 자동) */
export const layerCount = (parts: number, S: NonNullable<SequenceInput['settings']>): number => S.layers ?? Math.max(C.layer.min, Math.min(C.layer.max, Math.round(parts ** C.layer.countPower * C.layer.countScale)));

export function layerPlan(o: SequenceInput): AssemblySequence {
  const S = o.settings ?? {}; const tset = o.targetIds ? new Set(o.targetIds) : null;
  const model: ModelInfo = tset ? { ...o.model, instances: o.model.instances.filter((i) => tset.has(i.id)) } : o.model;
  const axis = S.axis ?? 'y'; const k = AXIS[axis]; const mid = modelCenter(o.model.bounds); const diag = diagOf(o.model.bounds);
  const parts = makePartList(model);
  const key = new Map(parts.map((p) => [p, (centerOf(model, p) ?? mid)[k]!] as const));
  const bands = slabsOf(parts, (p) => key.get(p)!, layerCount(parts.length, S));
  const name = S.direction && S.direction !== 'outward' ? S.direction : OPEN_SIDE[axis];
  void diag;
  return bandPlan({ ...o, model }, {
    source: 'spatial', bands, dir: { name, vec: null }, fitOf: () => S.distance ?? C.layer.flightFit, stagger: C.layer.partStagger,
    gap: Math.max(1, Math.round(C.layer.pauseSeconds * o.fps)), minSeconds: C.layer.layerMinSeconds, maxBands: C.band.groupMax, idTag: 'l', name: 'Build up',
  });
}
