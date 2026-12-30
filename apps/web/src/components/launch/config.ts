// 랜딩 설정과 정적 자산의 자리. 숫자는 TBD — 주인이 정하면 여기만 고친다
export const LANDING = {
  /** 저장해 둔 가격을 며칠까지 보여 주는가 (TBD). 넘으면 가격만 숨긴다 — 갱신은 자산을 다시 만들어 배포한다 */
  priceMaxAgeDays: 30,
  model: '/landing/sample-car/model.glb',
  parts: '/landing/sample-car/parts.json',
  prices: '/landing/sample-car/prices.json',
  poster: '/landing/sample-car/poster.webp',
  partImage: (designation: string, color: number) => `/landing/sample-car/parts/${designation}-${color}.webp`,
  /** 실물 장면의 사진 (Return of the King · CC BY 2.0) */
  photo: '/showcase/06.jpg',
} as const;

/** prices.json — 만들 때 한 번 저장한 시세 (방문자가 열 때 아무것도 부르지 않는다) */
export type Prices = {
  currency: 'KRW'; source: 'bricklink'; total: number; pricedKinds: number; kinds: number; unknownKinds: number; unknownPieces: number;
  asOf: string; fx: { rate: number; date: string; from: 'ecb' };
};

export const priceExpired = (asOf: string, now: number, days = LANDING.priceMaxAgeDays) => now - Date.parse(asOf) > days * 86_400_000;

/** 화면 그림 (실제 LEFA 화면을 찍어 둔 정적 이미지): 넓은 화면 d · 휴대폰 m. w는 화면에서의 CSS 너비, hero는 작품 화면 표지의 자리(그림에 대한 비율) */
export type ScreenName = 'work' | 'howto' | 'story';
