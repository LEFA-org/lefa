// 편집기 미리보기(Preview)의 배경 사진 층: 배경 색 위 · 3D 아래의 2D 뒷판 — Quick 미리보기 · 내보내기와 같은 background-photo 함수로 그린다 (3D 카메라와 무관).
// 못 불러온 사진은 그리지 않는다 — 배경 색이 그대로 보인다
import { useEffect, useRef } from 'react';
import { paintBackgroundPhoto } from '@/lib/media/background-photo';
import type { BackgroundImage } from '@api/lib/media-scene/background-image';

export function BackgroundPhotoLayer({ bg, url, box, dpr }: { bg: BackgroundImage; url: string | null; box: { width: number; height: number }; dpr: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current; const ctx = c?.getContext('2d'); if (!c || !ctx || !url) return;
    const size = { width: Math.max(1, Math.round(box.width * dpr)), height: Math.max(1, Math.round(box.height * dpr)) };
    c.width = size.width; c.height = size.height;
    let gone = false; const img = new Image();
    img.onload = () => { if (!gone) { ctx.clearRect(0, 0, size.width, size.height); paintBackgroundPhoto(ctx, size, { el: img, width: img.naturalWidth, height: img.naturalHeight }, bg); } };
    img.src = url;
    return () => { gone = true; };
  }, [bg, url, box.width, box.height, dpr]);
  return <canvas ref={ref} aria-hidden data-testid="preview-bgphoto" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }} />;
}
