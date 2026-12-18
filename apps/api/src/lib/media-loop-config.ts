// Infinite Loop 템플릿(템플릿 개편 S4)의 고정값. 모두 TBD(사람이 정하지 않은 임시값) — 컴포넌트나 로직에 박지 않고 여기에만 둔다.
// 장면 엔진(media-scene/loop.ts)과 화면이 같이 읽으니 의존성이 없는 파일로 둔다

export const LOOP_VARIANTS = ['orbit', 'expand-collapse', 'build-break'] as const;
export type LoopVariant = (typeof LOOP_VARIANTS)[number];
/**
 * 이번 첫 공개에서 목록(갤러리 · Variant 칩)에 숨기는 Variant (결정: Build and break는 장면 경계에서 빈 화면이 보이고 모델이 작다 — 진짜 파괴 연출은 assemble reverse(스키마 추가) 뒤).
 * 엔진 · 테스트 · 저장된 값은 그대로 두고 목록만 거른다. 다시 켜려면 이 한 줄을 비운다
 */
export const LOOP_HIDDEN_VARIANTS: readonly LoopVariant[] = ['build-break'];
export const LOOP_SHOWN_VARIANTS: readonly LoopVariant[] = LOOP_VARIANTS.filter((v) => !LOOP_HIDDEN_VARIANTS.includes(v));

export const LOOP_CONFIG = {
  /** 기본 길이 (초). 계약서 S4 — 6초 */
  seconds: 6,
  /** 기본 Variant (Orbit — 지금 엔진으로 되고 이음새가 가장 단단하다) */
  defaultVariant: 'orbit' as LoopVariant,
  /** 이음새 검사: 마지막 프레임 → 첫 프레임의 변화량이 평소 한 프레임 변화의 이 배수 이하여야 한다 (TBD — 계약서 1.5.) */
  seamMaxRatio: 1.5,
  /** 이음새 변화량이 이 값(모델 상자 대각선에 대한 비율) 이하면 "움직임이 없는 이음새"로 보고 통과한다 (평소 변화가 0에 가까워 비율이 의미 없을 때) — TBD */
  seamStillEpsilon: 0.0005,
  /** Orbit: 카메라 고도 (도, 내내 같다) — 턴테이블의 고도와 같은 값을 쓴다 (DIRECTION_CONFIG.turntable) */
  orbitSign: 1 as 1 | -1,
  /** Expand & Collapse: 부품이 벌어지는 거리 (모델 상자 대각선의 비율 — 기존 explode의 distanceFit) · 고도 · 분해 한 번이 장면을 채우는 비율 */
  expand: { distanceFit: 0.2, elevationDeg: 18, spinDeg: 0 },
  /** Build & Break: 앞 장면(Break — 부서진다)이 전체 길이의 이 비율, 뒤 장면(Build — 다시 쌓는다)이 나머지. 부서지는 거리 · 돌림 */
  buildBreak: { breakShare: 0.5, distanceFit: 0.5, spinDeg: 90, elevationDeg: 18 },
  /** 음악: 루프 길이로 자르고 모자라면 되풀이한다. 페이드 아웃을 두지 않는다 (끝에서 소리가 줄면 이음새가 들린다) */
  audio: { fadeOutFrames: 0 },
} as const;
