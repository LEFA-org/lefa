// 영상 프리셋 3종 (시안 7-10 ~ 7-13): 전시 상영 · 이야기 · 제작 다큐. 화면과 서버가 함께 읽는 숫자 — 전부 임시값(TBD, 주인이 정한다)
export const FILM_SLUGS = ['exhibition-film', 'story-cinematic', 'build-documentary'] as const;
export type FilmSlug = (typeof FILM_SLUGS)[number];
export const isFilmSlug = (v: unknown): v is FilmSlug => (FILM_SLUGS as readonly unknown[]).includes(v);

export const FILM_CONFIG = {
  /** 전시 상영: 장면 길이(초). back = 첫 장면과 이어지는 마지막 1초 (반복). 합계 30초. TBD */
  exhibition: { hero: 8, detail: 8, details: 2, end: 5, back: 1, aspect: '16:9' },
  /** 이야기: 소개 · 장면 · 의도 · 마무리. 합계 24초. TBD */
  story: { intro: 5, scene: 7, intent: 7, outro: 5, aspect: '9:16' },
  /** 제작 다큐: 기록 하나에 entry초, 기록은 entries건까지 (4건 = 28초). TBD */
  documentary: { entry: 7, entries: 4, aspect: '9:16' },
  /** 장면 사이 겹쳐 넘기기(초). TBD */
  dissolveS: 0.5,
  /** 자막 길이 한도. TBD */
  text: { heading: 60, line: 120, quote: 160, label: 60 },
  /** 제작 다큐의 자막 글자 크기 (짧은 변 1080 기준 px). TBD */
  documentaryCaptionPx: 54,
  /** 워터마크 한 변 (짧은 변 1080 기준 px). TBD */
  markPx: 64,
} as const;
