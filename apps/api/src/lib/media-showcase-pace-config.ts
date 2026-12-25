// 시네마틱 쇼케이스(cinematic-reveal)의 빠르기 — 숫자는 모두 TBD(눈으로 맞출 임시값). 로직에 박지 않고 여기에만 둔다.
// 2026-12-25: 주인이 "속도가 너무 느리고 엔딩이 멈춰 있다"고 해서 옛 값(20초 = 3 · 10 · 7초, 초당 6°)의 약 1.4배로 당겼다. 옛 쇼케이스(cinematic-reveal-v1)와 다른 템플릿은 그대로다.
// 의존성이 없는 파일 (media-scene 값 import 금지 — 타입만)
export const SHOWCASE_PACE_CONFIG = {
  /** 빠르기 배수 (옛 = 1). 도는 각 · 따라가는 카메라의 옮기는 시간 · 길이에 같이 걸린다 */
  speed: 1.4,
  /** 새 프로젝트의 기본 길이 (초) = 장면 합. 옛 20초(3 · 10 · 7)를 speed로 나눈 값 (사람이 길이를 고른 프로젝트는 그 길이 그대로) */
  seconds: { opening: 2, build: 7, reveal: 5 },
  /**
   * 엔딩(Reveal)의 카메라 이징: ease-in-out은 시작과 끝에서 느려져 컷 직후 · 마지막 프레임 앞이 멈춘 듯 보였다 (잰 값: 속도가 가장 빠른 때의 20% 아래인 때 7초 중 3.5초, 끝쪽만 1.9초).
   * 'linear' = 끝 프레임까지 같은 빠르기로 계속 돈다
   */
  revealEasing: 'linear' as 'linear' | 'ease-out' | 'ease-in-out',
  /** Build 장면의 따라가는 카메라: 구도 사이를 옮기는 시간(초) — 옛 값(1.0 · 0.65)을 speed로 나눈 값 · 한 구도에서 천천히 도는 빠르기(도/초) — 옛 6에 speed를 곱한 값 */
  follow: { travelSeconds: 0.7, travelSecondsIntra: 0.45, driftDegPerSecond: 8.4 },
};
export const SHOWCASE_TOTAL_SECONDS = SHOWCASE_PACE_CONFIG.seconds.opening + SHOWCASE_PACE_CONFIG.seconds.build + SHOWCASE_PACE_CONFIG.seconds.reveal;
