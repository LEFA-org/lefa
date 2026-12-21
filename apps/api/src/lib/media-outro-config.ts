// 브랜드 엔딩 크레딧(outro)의 숫자와 문구 (Media Lab v2 · 영상 내보내기 끝에 덧붙이는 3초 카드).
// 확정(주인 명세): 길이 3초(2026-12-18 1.5초에서 늘림) · 전환 0.5초 · 본편 한도 = 영상 한도 − 3초 (한도는 media-length-config 한 곳 — 지금 180초라 177초) · 캡션의 해시태그 셋 · 이모지 둘. 나머지 TBD 표시는 디자인 값이라 Figma 확정 때까지, 계정(@lefa.pics)은 실제 계정 확인 전의 예시값이다.
// 컴포넌트에는 박지 않는다: 순수 함수 media-scene/outro.ts(withOutro) · 내보내기 패널 · 완료 화면 캡션이 이 파일을 읽는다. 순수 — 웹 · 서버가 함께 읽는다 (서버 전용 import 금지)

export const OUTRO_CONFIG = {
  placeholder: true, // 아직 TBD가 남은 값이 있다 (카드 글자 크기 · 시간 · 계정)
  /** 엔딩 카드의 길이 (초). 본편 뒤에 덧붙인다 — 영상 한도(EXPORT_LIMITS.maxSeconds)에서 이만큼 뺀 길이(지금 177초)까지만 붙일 수 있다. 확정 */
  seconds: 3,
  /** 본편 마지막 장면에서 카드로 넘어가는 fade 전환의 길이 (초 — 앞 절반은 본편이 어두워지고 뒤 절반은 카드가 나타난다). 확정 */
  fadeSeconds: 0.5,
  /** 켜짐이 기본이다 (누구나 끌 수 있다). 마지막 선택은 기억하지 않는다. TBD */
  defaultOn: true,
  /** 카드 안 글자가 떠오르는 때 (카드 시작에서 몇 초 뒤). TBD */
  at: { title: 0.4, by: 0.9, link: 1.2, mark: 1.4 },
  /** 글자가 나타나는 데 걸리는 시간 · 카드 끝에서 전체가 사라지는 데 걸리는 시간 (초). TBD */
  fadeInSeconds: 0.35, fadeOutSeconds: 0.3,
  /** 글자 크기 (짧은 변 1080 기준 px — TextStyle.size와 같은 단위). TBD */
  size: { title: 104, by: 44, wordmark: 34, mark: 48, creatorLogo: 112, link: 32 },
  /** 작품 링크 줄("View on Lefa" + 주소 — work-link 바인딩, 공개한 작품이 없으면 줄이 없다): 글자 굵기 · 최대 줄 수 (주소가 좁은 비율에서 둘째 줄까지 간다) · Made with LEFA 줄과의 간격 (1080 기준 px). TBD */
  link: { weight: 500, maxLines: 3, gap: 24 },
  /** 작품명은 이 줄 수까지 (넘으면 …) */
  titleMaxLines: 2,
  /** 카드 안 간격 (1080 기준 px) · 로고와 글자 사이 */
  gap: 28, markGap: 16,
  /** 작품명 상자의 폭 (화면 폭의 비율 — 세로형 · 가로형) */
  titleWidth: { portrait: 0.8, landscape: 0.62 },
  /** 안전영역 안의 세로 자리 (안전영역 높이의 비율): 작품명 묶음의 가운데 · Made with LEFA 줄의 가운데 */
  stackCenter: 0.51, markCenter: 0.94,
  /** 글자 투명도: Designed by · 작품 링크 줄 · Made with LEFA 줄 */
  byAlpha: 0.72, markAlpha: 0.9,
  /** 어두운 카드(기본)와 밝은 카드: 배경(장면 배경 이름) · 글자와 로고 색. 흑백만 쓴다 */
  dark: { background: 'studio_dark', ink: '#ffffff' },
  light: { background: 'studio_light', ink: '#151515' },
  /** 본편 마지막 장면의 배경이 이 중 하나면 어두운 카드, 아니면 밝은 카드 (모델 장면만 본다 — 사진 · 영상 장면은 어두운 카드). TBD */
  darkBackgrounds: ['studio_dark', 'brick_red'],
  /** 카드 글 (영어 그대로 — ko · ja에서도 같다. 서명이라 번역하지 않는다) */
  text: { designedBy: 'Designed by', wordmark: 'Made with LEFA' },
  /** 완료 화면의 복사용 캡션. hashtags · 이모지는 확정. account는 실제 인스타그램 계정을 확인하지 못해 예시값이다 (저장소에 핸들이 없다) — TBD */
  caption: { account: '@lefa.pics', hashtags: ['#LEGOMOC', '#LEFA', '#BrickDesign'], videoEmoji: '🎥', exploreEmoji: '🧱' },
} as const;

/** 카드 장면 · 트랙의 고정 id — 이미 있으면 다시 붙이지 않는다 (같은 스냅샷에 두 번 붙지 않는다 · Try again은 얼린 스냅샷 그대로) */
export const OUTRO_IDS = { scene: 'scene-outro', title: 'track-outro-title', by: 'track-outro-by', wordmark: 'track-outro-wordmark', link: 'track-outro-link', mark: 'track-outro-mark', logo: 'track-outro-logo' } as const;

/**
 * Lefa 로고 그림 (web/src/components/Logo.tsx와 엔딩 카드 캔버스가 같이 읽는다 — 새 에셋 없음): 20 × 20 안의 세운 막대(path) + 점(circle).
 * 엔딩 카드에서는 한 색으로 칠한다
 */
export const LEFA_MARK = {
  size: 20,
  bar: 'M3.1 1.6c0-.9.9-1.5 1.7-1.1l3.6 1.8c.4.2.7.6.7 1.1V18.9c0 .6-.5 1.1-1.1 1.1H4.2c-.6 0-1.1-.5-1.1-1.1V1.6Z',
  dot: { cx: 14.8, cy: 16, r: 4 },
  /** 제 색 (로고 컴포넌트) */
  barColor: '#cc3e33', dotColor: '#e05a52',
} as const;
