// 사진 · 영상 한 장을 장면의 그릴 칸에 그린다 (미리보기 · 전환 앞 그림 · 내보내기가 같은 것): 칸(Scene.mediaBox)이 있으면 그 상자 안에서 놓고 칸 밖은 자른다.
// 칸이 없으면 화면 전체 — 예전 그대로
import { mediaBoxRect, mediaRect } from '@api/lib/media-export/render-plan';
import type { Size } from '@api/lib/media-layout';
import type { MediaState } from '@api/lib/media-scene';

export function drawMedia(c: CanvasRenderingContext2D, src: CanvasImageSource, dims: { width: number; height: number }, media: Pick<MediaState, 'fit' | 'zoom' | 'focus' | 'fromFit' | 'box'>, size: Size): void {
  const dst = mediaBoxRect(media.box, size);
  const r = mediaRect(dims, dst, media);
  if (!media.box) { c.drawImage(src, r.x, r.y, r.w, r.h); return; }
  c.save(); c.beginPath(); c.rect(dst.x, dst.y, dst.w, dst.h); c.clip();
  c.drawImage(src, r.x, r.y, r.w, r.h);
  c.restore();
}
