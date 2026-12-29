import { ArrowRight, CalendarDays, ExternalLink, Presentation, Share2 } from 'lucide-react';
import { useState } from 'react';
import { useLoaderData, useRevalidator } from 'react-router';
import { Alert, Button } from 'ultima-ds';
import { CreatorAvatar } from '@/components/CreatorChip';
import { ShowMode } from '@/components/creator/ShowMode';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { shareLink } from '@/components/ShareButton';
import { apiLoader } from '@/lib/api.server';
import { dayText, exhibitionPeriod, roleText, STATUS_TEXT } from '@/lib/exhibition';
import { useT } from '@/lib/i18n';
import { originOf, share, title } from '@/lib/meta';
import { useToast } from '@/ui';
import { SERIES_SCREEN } from '@api/lib/creator-series-config';
import { profileHref } from '@api/lib/view';
import type { load } from '@api/loaders/exhibition';
import '@/styles/creator-series.css';

export const loader = apiLoader<typeof load>('exhibition');
type Data = Awaited<ReturnType<typeof load>>;

export const meta = ({ loaderData: d, matches }: { loaderData?: Data; matches: Parameters<typeof originOf>[0] }) => {
  if (!d) return title('Exhibition');
  const { e } = d; const name = `${e.title} · ${e.creator.displayName}`; const description = [e.venue, e.intro].filter(Boolean).join(' · ').slice(0, 160);
  if (e.visibility !== 'public' || e.mode !== 'page') return [...title(name, { description }), { name: 'robots', content: 'noindex' }];
  return [...title(name, { description }), ...share({ origin: originOf(matches), path: `/exhibitions/${e.id}`, title: name, description, image: e.photos[0] ?? e.works.find((w) => w.cover)?.cover?.url })];
};

// X01: 전시 소개 · 참여 작품 · 추천 관람 순서 · 작가 · 전시 모드. 주인이 열어도 방문자가 보는 것만 보인다
export default function ExhibitionPage() {
  const { e } = useLoaderData<typeof loader>();
  const t = useT(); const { toast } = useToast(); const revalidator = useRevalidator(); const [show, setShow] = useState(false);
  const home = profileHref(e.creator); const path = `/exhibitions/${e.id}`;
  const hero = e.photos[0] ?? e.works.find((w) => w.cover)?.cover?.url ?? null;
  const slides = e.works.flatMap((w) => (w.cover ? [{ id: w.id, title: w.title, imageUrl: w.cover.url, meta: [e.creator.displayName, w.year, w.note].filter(Boolean).join(' · ') }] : []));
  const period = exhibitionPeriod(t, e.startsOn, e.endsOn);
  return (
    <main className="lf-page lf-cs lf-ex">
      {e.mine && e.mode !== 'page' && <Alert tone="info" title={t('Record only')}>{t('Visitors have no page for this exhibition. It shows as one line in your exhibition history.')}</Alert>}
      {e.mine && e.mode === 'page' && e.visibility === 'private' && <Alert tone="info" title={t('Only you can see this exhibition')}>{t('This is how visitors will see it once you make it visible.')}</Alert>}
      <header className="lf-ex-head">
        <div className="lf-stack" style={{ gap: 10, minWidth: 0 }}>
          <div className="lf-row lf-row--wrap" style={{ gap: 8, alignItems: 'center' }}>
            {e.status && <span className="lf-ex-status" data-status={e.status}><CalendarDays size={14} aria-hidden />{t.ctx(STATUS_TEXT[e.status], 'exhibition')}</span>}
            <span className="lf-caption">{[e.creator.displayName, roleText(t, e.role)].filter(Boolean).join(' · ')}</span>
          </div>
          <h1>{e.title}</h1>
          {(period || e.venue) && <p className="lf-ex-when">{[period, e.venue].filter(Boolean).join(' · ')}</p>}
        </div>
        <div className="lf-ex-head__actions">
          <Button variant="secondary" leadingIcon={<Share2 size={16} />} onClick={() => shareLink(path, toast)}>{t('Share')}</Button>
          {slides.length > 0 && <Button variant="primary" leadingIcon={<Presentation size={16} />} onClick={() => setShow(true)}>{t('Exhibition mode')}</Button>}
        </div>
      </header>

      {e.closed ? (
        <section className="lf-panel lf-ex-closed">
          <h2 className="lf-cs-h2">{t('This exhibition has ended')}</h2>
          <p className="lf-caption">{e.endsOn ? t('It closed on {date}.', { date: dayText(t, e.endsOn) }) : null}</p>
        </section>
      ) : (
        <>
          {hero && <div className="lf-cs-hero lf-ex-hero"><img src={hero} alt="" /></div>}
          {e.intro && <p className="lf-cs-intro lf-ex-intro">{e.intro}</p>}
          {e.links.length > 0 && (
            <ul className="lf-ex-links">
              {e.links.map((l) => <li key={l.url}><a href={l.url} target="_blank" rel="noopener noreferrer nofollow ugc" className="ult-button" data-variant="secondary" data-size="md"><span className="ult-button__icon" aria-hidden><ExternalLink size={16} /></span><span className="ult-button__label">{l.label || new URL(l.url).hostname.replace(/^www\./, '')}</span></a></li>)}
            </ul>
          )}
          {e.photos.length > 1 && <ul className="lf-ex-photos" aria-label={t('Photos from the venue')}>{e.photos.slice(1).map((p) => <li key={p}><img src={p} alt="" loading="lazy" /></li>)}</ul>}
          <section className="lf-ex-works" aria-labelledby="ex-works">
            <h2 id="ex-works" className="lf-cs-h2">{t('Suggested viewing order · {n}', { n: t.plural(e.works.length, 'work') })}</h2>
            {!e.works.length && <p className="lf-caption">{t('No public works in this exhibition yet.')}</p>}
            <ol>
              {e.works.map((w, i) => (
                <li key={w.id}>
                  <Link href={`/projects/${w.id}`} className="lf-ex-work">
                    <span className="lf-ex-work__img">{w.cover && <img src={w.cover.url} alt="" loading="lazy" />}</span>
                    <span className="lf-cs-num">{String(i + 1).padStart(2, '0')}</span>
                    <b>{w.title}</b>
                  </Link>
                  {w.note && <p className="lf-caption">{w.note}</p>}
                </li>
              ))}
            </ol>
          </section>
        </>
      )}

      <footer className="lf-ex-foot">
        <div className="lf-row" style={{ gap: 12, minWidth: 0 }}>
          <CreatorAvatar c={e.creator} size="lg" />
          <span className="lf-stack" style={{ gap: 2, minWidth: 0 }}><b>{e.creator.displayName}</b>{e.creator.bio && <span className="lf-caption lf-clamp1">{e.creator.bio}</span>}</span>
        </div>
        <LinkButton href={home} trailing={<ArrowRight size={16} />}>{t('See the creator’s page')}</LinkButton>
      </footer>
      <p className="lf-caption">{t('The creator wrote this exhibition information.')}</p>
      {show && <ShowMode title={e.title} slides={slides} seconds={SERIES_SCREEN.slideSeconds} onClose={() => setShow(false)} onLap={() => revalidator.revalidate()} />}
    </main>
  );
}
