// 관람 포인트 화면이 같이 쓰는 것: 사진 크기 · 잘라 보여주는 작은 그림 · 새 id
import { useEffect, useState } from 'react';
import type { Region } from '@api/lib/media-scene';

export type Dims = { width: number; height: number };
export const newPointId = () => `vp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
export const WHOLE: Region = { x: 0, y: 0, w: 1, h: 1 };

/** 파일 id → 사진의 픽셀 크기. 편집기가 아는 크기가 있으면 그것, 없으면 읽어 온 뒤 */
export function usePhotoDims(files: Record<string, { url: string | null; width?: number | null; height?: number | null }>, ids: string[]): Record<string, Dims> {
  const [read, setRead] = useState<Record<string, Dims>>({});
  const key = ids.join(',');
  useEffect(() => {
    let live = true;
    for (const id of ids) {
      const f = files[id];
      if (!f?.url || (f.width && f.height) || read[id]) continue;
      const img = new Image(); img.onload = () => { if (live) setRead((r) => ({ ...r, [id]: { width: img.naturalWidth, height: img.naturalHeight } })); }; img.src = f.url;
    }
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const out = { ...read };
  for (const id of ids) { const f = files[id]; if (f?.width && f.height) out[id] = { width: f.width, height: f.height }; }
  return out;
}

/** 사진의 한 영역만 (region = null이면 사진 전체를 여백 두고) — 칸 크기는 className이 정한다 */
export function CropThumb({ url, region, className }: { url: string | null | undefined; region: Region | null; className?: string }) {
  return (
    <span className={`lf-vp-thumb${className ? ` ${className}` : ''}`} aria-hidden>
      {url ? (region
        ? <img src={url} alt="" draggable={false} style={{ position: 'absolute', width: `${100 / region.w}%`, height: `${100 / region.h}%`, left: `${(-region.x / region.w) * 100}%`, top: `${(-region.y / region.h) * 100}%` }} />
        : <img src={url} alt="" draggable={false} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />) : null}
    </span>
  );
}
