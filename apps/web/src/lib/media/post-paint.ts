// 프레임 후처리(S6)를 캔버스에 그린다: 비네트 → 그레인 → 플래시 순. 미리보기(QuickPreview.draw) · 내보내기 · 썸네일(scene-render paintFrame)이 이 함수 하나를 부른다 —
// 값은 모두 evaluate()가 넣어 준 FrameState.post (framePost — 프레임 번호만의 순수 함수). 글자 · 로고를 그리기 전에 부른다 (글자는 후처리를 받지 않는다 — 미리보기에서 글자는 캔버스 위 DOM이라 같은 모습)
import { POST_CONFIG } from '@api/lib/media-post-config';
import { grainPlacement, grainTileData, isNeutralPost, type FramePost } from '@api/lib/media-scene';
import type { Size } from '@api/lib/media-layout';

let pool: HTMLCanvasElement[] | null = null;
/** 노이즈 장들 (처음 쓸 때 한 번 만든다 — 고정 seed라 미리보기와 내보내기가 같은 노이즈) */
function noisePool(): HTMLCanvasElement[] {
  if (pool) return pool;
  const n = POST_CONFIG.grain.tilePx;
  pool = Array.from({ length: POST_CONFIG.grain.poolSize }, (_, i) => {
    const c = document.createElement('canvas'); c.width = n; c.height = n;
    const img = new ImageData(grainTileData(i) as Uint8ClampedArray<ArrayBuffer>, n, n);
    c.getContext('2d')!.putImageData(img, 0, 0);
    return c;
  });
  return pool;
}

export function postCanvas(c: CanvasRenderingContext2D, size: Size, post: FramePost | null | undefined): void {
  if (!post || isNeutralPost(post)) return;
  const { width: W, height: H } = size;
  c.save();
  // source-atop: 이미 그려진 화소 위에만 얹고 알파는 그대로 — 투명 PNG · 투명 배경에서도 바탕이 불투명해지지 않는다 (세 효과 모두)
  c.globalCompositeOperation = 'source-atop';
  if (post.vignette > 0) {
    const V = POST_CONFIG.vignette; const a = V.maxAlpha * post.vignette;
    // 화면 가장자리 가운데가 1인 타원 단위: 캔버스를 (-1..1)로 펴서 그린다
    c.translate(W / 2, H / 2); c.scale(W / 2, H / 2);
    const g = c.createRadialGradient(0, 0, V.inner, 0, 0, V.outer);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.45, `rgba(0,0,0,${a * 0.18})`); g.addColorStop(0.8, `rgba(0,0,0,${a * 0.65})`); g.addColorStop(1, `rgba(0,0,0,${a})`);
    c.fillStyle = g; c.fillRect(-1, -1, 2, 2);
    c.setTransform(1, 0, 0, 1, 0, 0);
  }
  if (post.grain > 0) {
    const p = grainPlacement(post.grainSeed, size); const side = POST_CONFIG.grain.tilePx * p.cellPx;
    const src = noisePool()[p.tile]!;
    c.globalAlpha = POST_CONFIG.grain.maxAlpha * post.grain; c.imageSmoothingEnabled = false;
    for (let y = -p.offsetY * p.cellPx; y < H; y += side) for (let x = -p.offsetX * p.cellPx; x < W; x += side) c.drawImage(src, x, y, side, side);
    c.globalAlpha = 1; c.imageSmoothingEnabled = true;
  }
  if (post.flash > 0) { c.globalAlpha = post.flash; c.fillStyle = '#fff'; c.fillRect(0, 0, W, H); }
  c.restore();
}
