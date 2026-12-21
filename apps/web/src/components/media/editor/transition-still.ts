// 편집기 미리보기의 "앞 장면" 한 장 (Fine-tune 슬라이스 D): Push · Wipe · Flash · Dissolve가 앞 장면을 아래에 깔아야 내보내기(scene-render의 paintFrame)와 같은 그림이 된다.
// 전환이 화면에 있는 동안만 앞 장면의 마지막 프레임을 캔버스 한 장에 그려 두고(3D는 뷰어로 한 번 그린 뒤 지금 프레임으로 되돌린다), 같은 전환 안에서는 다시 그리지 않는다.
// 영상 장면은 첫 화면을 알 수 없어 배경만 깐다 (내보내기는 정확히 그린다)
import type { SceneFrame } from '@api/lib/media-scene';
import { sceneFrameView } from '@api/lib/media-scene';
import { drawMedia } from '@/lib/media/draw-media';
import { BACKGROUNDS } from '@/lib/media/labels';
import { paintBackgroundPhoto } from '@/lib/media/background-photo';
import type { BackgroundImage } from '@api/lib/media-scene/background-image';
import type { LoadedModel } from '@/lib/media/model';

type Viewer = LoadedModel['viewer'];

const images = new Map<string, HTMLImageElement>();
/** 주소 → 불러 둔 그림 (아직이면 null, 불러오면 onLoad). 한 번만 받는다 */
function imageAt(url: string, onLoad: () => void): HTMLImageElement | null {
  let img = images.get(url);
  if (!img) { img = new Image(); img.crossOrigin = 'anonymous'; img.onload = onLoad; img.src = url; images.set(url, img); }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

/** 이 장면 한 프레임을 캔버스에: 배경 → (3D | 사진). 3D가 아직 없거나 영상이면 배경만 */
export function paintStill(canvas: HTMLCanvasElement, from: SceneFrame, o: { viewer: Viewer | null; mediaUrl: string | null; onLate: () => void; backgroundUrl?: string | null }) {
  const c = canvas.getContext('2d'); if (!c) return;
  const size = { width: canvas.width, height: canvas.height };
  c.clearRect(0, 0, size.width, size.height);
  BACKGROUNDS[from.environment.background].paint(c, size);
  photoBackdrop(c, size, from.environment.backgroundImage, o.backgroundUrl ?? null, o.onLate);
  if (from.kind === 'media' && from.media && o.mediaUrl && !from.media.video) {
    const img = imageAt(o.mediaUrl, o.onLate);
    if (img) drawMedia(c, img, { width: img.naturalWidth, height: img.naturalHeight }, from.media, size);
    return;
  }
  const view = from.kind === 'model' && o.viewer ? sceneFrameView(from) : null;
  if (view && o.viewer) {
    o.viewer.showSceneFrame(view); o.viewer.renderFrame();
    c.drawImage(o.viewer.renderer.domElement, 0, 0, size.width, size.height);
  }
}

/** 앞 장면이 없는 전환(첫 장면이 된 장면)의 앞 겹: 이번 장면의 배경만 — 내보내기의 paintFrame이 앞 장면이 없을 때 하는 것과 같다 */
export function paintBackdrop(canvas: HTMLCanvasElement, background: SceneFrame['environment']['background'], photo?: { bg: BackgroundImage | undefined; url: string | null; onLate: () => void }) {
  const c = canvas.getContext('2d'); if (!c) return;
  const size = { width: canvas.width, height: canvas.height };
  c.clearRect(0, 0, size.width, size.height);
  BACKGROUNDS[background].paint(c, size);
  if (photo) photoBackdrop(c, size, photo.bg, photo.url, photo.onLate);
}

/** 배경 사진 (장면 환경의 선택 필드) — 미리보기 · 내보내기와 같은 background-photo 함수. 아직 못 불러왔으면 프리셋만 (불러오면 onLate로 다시 그린다) */
function photoBackdrop(c: CanvasRenderingContext2D, size: { width: number; height: number }, bg: BackgroundImage | undefined, url: string | null, onLate: () => void) {
  if (!bg || !url) return;
  const img = imageAt(url, onLate);
  if (img) paintBackgroundPhoto(c, size, { el: img, width: img.naturalWidth, height: img.naturalHeight }, bg);
}
