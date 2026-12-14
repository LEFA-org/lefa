// Media Lab 실물 창작자 P3 (Technique Tutorial · Photo carousel, D18) 의 고정값. 웹도 이 파일을 읽는다 (DB · node 모듈 금지).
// TBD = 사람이 정하지 않은 임시값 — 컴포넌트에 숫자를 박지 않는다
export const P3_CONFIG = {
  /** 단계 최대 수 · 시간 단계(초)와 기본 · 제목 · 결과 장면 길이(초). 영상 길이 범위(카드 줄)는 이 값들에서 나온다 (15~45초). TBD */
  steps: { max: 8, min: 1 },
  time: { options: [3, 4, 5] as readonly number[], defaultS: 4 },
  titleS: 2, resultS: 3,
  /** 템플릿 카드 줄에 적는 영상 길이 범위 (초). TBD */
  cardRangeS: { min: 15, max: 45 },
  /** 입력칸의 위쪽 끝(코드포인트 — 설명 60자를 넘어도 막지 않고 알린다) · 부품 줄 · 크레딧 줄. 글자가 나타나는 시간(초). TBD */
  input: { captionMax: 200, partsMax: 240, creditMax: 120 }, fadeS: 0.25,
  /** 설명 글자 수 · 보이는 줄 수. TBD */
  caption: { maxChars: 60, lines: 2 },
  /** 단계당 부품 칩 수 · 칩 하나의 글자 수(넘으면 …) · 그림에서 칩이 놓이는 줄 수. TBD */
  parts: { maxChips: 4, maxChars: 24, maxRows: 2 },
  /** 캐러셀: 최대 슬라이드 수 · 비율(기본 4:5) · 슬라이드 프레임 시점(장면 길이의 몇 %) · 한 번 내보내기가 쓰는 이미지 수. TBD */
  carousel: { maxSlides: 10, aspects: ['4:5', '1:1'] as const, defaultAspect: '4:5' as const, frameAt: 0.6, images: 1,
    /** "About {n} MB in all" 어림: 화소당 바이트. 실측(슬라이드 10장 · 시드 사진 · 설명 + 칩): PNG 1.11~1.15 · JPG 0.16~0.17 — 그보다 조금 크게 (zip 실제 크기의 1.0~1.3배). 폰 원본 사진은 더 선명해 더 클 수 있다. TBD */
    bytesPerPixel: { png: 1.2, jpg: 0.19 } },
  /** 슬라이드 안 글자 크기 (짧은 변 1080 기준 px). TBD */
  text: { number: 40, caption: 60, parts: 36, title: 84, creator: 44, link: 40, credit: 34 },
  /** 슬라이드 안 자리: 좌우 · 위(9:16은 안전영역 아래) 여백 비율, 글자 사이 간격과 칩 사이 간격(1080 기준 px), 사진 칸이 시작할 수 있는 가장 낮은 곳. TBD */
  layout: { sideFrac: 0.06, topFrac: 0.06, gapPx: 24, chipGapPx: 10, photoMaxTopFrac: 0.62 },
} as const;

/** 영상 길이 범위 (초): 제목 + 단계 1개 × 최소 시간 ... 단계 최대 × 최대 시간 + 결과 */
export const p3VideoRange = (): { minS: number; maxS: number } => {
  const t = P3_CONFIG.time.options;
  return { minS: P3_CONFIG.titleS + P3_CONFIG.steps.min * Math.min(...t) + P3_CONFIG.resultS, maxS: P3_CONFIG.titleS + P3_CONFIG.steps.max * Math.max(...t) + P3_CONFIG.resultS };
};
