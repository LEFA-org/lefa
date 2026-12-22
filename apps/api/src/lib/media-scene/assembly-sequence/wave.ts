// 조립 시퀀스 "Wave": 공간의 한 점(settings.origin — 기본 모델 바닥 가운데)에서 파동이 퍼지듯, 그 점에서 가까운 부품부터 거리 순으로 시간차를 두고 조립된다.
// 고리(같은 거리 구간)마다 트랙 하나: 거리 범위를 같은 폭으로 나눠 부품을 넣고 (같은 거리는 모델 순서가 정한다 — 결정적), 고리는 같은 시간씩 차례로 시작한다 (파동의 속도가 일정).
// 파동 속도는 settings.speed (buildSequence가 시간을 줄인다) · 고리 안 부품 시간차는 settings.stagger. 부품은 위에서 짧게 내려앉는다 (기본). 순서는 공간 추정 (source = spatial). 순수 · 결정적.
import { ASEQ_CONFIG as C } from '../../media-assembly-sequence-config';
import type { ModelInfo } from '../evaluate';
import type { Bounds, Vec3 } from '../schema';
import { bandPlan, centerOf, modelCenter, slabsOf } from './band-plan';
import { makePartList } from './sequential';
import type { AssemblySequence, SequenceInput, SequenceSettings } from './types';

/** 파동이 시작하는 점 */
export function waveOrigin(b: Bounds, origin: NonNullable<SequenceSettings['origin']> = 'base-center'): Vec3 {
  const c = modelCenter(b);
  switch (origin) {
    case 'top-center': return [c[0], b.max[1], c[2]];
    case 'center': return c;
    case 'front-corner': return [b.min[0], b.min[1], b.max[2]];
    case 'back-corner': return [b.max[0], b.min[1], b.min[2]];
    default: return [c[0], b.min[1], c[2]];
  }
}
export const ringCount = (parts: number): number => Math.max(C.wave.min, Math.min(C.wave.max, Math.round(parts ** C.wave.countPower * C.wave.countScale)));

export function wavePlan(o: SequenceInput): AssemblySequence {
  const S = o.settings ?? {}; const tset = o.targetIds ? new Set(o.targetIds) : null;
  const model: ModelInfo = tset ? { ...o.model, instances: o.model.instances.filter((i) => tset.has(i.id)) } : o.model;
  const from = waveOrigin(o.model.bounds, S.origin); const mid = modelCenter(o.model.bounds);
  const parts = makePartList(model);
  const dist = new Map(parts.map((p) => { const c = centerOf(model, p) ?? mid; return [p, Math.hypot(c[0] - from[0], c[1] - from[1], c[2] - from[2])] as const; }));
  const bands = slabsOf(parts, (p) => dist.get(p)!, ringCount(parts.length));
  const name = S.direction && S.direction !== 'outward' ? S.direction : 'above';
  return bandPlan({ ...o, model }, {
    source: 'spatial', bands, dir: { name, vec: null }, fitOf: () => S.distance ?? C.wave.flightFit, stagger: C.wave.partStagger, overlap: C.wave.overlap,
    minSeconds: C.wave.ringMinSeconds, maxBands: C.band.groupMax, weightPower: 0, idTag: 'w', name: 'Build up',
  });
}
