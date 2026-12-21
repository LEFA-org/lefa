// 배경 사진 그리기 (미리보기 · 내보내기 · 썸네일이 같이 쓴다): 배경 프리셋을 칠한 다음 이 함수가 그 위에 사진을 얹는다.
// 사진은 화면에 고정된 2D 뒷판이다 — 3D 카메라와 무관하고 (이 함수는 카메라 값을 받지 않는다), 배치 · 필터는 @api/lib/media-scene/background-image의 순수 함수가 정한다.
// 순서: 사진(확대 · 위치 · 밝기 · 채도 · 대비 · 흐림) → dim(검은 막). 3D 모델은 이 위에 그려지고 모델 빛은 사진과 따로다
import { backgroundPhotoFilter, backgroundPhotoFilterText, backgroundPhotoRect, type BackgroundImage } from '@api/lib/media-scene/background-image';
import type { Size } from '@api/lib/media-layout';

export type PhotoCtx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type Ctx = PhotoCtx;
/** 풀어 둔 사진: 그릴 수 있는 그림과 가로 · 세로 */
export type PhotoSource = { el: CanvasImageSource; width: number; height: number };

/** 이 브라우저가 캔버스 filter를 그리는가 (Safari 일부는 아직 — 이때는 밝기 · 채도 · 대비 · 흐림을 건너뛰고 dim만 그린다) */
export const canFilter = (c: Ctx): boolean => 'filter' in c;

/** 배경 사진을 칠한다. src가 없으면(못 불러옴) 아무것도 하지 않는다 — 프리셋이 그대로 보인다. 칠했으면 true */
export function paintBackgroundPhoto(c: Ctx, size: Size, src: PhotoSource | null | undefined, bg: BackgroundImage | null | undefined): boolean {
  if (!bg || !src || !(src.width > 0 && src.height > 0)) return false;
  const f = backgroundPhotoFilter(bg, size);
  const filterOn = canFilter(c);
  const r = backgroundPhotoRect(src, size, bg, filterOn ? f.blurPx : 0);
  c.save();
  try {
    // 화면 밖으로 번지거나 contain으로 남는 곳을 건드리지 않게: 사진이 놓인 자리 ∩ 화면
    c.beginPath(); c.rect(Math.max(0, r.x), Math.max(0, r.y), Math.min(size.width, r.x + r.w) - Math.max(0, r.x), Math.min(size.height, r.y + r.h) - Math.max(0, r.y)); c.clip();
    if (filterOn) c.filter = backgroundPhotoFilterText(f);
    c.drawImage(src.el, r.x, r.y, r.w, r.h);
    if (filterOn) c.filter = 'none';
    if (f.dim > 0) { c.fillStyle = `rgba(0,0,0,${f.dim})`; c.fillRect(0, 0, size.width, size.height); }
  } finally { c.restore(); }
  return true;
}
