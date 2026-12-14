// Media Lab 실물 창작자 P1 (Build Timelapse · Before & After, D16) 의 고정값. 웹도 이 파일을 읽는다 (DB · node 모듈 금지).
// TBD = 사람이 정하지 않은 임시값 — 컴포넌트에 숫자를 박지 않는다
export const PHYSICAL_CONFIG = {
  /** 사진 한 장이 화면에 머무는 시간 (초). Speed 세 가지 (Slow · Medium · Fast). TBD */
  speeds: { slow: 0.5, medium: 0.25, fast: 0.12 },
  defaultSpeed: 'medium',
  /** Build Timelapse의 앞뒤 장면 길이 (초): Open = 첫 사진, Final = 마지막 사진 + 작품 이름 (멈춤을 켜면 holdLastS, 끄면 finalS). TBD */
  openS: 2, finalS: 1, holdLastS: 3,
  /** 장면 하나에 들어가는 사진 수의 한도 · 템플릿마다 필요한 사진 수. 장면 수 한도(SCENE_LIMITS.maxScenes)와 별개다. TBD */
  maxPhotos: 60,
  minPhotos: { timelapse: 3, beforeAfter: 2 },
  /** 사진과 사진 사이 짧은 디졸브 (초). TBD */
  dissolveS: 0.08,
  /** 사진 모양이 중앙값과 이만큼(비율) 넘게 다르면 "모양이 다르다"고 알린다 (막지는 않는다). TBD */
  shapeDiff: 0.15,
  /** Before & After: Before · After · Title 장면 길이와 Before → After 디졸브 (초). TBD */
  beforeAfter: { beforeS: 4, afterS: 4, titleS: 2, dissolveS: 1 },
  /** Build Log 글의 날짜를 자를 시간대 (Day n의 "날" — 한국 기준, 오전 9시 전에 쓴 글이 전날로 잡히지 않게). 저장은 YYYY-MM-DD 문자열이라 미리보기 · 내보내기는 시간대를 모른다. TBD */
  dateTimeZone: 'Asia/Seoul',
  /** 영상 위 글자 알약 (Day n · Before · After): 글자 크기는 짧은 변 1080 기준 px, 위치는 화면 비율. 배경은 반투명 검정. TBD */
  pill: { size: 56, topFrac: 0.16, leftFrac: 0.06, bg: '#000000', bgOpacity: 0.55 },
} as const;

export type PhysicalSpeed = keyof typeof PHYSICAL_CONFIG.speeds;
export const PHYSICAL_SPEEDS = Object.keys(PHYSICAL_CONFIG.speeds) as PhysicalSpeed[];
