'use client';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import type { MediaRef } from '@/lib/view';

export function MediaCarousel({ media, alt }: { media: MediaRef[]; alt: string }) {
  const [i, setI] = useState(0);
  const m = media[i];
  if (!m) return null;
  const go = (d: number) => setI((i + d + media.length) % media.length);
  return (
    <div className="lf-carousel" role="region" aria-roledescription="carousel" aria-label={alt}
      onKeyDown={(e) => { if (e.key === 'ArrowLeft') go(-1); if (e.key === 'ArrowRight') go(1); }}>
      {m.kind === 'video' ? <video src={m.url} controls playsInline /> : <img src={m.url} alt={media.length > 1 ? `${alt} — ${i + 1} of ${media.length}` : alt} />}
      {m.credit && <span className="lf-credit">{m.credit}</span>}
      {media.length > 1 && (
        <>
          <button type="button" className="lf-overlay-btn lf-carousel__prev" aria-label="Previous" onClick={() => go(-1)}><ChevronLeft size={18} /></button>
          <button type="button" className="lf-overlay-btn lf-carousel__next" aria-label="Next" onClick={() => go(1)}><ChevronRight size={18} /></button>
          <div className="lf-carousel__dots">{media.map((x, j) => <button key={x.id} type="button" aria-label={`Show ${j + 1}`} aria-current={j === i || undefined} onClick={() => setI(j)} />)}</div>
        </>
      )}
    </div>
  );
}
