// 조립 시퀀스 "Directional": 부품들이 정한 방향에서 (모델 바깥에서) 날아와 결합한다. 방향 = 위 · 아래 · 왼쪽 · 오른쪽 · 앞 · 뒤 (settings.direction) 또는 맞춤(settings.angle / elevation — 트랙 directionVec).
// 부품은 그 방향 쪽 모델 바깥에서 시작한다: 띠마다 이동 거리 = (모델의 그 방향 가장 바깥 − 띠의 가장 안쪽 부품) + 여유(settings.distance × 모델 대각선) — 모델 크기에 비례한다.
// 순서: 사람이 정한 순서가 없으면 실제 조립 단계(Step) → 서브모델 → 공간 추정(아래 → 위) — Sequential과 같다 (추정은 검증된 순서가 아니라서 source에 남긴다).
// settings.sweep이 켜지면 순서를 방향 축의 좌표 순으로: 방향이 오는 쪽의 부품부터 쓸고 가듯 시간차를 둔다 (이 순서도 추정 — source = spatial).
// 기하는 ./band-plan (시간표 · 카메라), 이 파일은 띠(부품 묶음)와 거리만 정한다. 순수 · 결정적. 숫자는 ../../media-assembly-sequence-config (TBD).
import { ASEQ_CONFIG as C, ASEQ_RANGES as R } from '../../media-assembly-sequence-config';
import type { ModelInfo } from '../evaluate';
import type { Vec3 } from '../schema';
import { DIR_VEC, angleVec, bandPlan, centerOf, diagOf, maxProjection, modelCenter, nearestDirection, slabsOf, type Dir } from './band-plan';
import { makePartList, orderParts, partition, type Part } from './sequential';
import type { AssemblySequence, SequenceInput } from './types';

/** 설정 → 오는 쪽 (맞춤 각도 · 높이각 중 하나라도 있으면 그것 (빠진 쪽은 기본), 없으면 방향 이름, 둘 다 없으면 위) */
export function directionalDir(S: NonNullable<SequenceInput['settings']>): { dir: Dir; vec: Vec3 } {
  if (S.angle !== undefined || S.elevation !== undefined) { const vec = angleVec(S.angle ?? R.angle.default, S.elevation ?? R.elevation.default); return { dir: { name: nearestDirection(vec), vec }, vec }; }
  const name = S.direction && S.direction !== 'outward' ? S.direction : 'above';
  return { dir: { name, vec: null }, vec: DIR_VEC[name as keyof typeof DIR_VEC] };
}

export function directionalPlan(o: SequenceInput): AssemblySequence {
  const S = o.settings ?? {}; const tset = o.targetIds ? new Set(o.targetIds) : null;
  const model: ModelInfo = tset ? { ...o.model, instances: o.model.instances.filter((i) => tset.has(i.id)) } : o.model;
  const { dir, vec } = directionalDir(S); const b = o.model.bounds; const mid = modelCenter(b); const diag = diagOf(b);
  const proj = (c: Vec3 | null) => { const p = c ?? mid; return p[0] * vec[0] + p[1] * vec[1] + p[2] * vec[2]; };
  let bands; let source;
  if (S.sweep) {
    // 방향이 오는 쪽(투영이 큰 쪽)부터: 값이 작은 순 = −투영
    const parts = makePartList(model); const key = new Map(parts.map((p) => [p, -proj(centerOf(model, p))] as const));
    bands = slabsOf(parts, (p) => key.get(p)!, C.band.spatialMax); source = 'spatial' as const;
  } else {
    const ordered = orderParts(model); source = ordered.source;
    bands = partition(ordered.units, Math.min(ordered.units.length, ordered.source === 'spatial' ? C.band.spatialMax : C.band.unitMax));
  }
  const outer = maxProjection(b, vec); const margin = (S.distance ?? C.band.marginFrac) * diag;
  const fitOf = (band: Part[]) => {
    let far = 0; for (const p of band) far = Math.max(far, outer - proj(centerOf(model, p))); // p.idx는 걸러진 model 기준
    return (far + margin) / diag;
  };
  return bandPlan({ ...o, model }, { source, bands, dir, fitOf, idTag: 'd' });
}
