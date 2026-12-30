// 실제 LEFA 화면(작품 · 촬영 방법 · 스토리)을 찍어 둔 정적 이미지의 크기. 넓은 화면 d · 휴대폰 m.
// w · h는 화면에서의 CSS 크기, hero는 작품 화면 표지의 자리(그림에 대한 비율) — 흩어진 사진이 그 자리로 모인다
const at = (name: string, size: 'd' | 'm', w: number, h: number) => ({ src: `/landing/screens/${name}-${size}.webp`, w, h });
export const SCREENS = {
  work: { d: { ...at('work', 'd', 1200, 988), hero: { x: 0.0133, y: 0.0607, w: 0.6067, h: 0.4911 } }, m: { ...at('work', 'm', 390, 887), hero: { x: 0, y: 0, w: 1, h: 0.2931 } } },
  howto: { d: at('howto', 'd', 880, 676), m: at('howto', 'm', 390, 1122) },
  story: { d: at('story', 'd', 1200, 2488), m: at('story', 'm', 390, 1505) },
};
