import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { MediaRef } from '@api/lib/view';
import { useT } from '@/lib/i18n';

// 사진 · 동영상 크게 보기. ← → 로 넘기고 esc로 닫는다
export function MediaLightbox({ media, index, onIndex, onClose, alt }: { media: MediaRef[]; index: number | null; onIndex: (i: number) => void; onClose: () => void; alt: string }) {
  const close = useRef<HTMLButtonElement>(null); const t = useT();
  const open = index !== null && !!media[index];
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    close.current?.focus();
    const body = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = body; prev?.focus?.(); };
  }, [open]);
  if (!open) return null;
  const m = media[index]!;
  const go = (d: number) => onIndex((index + d + media.length) % media.length);
  return createPortal(
    <div className="lf-lightbox" role="dialog" aria-modal="true" aria-label={t('{alt} — {i} of {n}', { alt, i: index + 1, n: media.length })}
      onKeyDown={(e) => { if (e.key === 'Escape') onClose(); if (e.key === 'ArrowLeft') go(-1); if (e.key === 'ArrowRight') go(1); }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="lf-lightbox__bar">
        <span>{index + 1} / {media.length}</span>
        <button ref={close} type="button" className="lf-lightbox__btn" aria-label={t('Close')} onClick={onClose}><X size={20} /></button>
      </div>
      <figure className="lf-lightbox__media">
        {/* 동영상은 스스로 틀지 않는다 (소리 · 움직임 — 누르면 튼다). 포스터는 올릴 때 그린 장면 */}
        {m.kind === 'video' ? <video key={m.id} src={m.url} poster={m.poster ?? undefined} controls playsInline preload="metadata" aria-label={t('{alt} — {i} of {n}', { alt, i: index + 1, n: media.length })} /> : <img key={m.id} src={m.url} alt={t('{alt} — {i} of {n}', { alt, i: index + 1, n: media.length })} />}
        {m.credit && <figcaption>{m.credit}</figcaption>}
      </figure>
      {media.length > 1 && <>
        <button type="button" className="lf-lightbox__btn lf-lightbox__prev" aria-label={t('Previous')} onClick={() => go(-1)}><ChevronLeft size={24} /></button>
        <button type="button" className="lf-lightbox__btn lf-lightbox__next" aria-label={t('Next')} onClick={() => go(1)}><ChevronRight size={24} /></button>
      </>}
    </div>,
    document.body,
  );
}
