// 편집기 미리보기(Preview)의 배경 사진 층: 배경 색 위 · 3D 아래의 2D 뒷판 — Quick 미리보기 · 내보내기와 같은 background-photo 함수로 그린다 (3D 카메라와 무관).
// 못 불러온 사진은 그리지 않는다 — 배경 색이 그대로 보인다
import { useEffect, useRef } from 'react';
import { paintBackgroundPhoto } from '@/lib/media/background-photo';
import type { BackgroundImage } from '@api/lib/media-scene/background-image';

/** 같은 주소의 사진은 한 번만 불러온다 — 슬라이더를 끄는 동안 값이 바뀔 때마다 다시 불러와 캔버스가 깜빡이지 않게 */
const images = new Map<string, HTMLImageElement>();
const imageOf = (url: string) => { let i = images.get(url); if (!i) { i = new Image(); i.src = url; images.set(url, i); if (images.size > 8) images.delete(images.keys().next().value!); } return i; };

export function BackgroundPhotoLayer({ bg, url, box, dpr }: { bg: BackgroundImage; url: string | null; box: { width: number; height: number }; dpr: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current; const ctx = c?.getContext('2d'); if (!c || !ctx || !url) return;
    const size = { width: Math.max(1, Math.round(box.width * dpr)), height: Math.max(1, Math.round(box.height * dpr)) };
    const img = imageOf(url); let gone = false;
    const draw = () => {
      if (gone || !img.naturalWidth) return;
      if (c.width !== size.width || c.height !== size.height) { c.width = size.width; c.height = size.height; } else ctx.clearRect(0, 0, size.width, size.height);
      paintBackgroundPhoto(ctx, size, { el: img, width: img.naturalWidth, height: img.naturalHeight }, bg); // 이미 불러온 사진이면 바로 (같은 틱에 지우고 그린다 — 깜빡임 없음)
    };
    if (img.complete) draw(); else img.addEventListener('load', draw, { once: true });
    return () => { gone = true; img.removeEventListener('load', draw); };
  }, [bg, url, box.width, box.height, dpr]);
  return <canvas ref={ref} aria-hidden data-testid="preview-bgphoto" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }} />;
}
