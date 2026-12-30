// 랜딩의 머리줄과 마지막(작가 · 다음 작품 · 출처) — 3D와 상관없는 부분
import { ArrowLeft, ArrowRight, MessageSquare, Play } from 'lucide-react';
import type { ReactNode } from 'react';
import { CreatorAvatar } from '@/components/CreatorChip';
import { LicenseBadge } from '@/components/LicenseBadge';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { Logo } from '@/components/Logo';
import { useT } from '@/lib/i18n';
import { profileHref } from '@api/lib/view';
import type { ShowData } from './useShowViewer';

export function Bar({ workId, exhibit, children }: { workId: string; exhibit?: boolean; children?: ReactNode }) {
  const t = useT();
  return (
    <header className="lf-showp__top">
      <Link href="/" className="lf-showp__logo" aria-label="Lefa"><Logo size={26} /></Link>
      <span className="lf-grow" />
      <LinkButton href={`/projects/${workId}`} variant="ghost" icon={<ArrowLeft size={16} />} aria-label={t('Work page')}><span className="lf-showp__wide">{t('Work page')}</span></LinkButton>
      {exhibit && <LinkButton href={`/projects/${workId}/show?mode=exhibit`} variant="secondary" icon={<Play size={16} />} aria-label={t('Exhibition mode')}><span className="lf-showp__wide">{t('Exhibition mode')}</span></LinkButton>}
      {children}
    </header>
  );
}

export function Credit({ work }: { work: ShowData['work'] }) {
  const t = useT();
  return (
    <p className="lf-showp__legal">
      {work.credit && <span data-testid="show-credit">{work.credit}</span>}
      <LicenseBadge id={work.license} />
      <span>{t('LEGO® is a trademark of the LEGO Group, which doesn’t sponsor or endorse Lefa.')}</span>
    </p>
  );
}

export function Author({ author, work, next }: { author: ShowData['author']; work: ShowData['work']; next: ShowData['next'] }) {
  const t = useT();
  return (
    <section className="lf-showp__author" data-theme="dark" aria-label={t('Made by')}>
      <div className="lf-showp__who">
        <p className="lf-showp__num">{t('Made by')}</p>
        <div className="lf-showp__name"><CreatorAvatar c={author} size="lg" /><h2>{author.displayName}</h2></div>
        {work.description && <p className="lf-showp__desc">{work.description}</p>}
        <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>
          <LinkButton href={profileHref(author)} variant="primary">{t('See the artist’s works')}</LinkButton>
          <LinkButton href={`/projects/${work.id}#comments`} variant="secondary" icon={<MessageSquare size={16} />}>{t('Leave your thoughts')}</LinkButton>
        </div>
      </div>
      {next && (
        <Link href={`/projects/${next.id}/show${next.series ? `?series=${next.series}` : ''}`} className="lf-showp__next">
          {next.cover ? <img src={next.cover} alt="" loading="lazy" /> : <span className="lf-showp__nextblank" />}
          <span className="lf-showp__num">{t('Next work')}</span>
          <b>{next.title}<ArrowRight size={18} aria-hidden /></b>
        </Link>
      )}
      <Credit work={work} />
    </section>
  );
}
