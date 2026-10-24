'use client';
import { type ReactNode, useEffect, useRef } from 'react';

/** Native <dialog> modal: focus trap, Esc to close and backdrop come from the platform. */
export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className="lefa-modal" onClose={onClose} aria-labelledby="lefa-modal-title"
      onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="lefa-modal__head">
        <h2 id="lefa-modal-title">{title}</h2>
        <button type="button" className="lefa-btn lefa-btn--ghost lefa-btn--icon" onClick={onClose} aria-label="닫기">✕</button>
      </div>
      <div className="lefa-modal__body">{children}</div>
    </dialog>
  );
}
