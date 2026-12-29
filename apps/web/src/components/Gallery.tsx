import { useState, type ReactNode } from 'react';
import { ArrowRight, ArrowUpRight, ChevronRight, MapPin } from 'lucide-react';
import { CreatorAvatar } from '@/components/CreatorChip';
import { FoundingTag } from '@/components/FoundingBadge';
import Link from '@/components/Link';
import { useT } from '@/lib/i18n';
import { useSiteHost } from '@/lib/root';
import { flagOf } from '@api/lib/countries';
import { CREATOR_SPACE_LIMITS } from '@api/lib/creator-space-config';
import type { ExhibitionStatus, GalleryView, GalleryWork, SectionId } from '@api/lib/portfolio-content';
import type { Profile } from '@api/lib/queries/creators';
import { compact, profileHref } from '@api/lib/view';
import { Button, NativeSelect, Tag } from '@/ui';
import '@/styles/gallery.css';

// 작가 전시관 (A01). 공개 프로필과 편집 화면(A02)의 방문자 미리보기가 같은 것을 그린다.
// 휴대폰 모양은 화면 폭이 아니라 이 칸의 폭(container query)으로 정한다 — 미리보기의 '휴대폰'이 그대로 맞게

const STATUS: Record<ExhibitionStatus, { label: string; color: 'info' | 'success' | 'neutral' }> = {
  upcoming: { label: 'Upcoming', color: 'info' }, ongoing: { label: 'On now', color: 'success' }, ended: { label: 'Ended', color: 'neutral' },
};

export function Gallery({ p, view, actions, tab = 'home', postsHref, posts, children, ownerEmpty }: {
  p: Profile; view: GalleryView; actions: ReactNode; tab?: 'home' | 'posts';
  /** 게시물 탭 (미리보기에는 없다) */
  postsHref?: string; posts?: ReactNode;
  /** 구성 아래에 붙는 것 (컬렉션) */
  children?: ReactNode; ownerEmpty?: ReactNode;
}) {
  const t = useT(); const host = useSiteHost(); const base = profileHref(p);
  const home = postsHref ? (postsHref.includes('preview=draft') ? `${base}?preview=draft` : base) : base;
  const place = p.country ? new Intl.DisplayNames([t.locale], { type: 'region' }).of(p.country) : p.location;
  const on = (id: SectionId) => view.sections.includes(id);
  const worksTotal = view.works.length;
  const tabs = [
    { key: 'home', label: t.ctx('Home', 'gallery tab'), href: home },
    ...(on('works') && worksTotal ? [{ key: 'works', label: t('Works'), href: `${home}#gal-works`, count: worksTotal }] : []),
    ...(on('series') && view.series.length ? [{ key: 'series', label: t('Series'), href: `${home}#gal-series`, count: view.series.length }] : []),
    ...(on('exhibitions') && view.exhibitions.length ? [{ key: 'exhibitions', label: t('Exhibitions'), href: `${home}#gal-exhibitions`, count: view.exhibitions.length }] : []),
    ...(postsHref && p.posts > 0 ? [{ key: 'posts', label: t('Posts'), href: postsHref, count: p.posts }] : []),
  ];
  const sections: Record<SectionId, () => ReactNode> = {
    start: () => <Hero key="start" view={view} />,
    intro: () => (p.bio || view.philosophy || view.interests.length || p.links.length) ? <Intro key="intro" p={p} view={view} /> : null,
    featured: () => view.featured.length ? (
      <Section key="featured" id="gal-featured" title={t('Signature collection')} note={t('Picked by the creator')}>
        <ul className="lf-gal-pair">{view.featured.map((w) => <li key={w.id}><WorkTile w={w} square /></li>)}</ul>
      </Section>) : null,
    series: () => view.series.length ? (
      <Section key="series" id="gal-series" title={t('Series')} note={t('Works that are best seen together')}>
        <ul className="lf-gal-pair">{view.series.map((s) => (
          <li key={s.id}>
            <Link href={`${base}/series/${s.id}`} className="lf-gal-card">
              <span className="lf-gal-img" data-ratio="series">{s.coverUrl && <img src={s.coverUrl} alt="" loading="lazy" />}</span>
              <b className="lf-gal-card__title lf-gal-card__title--lg">{s.title}</b>
              <span className="lf-caption lf-clamp1">{[t('{n} pieces', { n: s.works }), s.intro].filter(Boolean).join(' · ')}</span>
              {s.thumbs.length > 1 && <span className="lf-gal-thumbs" aria-hidden>{s.thumbs.map((u, i) => <img key={i} src={u} alt="" loading="lazy" />)}</span>}
            </Link>
          </li>))}</ul>
      </Section>) : null,
    exhibitions: () => view.exhibitions.length ? (
      <Section key="exhibitions" id="gal-exhibitions" title={t('Exhibitions')} note={t('Records the creator added')}>
        <ul className="lf-gal-exh">{view.exhibitions.map((e) => {
          const body = <>
            <span className="lf-gal-exh__date">{e.startsOn ? e.startsOn.slice(0, 7).replace('-', '.') : ''}</span>
            <span className="lf-stack lf-gal-exh__main" style={{ gap: 2 }}><b>{e.title}</b><span className="lf-caption">{[e.venue, e.role, e.works ? t('{n} pieces', { n: e.works }) : ''].filter(Boolean).join(' · ')}</span></span>
            {e.status && <span className="lf-gal-exh__status"><Tag color={STATUS[e.status].color}>{t(STATUS[e.status].label)}</Tag></span>}
            {e.page && <ChevronRight size={16} aria-hidden />}
          </>;
          return <li key={e.id}>{e.page ? <Link href={`/exhibitions/${e.id}`} className="lf-gal-exh__row">{body}</Link> : <div className="lf-gal-exh__row">{body}</div>}</li>;
        })}</ul>
      </Section>) : null,
    works: () => worksTotal ? <Works key="works" works={view.works} /> : null,
  };
  return (
    <div className="lf-gal">
      <div className="lf-gal__inner">
        {p.cover && <div className="lf-gal-banner"><img src={p.cover.url} alt="" /></div>}
        <header className="lf-gal-head">
          <CreatorAvatar c={p} size="xl" />
          <div className="lf-stack lf-gal-head__name" style={{ gap: 4 }}>
            <div className="lf-row lf-row--wrap" style={{ gap: 10, alignItems: 'center' }}><h1 className="lf-title">{p.displayName}</h1>{p.founding && <FoundingTag />}</div>
            {view.tagline && <p className="lf-gal-tagline">{view.tagline}</p>}
            <div className="lf-caption lf-row lf-row--wrap" style={{ gap: 4 }}>
              {p.handle && <span>@{p.handle}</span>}
              {place && <span className="lf-row" style={{ gap: 4 }}>·{p.country ? <span aria-hidden>{flagOf(p.country)}</span> : <MapPin size={13} aria-hidden />}{place}</span>}
              <span>· {t('Followers')} {compact(p.followers)}</span>
              <span>· {t('Following')} {compact(p.followingCount)}</span>
            </div>
          </div>
          <div className="lf-gal-head__actions">{actions}</div>
        </header>
        {tabs.length > 1 && <nav className="ult-tab-list lf-urltabs lf-gal-tabs" aria-label={t('Profile sections')}>
          {tabs.map((x) => (
            <Link key={x.key} href={x.href} className="ult-tab" data-selected={x.key === tab || undefined} aria-current={x.key === tab ? 'page' : undefined} scroll={x.href.includes('#') ? undefined : false}>
              {x.label}{'count' in x && <span className="ult-badge">{t.num(x.count!)}</span>}
            </Link>))}
        </nav>}
        {tab === 'posts' ? <div className="lf-gal-posts">{posts}</div> : <>
          {view.sections.map((id) => sections[id]())}
          {!worksTotal && ownerEmpty}
          {children && <div className="lf-gal-extra">{children}</div>}
        </>}
        <footer className="lf-gal-foot lf-caption">{host}{base}</footer>
      </div>
    </div>
  );
}

function sent(userId: string, url: string) {
  try { void fetch('/api/events', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'external_link_clicked', target: { kind: 'profile', id: userId }, detail: url }) }).catch(() => undefined); } catch { /* 세지 못해도 간다 */ }
}

function Section({ id, title, note, children }: { id: string; title: string; note?: string; children: ReactNode }) {
  return (
    <section id={id} className="lf-gal-sec" aria-labelledby={`${id}-h`}>
      <div className="lf-stack" style={{ gap: 4 }}><h2 id={`${id}-h`} className="lf-h2">{title}</h2>{note && <p className="lf-caption">{note}</p>}</div>
      <div className="lf-gal-sec__body">{children}</div>
    </section>
  );
}

// 소개와 철학: 창작 철학은 큰 인용문, 아래에 소개 글 · 관심 주제와 링크 목록. 값이 없는 칸은 그리지 않는다
function Intro({ p, view }: { p: Profile; view: GalleryView }) {
  const t = useT();
  const about = !!(p.bio || view.interests.length);
  return (
    <Section id="gal-intro" title={t.ctx('About', 'gallery')}>
      <div className="lf-gal-intro">
        {view.philosophy && (
          <figure className="lf-gal-philosophy">
            <figcaption className="lf-caption">{t('Creative philosophy')}</figcaption>
            <blockquote className="lf-gal-quote" data-long={view.philosophy.length > CREATOR_SPACE_LIMITS.portfolio.quoteLong || undefined}>{view.philosophy}</blockquote>
          </figure>
        )}
        {(about || p.links.length > 0) && (
          <div className="lf-gal-intro__more">
            {about && <div className="lf-gal-intro__about">
              {p.bio && <p className="lf-gal-bio">{p.bio}</p>}
              {view.interests.length > 0 && <div className="lf-stack" style={{ gap: 12 }}>
                <span className="lf-caption" aria-hidden>{t('Topics of interest')}</span>
                <ul className="lf-gal-chips" aria-label={t('Topics of interest')}>{view.interests.map((i) => <li key={i}><Tag color="neutral" dot={false}>{i}</Tag></li>)}</ul>
              </div>}
            </div>}
            {p.links.length > 0 && <ul className="lf-gal-links">{p.links.map((l) => {
              const host = hostOf(l.url);
              return (
                <li key={l.url}>
                  <a href={l.url} rel="me noopener noreferrer nofollow ugc" target="_blank" onClick={() => sent(p.id, l.url)}>
                    <span className="lf-gal-links__text"><b>{l.label}</b>{host !== l.label && <span className="lf-caption">{host}</span>}</span>
                    <ArrowUpRight size={16} aria-hidden />
                  </a>
                </li>
              );
            })}</ul>}
          </div>
        )}
      </div>
    </Section>
  );
}

function hostOf(url: string) {
  try { return new URL(url).host.replace(/^www\./, ''); } catch { return url; }
}

function useMeta() {
  const t = useT();
  return (w: GalleryWork) => [w.year, w.category ? t(w.category) : ''].filter(Boolean).join(' · ');
}

function WorkTile({ w, square }: { w: GalleryWork; square?: boolean }) {
  const meta = useMeta();
  return (
    <Link href={`/projects/${w.id}`} className="lf-gal-card">
      <span className="lf-gal-img" data-ratio={square ? 'square' : 'work'}>{w.coverUrl && <img src={w.coverUrl} alt="" loading="lazy" />}</span>
      <b className="lf-gal-card__title">{w.title}</b>
      <span className="lf-caption">{meta(w)}</span>
    </Link>
  );
}

function Hero({ view }: { view: GalleryView }) {
  const t = useT(); const meta = useMeta();
  if (!view.hero) return null;
  const { work: w, scene } = view.hero;
  return (
    <section className="lf-gal-hero" aria-label={t('Signature work')}>
      <Link href={`/projects/${w.id}`} className="lf-gal-img" data-ratio="hero" aria-label={w.title}>{w.coverUrl && <img src={w.coverUrl} alt="" />}</Link>
      <div className="lf-gal-hero__row">
        <div className="lf-stack" style={{ gap: 6, minWidth: 0 }}>
          <span className="lf-caption">{t('Signature work')}</span>
          <h2 className="lf-gal-hero__title"><Link href={`/projects/${w.id}`}>{w.title}</Link></h2>
          {w.description && <p className="lf-gal-hero__desc">{w.description}</p>}
          <span className="lf-caption">{[meta(w), w.parts ? t.plural(w.parts, 'part') : ''].filter(Boolean).join(' · ')}</span>
        </div>
        {scene && (
          <div className="lf-panel lf-gal-start">
            <div className="lf-row" style={{ gap: 12, minWidth: 0 }}>
              {scene.imageUrl && <img className="lf-gal-start__img" src={scene.imageUrl} alt="" />}
              <div className="lf-stack" style={{ gap: 2, minWidth: 0 }}>
                <span className="lf-caption">{t('Where to start')}</span>
                <b>{scene.title}</b>
                <span className="lf-caption">{t('The first thing the creator wants you to see.')}</span>
              </div>
            </div>
            <Link href={`/projects/${w.id}?point=${encodeURIComponent(scene.id)}`} className="ult-button" data-variant="primary" data-size="md" data-full>
              <span className="ult-button__label">{t('Start here')}</span><span className="ult-button__icon" aria-hidden><ArrowRight size={16} /></span>
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}

function Works({ works }: { works: GalleryWork[] }) {
  const t = useT();
  const [topic, setTopic] = useState(''); const [year, setYear] = useState(''); const [all, setAll] = useState(false);
  const topics = [...new Set(works.map((w) => w.category).filter(Boolean))];
  const years = [...new Set(works.map((w) => w.year).filter((y): y is number => !!y))].sort((a, b) => b - a);
  const list = works.filter((w) => (!topic || w.category === topic) && (!year || String(w.year) === year));
  const first = CREATOR_SPACE_LIMITS.portfolio.firstWorks;
  const shown = all ? list : list.slice(0, first);
  // 작품이 적으면 거르기 없이 한 번에 보여 준다
  const filters = works.length > first;
  return (
    <section id="gal-works" className="lf-gal-works" aria-labelledby="gal-works-h">
      <div className="lf-gal-works__head">
        <h2 id="gal-works-h" className="lf-h2">{t('Every work {n}', { n: t.num(works.length) })}</h2>
        {filters && <div className="lf-gal-filters">
          {topics.length > 1 && <NativeSelect aria-label={t('Topic')} value={topic} onChange={(e) => setTopic(e.currentTarget.value)}><option value="">{t('All topics')}</option>{topics.map((c) => <option key={c} value={c}>{t(c)}</option>)}</NativeSelect>}
          {years.length > 1 && <NativeSelect aria-label={t('Year')} value={year} onChange={(e) => setYear(e.currentTarget.value)}><option value="">{t('All years')}</option>{years.map((y) => <option key={y} value={y}>{y}</option>)}</NativeSelect>}
        </div>}
      </div>
      {list.length ? <ul className="lf-gal-grid">{shown.map((w) => <li key={w.id}><WorkTile w={w} /></li>)}</ul> : <p className="lf-caption">{t('No works match these filters.')}</p>}
      {list.length > shown.length && <div className="lf-gal-more"><Button variant="secondary" onClick={() => setAll(true)}>{t('Show {n} more works', { n: list.length - shown.length })}</Button></div>}
    </section>
  );
}
