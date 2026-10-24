import type { ReactNode } from 'react';
import { cx } from './cx';

export function Grid({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('lefa-grid', className)}>{children}</div>;
}

export function Card({ media, title, meta, children, href, as: As = 'a', className }: {
  media?: ReactNode; title?: ReactNode; meta?: ReactNode; children?: ReactNode;
  href?: string; as?: any; className?: string;
}) {
  const inner = (
    <>
      {media !== undefined && <div className="lefa-card__media">{media}</div>}
      <div className="lefa-card__body">
        {title && <h3 className="lefa-card__title">{title}</h3>}
        {meta && <div className="lefa-card__meta">{meta}</div>}
        {children}
      </div>
    </>
  );
  return href ? (
    <As href={href} className={cx('lefa-card', 'lefa-card--link', className)}>{inner}</As>
  ) : (
    <div className={cx('lefa-card', className)}>{inner}</div>
  );
}

export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cx('lefa-panel', className)}>{children}</section>;
}

/** Deterministic placeholder thumbnail (Figma palette scales) until real media exists. */
const PLACEHOLDER_HUES = ['brand', 'green', 'amber', 'red', 'blue'] as const;
export function Placeholder({ label, seed }: { label: string; seed: string }) {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const hue = PLACEHOLDER_HUES[h % PLACEHOLDER_HUES.length];
  return (
    <div aria-hidden style={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center',
      background: `linear-gradient(135deg, var(--lefa-${hue}-500), var(--lefa-${hue}-800))`,
      color: 'var(--lefa-surface-white)', font: 'var(--lefa-type-h3)' }}>
      {label.slice(0, 2)}
    </div>
  );
}
