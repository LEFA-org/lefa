// 작품의 정면과 영웅(3/4) 각도 (계획 3.1-3): 스냅샷의 선택 필드 direction. 순수 — 편집기 · 미리보기 · 내보내기가 같이 쓴다.
// 각도는 세로축 둘레의 방위각 (도, camera.ts orbit 방위각과 같은 방향). 정면을 고르지 않았으면 0 — 예전 시작 각도(35°) 그대로
import { DIRECTION_CONFIG } from '../media-direction-config';
import type { OpResult } from './ops';
import type { ProjectSnapshot } from './schema';

/** 각도를 -180 < x ≤ 180으로 (0.1° 단위) */
export function normalizeYaw(deg: number): number {
  let x = Math.round((((deg % 360) + 360) % 360) * 10) / 10;
  if (x > 180) x -= 360;
  return x === 0 ? 0 : x; // -0이 저장되지 않게
}

/** 고른 정면 (도). 고르지 않았으면 null */
export const frontYawOf = (s: Pick<ProjectSnapshot, 'direction'>): number | null => s.direction?.frontYawDeg ?? null;

/** 영웅 각도 = 정면 + heroOffsetDeg. 정면이 없으면 정면 = 0 */
export function heroAzimuth(s: Pick<ProjectSnapshot, 'direction'>): number {
  return (frontYawOf(s) ?? 0) + DIRECTION_CONFIG.heroOffsetDeg;
}

/**
 * 정면 고르기 (null = 고르지 않음으로 되돌리기). 편집기는 결과를 history commit 한 번으로 넣는다 (되돌리기 한 단계).
 * 프리셋 카메라(키프레임이 빈 장면)는 다음 평가부터 새 영웅 각도에서 시작한다. 같은 값이면 같은 스냅샷을 돌려준다
 */
export function setFrontYaw(s: ProjectSnapshot, deg: number | null): OpResult {
  if (deg !== null && (typeof deg !== 'number' || !Number.isFinite(deg))) return { ok: false, reason: 'out-of-range' };
  const v = deg === null ? null : normalizeYaw(deg);
  if (frontYawOf(s) === v) return { ok: true, snapshot: s };
  return { ok: true, snapshot: { ...s, direction: { ...s.direction, frontYawDeg: v } } };
}
