// 사진 · 영상 한 장을 장면의 그릴 칸에 그린다 (미리보기 · 전환 앞 그림 · 내보내기가 같은 것): 칸(Scene.mediaBox)이 있으면 그 상자 안에서 놓고 칸 밖은 자른다.
// 칸이 없으면 화면 전체 — 예전 그대로. 사진 편집(자르기 · 밝기)도 여기서 한 번만 (설정이 없으면 예전과 같은 호출)
import { mediaBoxRect, mediaRect } from '@api/lib/media-export/render-plan';
import type { Size } from '@api/lib/media-layout';
import type { MediaState } from '@api/lib/media-scene';
import { cropPixels, photoLight } from '@api/lib/media-scene/photo-edit';

export function drawMedia(c: CanvasRenderingContext2D, src: CanvasImageSource, dims: { width: number; height: number }, media: Pick<MediaState, 'fit' | 'zoom' | 'focus' | 'fromFit' | 'box' | 'crop' | 'brightness'>, size: Size): void {
  const dst = mediaBoxRect(media.box, size);
  const cut = media.crop ? cropPixels(dims, media.crop) : null;
  const r = mediaRect(cut ? { width: cut.w, height: cut.h } : dims, dst, media);
  const light = photoLight(media.brightness);
  if (media.box) { c.save(); c.beginPath(); c.rect(dst.x, dst.y, dst.w, dst.h); c.clip(); }
  if (cut) c.drawImage(src, cut.x, cut.y, cut.w, cut.h, r.x, r.y, r.w, r.h);
  else c.drawImage(src, r.x, r.y, r.w, r.h);
  if (light) { c.save(); c.globalCompositeOperation = light.composite; c.fillStyle = light.color; c.fillRect(r.x, r.y, r.w, r.h); c.restore(); }
  if (media.box) c.restore();
}
