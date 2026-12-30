// P03 승인 전시관: 승인한 이름 · 소개 · 링크 · 사진과 승인작만. 작품 수도 같은 범위에서 센다
import { Boxes, ExternalLink, Share2 } from 'lucide-react';
import { Button, EmptyState, useToast } from 'ultima-ds';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { shareLink } from '@/components/ShareButton';
import { useT } from '@/lib/i18n';
import { usePathname } from '@/lib/navigation';
import { Avatar } from '@/ui';
import type { PublicCreatorView } from '@api/lib/publication';
import { PublicFooter, PublicHeader, useGated } from './PublicShell';

const METHOD = { physical: 'Physical build', digital: 'Digital build', hybrid: 'Mixed build' } as const;
const shortUrl = (url: string) => url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');

export function PublicGallery({ creator: c }: { creator: PublicCreatorView }) {
  const t = useT(); const gated = useGated(); const { toast } = useToast(); const path = usePathname();
  return (
    <div className="lf-pubpage">
      {gated && <PublicHeader entry="creator" />}
      <div className="lf-pubgal__banner" aria-hidden />
      <main className="lf-pubgal">
        <header className="lf-pubgal__head">
          <span className="lf-pubgal__avatar"><Avatar name={c.name} src={c.avatar ?? undefined} size="xl" /></span>
          <div className="lf-pubgal__name">
            <h1>{c.name}</h1>
            {c.handle && <p className="lf-caption">@{c.handle}</p>}
            {c.bio && <p>{c.bio}</p>}
          </div>
          <Button className="lf-pubgal__share" variant="secondary" leadingIcon={<Share2 size={16} />} onClick={() => shareLink(path, toast, t('Link copied'), { kind: 'profile', id: c.id })}>{t('Share the gallery')}</Button>
        </header>
        {c.links.length > 0 && (
          <ul className="lf-pubgal__links">
            {c.links.map((l) => <li key={l.url}><a className="ult-button" data-variant="ghost" data-size="md" href={l.url} target="_blank" rel="noopener nofollow ugc"><span className="ult-button__icon" aria-hidden><ExternalLink size={16} /></span><span className="ult-button__label">{shortUrl(l.url)}</span></a></li>)}
          </ul>
        )}
        <h2 className="lf-pubgal__count">{t('Public works')} <span>{c.works.length}</span></h2>
        {c.works.length ? (
          <ul className="lf-pubgal__grid">
            {c.works.map((w) => (
              <li key={w.id}>
                <Link href={w.href} className="lf-pubgal__card">
                  <span className="lf-pubgal__shot"><img src={w.image} alt="" loading="lazy" /></span>
                  <b>{w.title}</b>
                  {w.method && <span className="lf-caption">{t(METHOD[w.method])}</span>}
                  {w.credit && <span className="lf-caption">{w.credit}</span>}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={<Boxes size={20} />} title={t('No public works yet')} description={t('Works show up here once they are approved.')}
            actions={<LinkButton href="/">{t('Go to the Lefa home')}</LinkButton>} />
        )}
      </main>
      {gated && <PublicFooter />}
    </div>
  );
}
