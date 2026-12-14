// Media Lab의 가벼운 공용 값: 배경 프리셋(색 · 칠하기), 비율 · 배경 · 위치 · 빠르기의 이름 (영어 — 그릴 때 t()로).
// 소개 화면(Tools · MED01)이 렌더 코드(three · mediabunny)를 끌어오지 않게 따로 둔다
import type { MediaAspect, MediaBackground, MediaSpeed, TextPosition } from '@api/lib/media-config';
import type { Size } from '@api/lib/media-layout';

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
/** 배경 프리셋의 색 (MO02 "Colours here are output colours" — 테마와 상관없이 파일 그대로) */
export const BACKGROUNDS: Record<MediaBackground, { swatch: string; dark: boolean; paint: (c: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, s: Size) => void }> = {
  studio_light: { swatch: 'radial-gradient(circle at 50% 40%, #fbfaf7, #e2ded6)', dark: false, paint: (c, s) => radial(c, s, '#fbfaf7', '#e2ded6') },
  studio_dark: { swatch: 'radial-gradient(circle at 50% 40%, #34343a, #0c0c0e)', dark: true, paint: (c, s) => radial(c, s, '#34343a', '#0c0c0e') },
  warm_paper: { swatch: '#f1e8d6', dark: false, paint: (c, s) => flat(c, s, '#f1e8d6') },
  brick_red: { swatch: 'linear-gradient(#cf3a2c, #8e1d16)', dark: true, paint: (c, s) => linear(c, s, '#cf3a2c', '#8e1d16') },
  sky: { swatch: 'linear-gradient(#eef4fb, #b8cbe4)', dark: false, paint: (c, s) => linear(c, s, '#eef4fb', '#b8cbe4') },
  // 위는 따뜻한 노랑, 아래는 부드러운 크림 — 갈색 · 빨강 · 흰 브릭이 묻히지 않는 밝은 배경 (Playful Build)
  sunny: { swatch: 'linear-gradient(#ffd45c, #fff1cc)', dark: false, paint: (c, s) => linear(c, s, '#ffd45c', '#fff1cc') },
  transparent: { swatch: 'repeating-conic-gradient(#d9d9d9 0 25%, #ffffff 0 50%) 50% / 12px 12px', dark: false, paint: () => undefined },
};
function radial(c: Ctx, s: Size, inner: string, outer: string) {
  const g = c.createRadialGradient(s.width / 2, s.height * 0.42, 0, s.width / 2, s.height * 0.42, Math.hypot(s.width, s.height) * 0.62);
  g.addColorStop(0, inner); g.addColorStop(1, outer); c.fillStyle = g; c.fillRect(0, 0, s.width, s.height);
}
function linear(c: Ctx, s: Size, top: string, bottom: string) {
  const g = c.createLinearGradient(0, 0, 0, s.height); g.addColorStop(0, top); g.addColorStop(1, bottom); c.fillStyle = g; c.fillRect(0, 0, s.width, s.height);
}
function flat(c: Ctx, _s: Size, color: string) { c.fillStyle = color; c.fillRect(0, 0, _s.width, _s.height); }

export const ASPECT_INFO: Record<MediaAspect, { name: string; use: string }> = {
  '1:1': { name: 'Square', use: 'Instagram feed, X' }, '4:5': { name: 'Portrait', use: 'Tall feed posts' },
  '9:16': { name: 'Vertical', use: 'Reels, Shorts, TikTok, Stories' }, '16:9': { name: 'Wide', use: 'YouTube, X, websites' },
};
export const BG_NAME: Record<MediaBackground, string> = { studio_light: 'Studio light', studio_dark: 'Studio dark', warm_paper: 'Warm paper', brick_red: 'Brick red', sky: 'Sky', sunny: 'Sunny', transparent: 'Transparent' };
export const POSITION_NAME: Record<TextPosition, string> = { bottom_left: 'Bottom left', top_left: 'Top left', bottom_center: 'Bottom center' };
export const SPEED_NAME: Record<MediaSpeed, string> = { slow: 'Slow', medium: 'Medium', fast: 'Fast' };
