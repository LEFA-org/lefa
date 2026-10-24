'use client';
import { useRef, useState } from 'react';
import { Placeholder } from '@lefa/ui';
import type { MediaItem } from '@/lib/types';
import { ChevronLeft, ChevronRight } from '../icons';

/** Cover + thumbnail strip. Arrow keys move between images; every image carries its alt text. */
export function GalleryViewer({ media, title, slug }: { media: MediaItem[]; title: string; slug: string }) {
  const [i, setI] = useState(0);
  const strip = useRef<HTMLDivElement>(null);
  if (media.length === 0) {
    return <div className="gallery__main"><Placeholder label={title} seed={slug} /></div>;
  }
  const cur = media[Math.min(i, media.length - 1)]!;
  const go = (n: number) => setI((n + media.length) % media.length);
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); go(i + 1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(i - 1); }
  };
  return (
    <section className="gallery" aria-roledescription="carousel" aria-label={`${title} 사진`} onKeyDown={onKey}>
      <figure className="gallery__main">
        <img src={cur.url} alt={cur.altText || `${title} 사진 ${i + 1}`} width={1600} height={1200} />
        {media.length > 1 && (
          <>
            <button type="button" className="gallery__nav gallery__nav--prev" onClick={() => go(i - 1)} aria-label="이전 사진"><ChevronLeft /></button>
            <button type="button" className="gallery__nav gallery__nav--next" onClick={() => go(i + 1)} aria-label="다음 사진"><ChevronRight /></button>
            <span className="gallery__count" aria-live="polite">{i + 1} / {media.length}</span>
          </>
        )}
        {cur.caption && <figcaption className="gallery__caption">{cur.caption}</figcaption>}
      </figure>
      {media.length > 1 && (
        <div className="gallery__strip" ref={strip} role="group" aria-label="사진 선택">
          {media.map((m, k) => (
            <button key={m.id} type="button" className="gallery__thumb" aria-pressed={k === i} onClick={() => setI(k)}
              aria-label={`사진 ${k + 1}${m.caption ? `: ${m.caption}` : ''}`}>
              <img src={m.thumbUrl} alt="" loading="lazy" width={160} height={120} />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
