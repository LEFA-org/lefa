'use client';
import { type ReactNode, useId, useRef } from 'react';

export interface TabItem { id: string; label: ReactNode; href?: string }

/**
 * Accessible tabs (WAI-ARIA tabs pattern, arrow-key navigation).
 * Controlled: pass `active` + `onChange`, or `href` per tab for URL-driven tabs.
 */
export function Tabs({ items, active, onChange, children, label, linkAs: LinkAs = 'a' }: {
  items: TabItem[]; active: string; onChange?: (id: string) => void; children?: ReactNode; label: string; linkAs?: any;
}) {
  const base = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const i = items.findIndex((t) => t.id === active);
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1
      : (i + (e.key === 'ArrowRight' ? 1 : -1) + items.length) % items.length;
    const tab = items[next]!;
    onChange?.(tab.id);
    (listRef.current?.querySelectorAll<HTMLElement>('[role="tab"]')[next])?.focus();
    if (tab.href && !onChange) (listRef.current?.querySelectorAll<HTMLElement>('[role="tab"]')[next])?.click();
  };
  return (
    <div className="lefa-tabs">
      <div role="tablist" aria-label={label} className="lefa-tabs__list" ref={listRef} onKeyDown={onKeyDown}>
        {items.map((t) => {
          const selected = t.id === active;
          const props = {
            role: 'tab', id: `${base}-tab-${t.id}`, 'aria-selected': selected, 'aria-controls': `${base}-panel`,
            tabIndex: selected ? 0 : -1, className: 'lefa-tabs__tab',
          } as const;
          return t.href
            ? <LinkAs key={t.id} href={t.href} {...props} scroll={false}>{t.label}</LinkAs>
            : <button key={t.id} type="button" {...props} onClick={() => onChange?.(t.id)}>{t.label}</button>;
        })}
      </div>
      <div role="tabpanel" id={`${base}-panel`} aria-labelledby={`${base}-tab-${active}`} className="lefa-tabs__panel" tabIndex={0}>
        {children}
      </div>
    </div>
  );
}
