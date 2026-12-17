// 이미지 보정(Retouch)을 캔버스에 그린다: 지금 그려 둔 그림(배경 + 사진 · 3D)을 읽어 applyRetouch(순수 — @api/lib/media-scene/retouch)로 바꿔 다시 놓는다.
// 미리보기(QuickPreview.draw) · 내보내기 · 썸네일(scene-render paintFrame)이 이 함수 하나를 부른다 — 글자 · 로고를 그리기 전에
import { applyRetouch, isNeutralRetouch, type Retouch } from '@api/lib/media-scene';
import type { Size } from '@api/lib/media-layout';

/** 보정이 없거나 아무것도 바꾸지 않으면 화소를 읽지 않는다. 같은 출처가 아닌 그림이 섞여 캔버스가 오염됐으면 getImageData가 던진다 (사진은 같은 출처 /files/… 라 괜찮다) */
export function retouchCanvas(c: CanvasRenderingContext2D, size: Size, r: Retouch | null | undefined): void {
  if (isNeutralRetouch(r)) return;
  const img = c.getImageData(0, 0, size.width, size.height);
  applyRetouch(img, r);
  c.putImageData(img, 0, 0);
}
