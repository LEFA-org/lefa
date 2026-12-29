import { ArrowRight, ChevronDown, Share2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useLoaderData } from 'react-router';
import { Alert, Button } from 'ultima-ds';
import { Crumbs } from '@/components/commerce/Bits';
import { workMeta } from '@/components/creator/OrderedWorks';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { shareLink } from '@/components/ShareButton';
import { apiLoader } from '@/lib/api.server';
import { useT } from '@/lib/i18n';
import { originOf, share, title } from '@/lib/meta';
import { useToast } from '@/ui';
import { SERIES_SCREEN } from '@api/lib/creator-series-config';
import { profileHref } from '@api/lib/view';
import type { load } from '@api/loaders/series';
import '@/styles/creator-series.css';

export const loader = apiLoader<typeof load>('series');
type Data = Awaited<ReturnType<typeof load>>;

export const meta = ({ loaderData: d, matches }: { loaderData?: Data; matches: Parameters<typeof originOf>[0] }) => {
  if (!d) return title('Series');
  const { s } = d; const name = `${s.title} · ${s.creator.displayName}`; const description = s.intro.slice(0, 160);
  // 링크 공개 · 비공개는 색인하지 않는다
  if (s.visibility !== 'public') return [...title(name, { description }), { name: 'robots', content: 'noindex' }];
  return [...title(name, { description }), ...share({ origin: originOf(matches), path: `${profileHref(s.creator)}/series/${s.id}`, title: name, description, image: s.coverUrl })];
};

// A03: 시리즈 소개 · 세계관 · 작가가 정한 순서. 주인이 열어도 방문자가 보는 작품만 보인다
export default function SeriesPage() {
  const { s } = useLoaderData<typeof loader>();
  const t = useT(); const { toast } = useToast(); const [all, setAll] = useState(false);
  const home = profileHref(s.creator); const path = `${home}/series/${s.id}`;
  const workHref = (id: string) => `/projects/${id}?series=${s.id}`;
  const world = s.world.split('\n').map((p) => p.trim()).filter(Boolean);
  const rest = s.works.length - SERIES_SCREEN.phoneWorks;
  return (
    <main className="lf-page lf-cs">
      <Crumbs items={[[t('Creators'), '/creators'], [s.creator.displayName, home], [s.title]]} />
      {s.mine && s.visibility === 'private' && <Alert tone="info" title={t('Only you can see this series')}>{t('This is how visitors will see it once you make it visible.')}</Alert>}
      {s.coverUrl && <div className="lf-cs-hero"><img src={s.coverUrl} alt="" /></div>}
      <header className="lf-cs-head">
        <div className="lf-cs-head__text">
          <p className="lf-caption">{t('Series')} · {t.plural(s.works.length, 'work')}</p>
          <h1>{s.title}</h1>
          {s.intro && <p className="lf-cs-intro">{s.intro}</p>}
        </div>
        <div className="lf-cs-head__actions">
          {s.works[0] && <LinkButton href={workHref(s.works[0].id)} variant="primary" trailing={<ArrowRight size={16} />}>{t('Start with the first work')}</LinkButton>}
          <Button variant="secondary" leadingIcon={<Share2 size={16} />} onClick={() => shareLink(path, toast)}>{t('Share series')}</Button>
        </div>
      </header>

      {(world.length > 0 || s.characters.length > 0 || s.timeline.length > 0) && (
        <section className="lf-cs-world" aria-labelledby="cs-world">
          <h2 id="cs-world" className="lf-cs-h2">{t('World')}</h2>
          <div className="lf-cs-world__body">
            {world.map((p, i) => <p key={i} className={i === 0 && world.length > 1 ? 'lf-cs-lead' : 'lf-cs-intro'}>{p}</p>)}
            <div className="lf-cs-world__cols">
              {s.characters.length > 0 && (
                <Fold title={t('Characters')} count={t.ctx('{n} characters', 'series', { n: s.characters.length })}>
                  {s.characters.map((c, i) => <li key={i}><b>{c.name}</b>{c.description && <span className="lf-caption">{c.description}</span>}</li>)}
                </Fold>
              )}
              {s.timeline.length > 0 && (
                <Fold title={t('Timeline in the story')} count={t('{n} entries', { n: s.timeline.length })} note={t('Not the dates it was built.')}>
                  {s.timeline.map((e, i) => (
                    <li key={i} className="lf-cs-event"><span className="lf-caption">{e.when}</span><span><b>{e.title}</b>{e.description && <span className="lf-caption">{e.description}</span>}</span></li>
                  ))}
                </Fold>
              )}
            </div>
          </div>
        </section>
      )}

      <section className="lf-cs-order" aria-labelledby="cs-order">
        <h2 id="cs-order" className="lf-cs-h2">{t('In the creator’s order')}</h2>
        {!s.works.length && <p className="lf-caption">{t('No public works in this series yet.')}</p>}
        <ol data-all={all || undefined}>
          {s.works.map((w, i) => (
            <li key={w.id} className="lf-cs-item" data-more={i >= SERIES_SCREEN.phoneWorks || undefined}>
              <Link href={workHref(w.id)} className="lf-cs-item__img" tabIndex={-1} aria-hidden>{w.cover && <img src={w.cover.url} alt="" loading="lazy" />}</Link>
              <div className="lf-cs-item__text">
                <span className="lf-cs-num">{String(i + 1).padStart(2, '0')}</span>
                <h3>{w.title}</h3>
                <span className="lf-caption">{workMeta(t, w)}</span>
                {w.note && <p className="lf-cs-intro">{w.note}</p>}
                <LinkButton href={workHref(w.id)} size="sm" trailing={<ArrowRight size={14} />}>{t('See the work')}</LinkButton>
              </div>
            </li>
          ))}
        </ol>
        {rest > 0 && !all && <div className="lf-cs-morebtn"><Button variant="secondary" fullWidth onClick={() => setAll(true)}>{t('See the other {n}', { n: rest })}</Button></div>}
      </section>
    </main>
  );
}

/** 등장인물 · 연표: 휴대폰에서는 접어 두고 눌러서 편다 */
function Fold({ title: heading, count, note, children }: { title: string; count: string; note?: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="lf-cs-fold" data-open={open || undefined}>
      <h3 className="lf-cs-fold__title lf-caption">{heading}{note && <> · {note}</>}</h3>
      <button type="button" className="lf-cs-fold__btn" aria-expanded={open} onClick={() => setOpen(!open)}><b>{heading}</b><span className="lf-caption">{count}</span><ChevronDown size={18} aria-hidden /></button>
      {note && <p className="lf-cs-fold__note lf-caption">{note}</p>}
      <ul>{children}</ul>
    </div>
  );
}
