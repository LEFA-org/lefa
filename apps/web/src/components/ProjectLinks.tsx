import { ExternalLink, Flag } from 'lucide-react';
import { useState } from 'react';
import { IconButton, Tooltip } from 'ultima-ds';
import { ReportDialog } from '@/components/ReportDialog';
import { linkIcon, linkState } from '@/components/studio/ExternalLinks';
import { useT } from '@/lib/i18n';
import type { PublicLink } from '@api/lib/external-links';

// 공개 작품 페이지의 판매 · 받기 링크 (S1 · EXT-01 ~ 03 · 07, Figma D1 Public Work › 외부 링크 블록).
// 버튼은 /out/:id로 간다 — 서버가 세고 넘긴다. 다른 사이트로 나간다는 것을 글로 알린다. 주인이 아니면 링크마다 신고할 수 있다
export function ProjectLinks({ links, isOwner }: { links: PublicLink[]; isOwner: boolean }) {
  const t = useT(); const [reporting, setReporting] = useState<PublicLink | null>(null);
  if (!links.length) return null;
  const cta = (l: PublicLink) => l.kind === 'free' ? t('Download') : l.kind === 'paid' && l.saleStatus === 'available' ? t('Buy') : t('Visit');
  return (
    <section className="lf-panel lf-proj-card" aria-label={t('Get this build')}>
      <h2 className="lf-proj-card__title">{t('Get this build')}</h2>
      <ul className="lf-stack lf-proj-xl" style={{ gap: 10 }}>
        {links.map((l) => {
          const Icon = linkIcon(l.kind);
          return (
            <li key={l.id} className="lf-proj-src">
              <span className="lf-proj-src__icon" aria-hidden><Icon size={16} /></span>
              <span className="lf-grow lf-stack" style={{ gap: 2, minWidth: 0 }}>
                <span className="lf-proj-src__name lf-clamp1">{l.label}</span>
                <span className="lf-caption lf-clamp1">{[linkState(t, l.kind, l.saleStatus), l.host].join(' · ')}</span>
              </span>
              <Tooltip content={t('Opens {host} — you’re leaving Lefa', { host: l.host })}>
                <a className="ult-button" data-variant={l.kind === 'paid' && l.saleStatus === 'available' ? 'primary' : 'secondary'} data-size="sm" href={`/out/${l.id}`} target="_blank"
                  rel="noopener noreferrer nofollow ugc" referrerPolicy="no-referrer" aria-label={t('{action} on {name} (opens {host})', { action: cta(l), name: l.label, host: l.host })}>
                  <span className="ult-button__label">{cta(l)}</span><span className="ult-button__icon" aria-hidden><ExternalLink size={14} /></span>
                </a>
              </Tooltip>
              {!isOwner && <IconButton size="sm" variant="ghost" icon={<Flag size={14} />} aria-label={t('Report the {name} link', { name: l.label })} onClick={() => setReporting(l)} />}
            </li>
          );
        })}
      </ul>
      <p className="lf-caption" style={{ color: 'var(--color-text-tertiary)' }}>{t('These links take you to other sites. Lefa doesn’t sell anything or check what’s there — buy with care.')}</p>
      {reporting && <ReportDialog kind="link" targetId={reporting.id} open onOpenChange={(o) => { if (!o) setReporting(null); }} />}
    </section>
  );
}
