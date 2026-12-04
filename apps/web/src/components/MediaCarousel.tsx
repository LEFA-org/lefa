import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { MediaRef } from '@api/lib/view';
import { useT } from '@/lib/i18n';

// children: 사진 위에 얹는 것 (예: 프로젝트의 "View in 3D"). onOpen: 사진을 누르면 크게 보기
export function MediaCarousel({ media, alt, children, onOpen }: { media: MediaRef[]; alt: string; children?: ReactNode; onOpen?: (i: number) => void }) {
  const [i, setI] = useState(0); const t = useT();
  const m = media[i];
  if (!m) return null;
  const go = (d: number) => setI((i + d + media.length) % media.length);
  const img = <img src={m.url} alt={media.length > 1 ? t('{alt} — {i} of {n}', { alt, i: i + 1, n: media.length }) : alt} />;
  return (
    <div className="lf-carousel" role="region" aria-roledescription={t('carousel')} aria-label={alt}
      onKeyDown={(e) => { if (e.key === 'ArrowLeft') go(-1); if (e.key === 'ArrowRight') go(1); }}>
      {m.kind === 'video' ? <video key={m.id} src={m.url} poster={m.poster ?? undefined} controls playsInline preload="metadata" aria-label={media.length > 1 ? t('{alt} — {i} of {n}', { alt, i: i + 1, n: media.length }) : alt} /> : onOpen ? <button type="button" className="lf-carousel__open" aria-label={t('View larger')} onClick={() => onOpen(i)}>{img}</button> : img}
      {m.credit && <span className="lf-credit">{m.credit}</span>}
      {media.length > 1 && (
        <>
          <button type="button" className="lf-overlay-btn lf-carousel__prev" aria-label={t('Previous')} onClick={() => go(-1)}><ChevronLeft size={18} /></button>
          <button type="button" className="lf-overlay-btn lf-carousel__next" aria-label={t('Next')} onClick={() => go(1)}><ChevronRight size={18} /></button>
          <div className="lf-carousel__dots">{media.map((x, j) => <button key={x.id} type="button" aria-label={t('Show {n}', { n: j + 1 })} aria-current={j === i || undefined} onClick={() => setI(j)} />)}</div>
        </>
      )}
      {children}
    </div>
  );
}
