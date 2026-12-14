// Media Lab 실물 창작자 P2 (Detail Reveal · Final Brick, D17) 의 고정값. 웹도 이 파일을 읽는다 (DB · node 모듈 금지).
// TBD = 사람이 정하지 않은 임시값 — 컴포넌트에 숫자를 박지 않는다
export const P2_CONFIG = {
  /** Detail Reveal (가까이 볼 곳) */
  focus: {
    /** 점 최대 수 · 확대 크기(영상 칸을 채우는 크기 = 1배): Close · Closer. TBD */
    maxPoints: 3, zoomClose: 2, zoomCloser: 3,
    /** 점 사이 카메라 이동 시간 (초). 곡선은 MediaMotion.easing. TBD */
    moveS: 1, easing: 'ease-in-out' as const,
    /** 점마다 머무는 시간 (초): 범위 · 단계 · 기본. TBD */
    hold: { minS: 1, maxS: 5, stepS: 0.5, defaultS: 2 },
    /** 처음 · 끝의 사진 전체 장면 길이 (초). TBD */
    wholeS: 2,
    /** 사진 전체 → 첫 점 · 마지막 점 → 전체에서 장면 사이 디졸브 (초). TBD */
    dissolveS: 0.3,
    /** 키보드로 핀 옮기는 칸 (사진 폭 · 높이의 비율): 화살표 · Shift+화살표. TBD */
    keyStep: 0.01, keyStepBig: 0.05,
  },
  /** Final Brick (마지막 벽돌 → 영상 → 완성) */
  finalBrick: {
    /** 마지막 사진 직전 몇 장을 · 장당 몇 초. TBD */
    lastPhotos: 4, perPhotoS: 0.5,
    /** Final 장면에 머무는 시간 (초): 범위 · 단계 · 기본. TBD */
    hold: { minS: 1, maxS: 8, stepS: 0.5, defaultS: 3 },
    /** 총 길이 하한 · 상한 (초). 영상이 없으면 하한 안팎(2 + 3 = 5초). TBD */
    totalMinS: 5, totalMaxS: 15,
  },
  /** 영상 배속 */
  speed: {
    /** Quick 5단계 · Fine-tune 정확한 값의 범위. TBD */
    quick: [0.5, 1, 2, 4, 8] as readonly number[], fine: { min: 0.25, max: 32 },
    /** "마지막 벽돌 느리게": 마지막 이만큼(초)은 1배속 · 앞부분과 사이의 짧은 디졸브(초) · 이 배속 이상일 때만 · 클립이 이보다 짧으면 숨김(초). TBD */
    ramp: { lastS: 1.5, dissolveS: 0.08, minRate: 2, minClipS: 3 },
    /** 이 배속보다 느리면 "Slow motion can look choppy." (프레임 보간이 없다). TBD */
    choppyBelow: 1,
    /** 미리보기가 브라우저의 playbackRate로 재생하는 범위 (밖이면 프레임마다 옮긴다). 브라우저는 보통 0.0625~16, 소리 없이 매끄러운 범위는 이보다 좁다. TBD */
    nativePlayback: { min: 0.25, max: 4 },
  },
} as const;

export type FocusZoomLevel = 'close' | 'closer';
export const FOCUS_ZOOM: Record<FocusZoomLevel, number> = { close: P2_CONFIG.focus.zoomClose, closer: P2_CONFIG.focus.zoomCloser };
