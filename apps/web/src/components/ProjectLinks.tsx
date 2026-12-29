import { ExternalLink, Flag } from 'lucide-react';
import { useState } from 'react';
import { IconButton, Tag, Tooltip } from 'ultima-ds';
import { ReportDialog } from '@/components/ReportDialog';
import { useT, type T } from '@/lib/i18n';
import type { PublicLink } from '@api/lib/external-links';

// 공개 작품 페이지의 판매 · 받기 링크 "Elsewhere" (S1 · EXT-01 ~ 03 · 07, Figma D1 P02 Elsewhere · states).
// 줄마다 이름과 상태 배지(Free · Paid · Sold out · Not for sale), 누르면 /out/:id로 — 서버가 세고 넘긴다. 링크가 없으면 블록이 없다(아무 주장도 하지 않는다).
// 다른 사이트로 나간다는 것을 글로 알린다. 주인이 아니면 링크마다 신고할 수 있다
export const linkBadge = (t: T, l: PublicLink): [string, 'success' | 'warning' | 'neutral'] => l.kind === 'free' ? [t('Free'), 'success']
  : l.kind === 'paid' && l.saleStatus === 'available' ? [t('Paid'), 'warning'] : l.kind === 'paid' && l.saleStatus === 'sold_out' ? [t('Sold out'), 'neutral'] : [t.ctx('Not for sale', 'link'), 'neutral'];
export const linkForSale = (l: PublicLink) => l.kind === 'free' || (l.kind === 'paid' && l.saleStatus !== 'not_for_sale');
export function ProjectLinks({ links, isOwner }: { links: PublicLink[]; isOwner: boolean }) {
  const t = useT(); const [reporting, setReporting] = useState<PublicLink | null>(null);
  if (!links.length) return null;
  const forSale = links.some(linkForSale);
  return (
    <section className="lf-panel lf-proj-card" aria-labelledby="proj-elsewhere">
      <h2 id="proj-elsewhere" className="lf-proj-card__title">{t('Elsewhere')}</h2>
      <ul className="lf-stack lf-proj-else" style={{ gap: 8 }}>
        {links.map((l) => {
          const [label, tone] = linkBadge(t, l);
          return (
            <li key={l.id} className="lf-proj-else__item">
              <Tooltip content={t('Opens {host} — you’re leaving Lefa', { host: l.host })}>
                <a className="lf-proj-else__row" href={`/out/${l.id}`} target="_blank" rel="noopener noreferrer nofollow ugc" referrerPolicy="no-referrer"
                  aria-label={t('{name}, {state} (opens {host})', { name: l.label, state: label, host: l.host })}>
                  <ExternalLink size={16} aria-hidden /><span className="lf-grow lf-clamp1">{l.label}</span><Tag color={tone} dot={false}>{label}</Tag>
                </a>
              </Tooltip>
              {!isOwner && <IconButton size="sm" variant="ghost" icon={<Flag size={14} />} aria-label={t('Report the {name} link', { name: l.label })} onClick={() => setReporting(l)} />}
            </li>
          );
        })}
      </ul>
      <p className="lf-caption">{forSale ? t('Opens another site. Lefa doesn’t sell this — price and files are the seller’s.') : t('Opens another site. This is for reading or following, not buying.')}</p>
      {reporting && <ReportDialog kind="link" targetId={reporting.id} open onOpenChange={(o) => { if (!o) setReporting(null); }} />}
    </section>
  );
}
