import { BarChart3, ChevronRight, Compass, Download, Eye, FileText, FolderOpen, Layers, MapPin, MousePointerClick, RefreshCw, Share2, UserRound, Globe, Link2, Search, CircleHelp, Copy, CircleX } from 'lucide-react';
import type { ReactNode } from 'react';
import { isRouteErrorResponse, useLoaderData, useNavigation, useRouteError } from 'react-router';
import { Button, EmptyState, NativeSelect, SegmentedControl, Skeleton, useToast } from 'ultima-ds';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { shareLink } from '@/components/ShareButton';
import { BarList, ClickNote, DayChart, Delta, HowWeCount, InfoBox, Kpi, Meter, SaleStatus, TagLink, day, pct, useCountryName, type BarRow, type Pair } from '@/components/studio/Analytics';
import { InvitesTab } from '@/components/studio/Invites';
import { UrlTabs } from '@/components/UrlTabs';
import { apiClientLoader } from '@/lib/api';
import { studioTitle } from '@/lib/meta';
import { usePathname, useRouter, useSearchParams } from '@/lib/navigation';
import { useT, type T } from '@/lib/i18n';
import { profileHref } from '@api/lib/view';
import type { load } from '@api/loaders/studio-stats';

export const clientLoader = apiClientLoader<typeof load>('studio-stats');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('Analytics');

type Data = Awaited<ReturnType<typeof load>>;
type Sources = NonNullable<Data['overview']>['sources'];
type Countries = NonNullable<Data['countries']>;
type Item = NonNullable<Data['overview']>['items'][number];
type LinkRowT = NonNullable<Data['links']>['links'][number];

const TABS = [['overview', 'Overview'], ['works', 'Works'], ['sources', 'Sources'], ['links', 'Link clicks'], ['countries', 'Countries'], ['parts', 'Parts'], ['invites', 'Invites']] as const;

/** 지금 주소에서 몇 개만 바꾼 주소 (기간 · 견줌은 탭을 옮겨도 그대로) */
function useHref() {
  const sp = useSearchParams(); const path = usePathname();
  return (change: Record<string, string | null>) => {
    const q = new URLSearchParams(sp);
    for (const [k, v] of Object.entries(change)) { if (v === null) q.delete(k); else q.set(k, v); }
    const s = q.toString(); return s ? `${path}?${s}` : path;
  };
}

/**
 * Studio › Analytics (S3 · Figma AN01 ~ AN09 · ANM01, 주소는 예전 Stats 그대로 /studio/stats):
 * 기간(7 · 30 · 90일, UTC)과 앞 기간 견줌, 탭은 ?tab= (Overview · Works › 작품 하나 · Sources · Link clicks · Countries · Parts · Invites — Invites는 기간 없이 전체).
 * 숫자는 주인만 보고, 적은 나라 · 사이트 · 초대 링크는 서버가 이미 묶어서 보낸다 (lib/analytics · lib/invites). Export report는 지금 탭 · 기간의 CSV (ANL-08)
 */
export default function Analytics() {
  const d = useLoaderData<typeof clientLoader>();
  const t = useT(); const router = useRouter(); const href = useHref(); const nav = useNavigation();
  const p = d.period; const days = p.days;
  const loading = nav.state === 'loading' && nav.location.pathname === '/studio/stats';
  const setDays = (v: string) => router.replace(href({ days: v === '30' ? null : v }), { scroll: false });
  const setCompare = (v: string) => router.replace(href({ compare: v === 'on' ? null : 'off' }), { scroll: false });
  const tabs = TABS.map(([key, label]) => ({ key, label: t(label), href: href({ tab: key === 'overview' ? null : key, work: null }) }));
  const w = d.work; const all = d.tab === 'invites';
  // 보고서 CSV: 지금 주소의 검색어 그대로 (탭 · 기간 · 견줌 · 작품) — 서버가 같은 로더로 만든다
  const exportHref = `/api/analytics/export${(() => { const q = href({}); const i = q.indexOf('?'); return i < 0 ? '' : q.slice(i); })()}`;
  return (
    <div className="lf-an" aria-busy={loading || undefined}>
      {w && (
        <nav aria-label={t('Breadcrumb')} className="lf-row lf-caption lf-an-crumbs">
          <Link href={href({ tab: null, work: null })}>{t('Analytics')}</Link><ChevronRight size={14} aria-hidden />
          <Link href={href({ work: null })}>{t('Works')}</Link><ChevronRight size={14} aria-hidden />
          <span aria-current="page" className="lf-clamp1">{w.work.title}</span>
        </nav>
      )}
      <header className="lf-an-head">
        <div className="lf-stack" style={{ gap: 4 }}>
          <h1 className="lf-title">{w ? w.work.title : t('Analytics')}</h1>
          <p className="lf-an-sub">{w ? `${workLine(t, w.work)} ${t('Only you can see these numbers.')}` : t('How people found your work on Lefa. Only you can see these numbers.')}</p>
        </div>
        <div className="lf-an-controls">
          {!all && <>
            <SegmentedControl aria-label={t('Period')} value={String(days)} onValueChange={setDays} options={[7, 30, 90].map((n) => ({ value: String(n), label: t('{n} days', { n }) }))} />
            <NativeSelect aria-label={t('Compare')} value={d.compare ? 'on' : 'off'} onChange={(e) => setCompare(e.target.value)} className="lf-an-compare">
              <option value="on">{t('Compare: previous {n} days', { n: days })}</option>
              <option value="off">{t('No comparison')}</option>
            </NativeSelect>
          </>}
          <a className="ult-button lf-an-export" data-variant="secondary" data-size="md" href={exportHref} download aria-label={t('Export report')} aria-describedby="lf-an-export-what">
            <span className="ult-button__icon" aria-hidden><Download size={16} /></span><span className="ult-button__label">{t('Export report')}</span>
          </a>
          <span id="lf-an-export-what" className="lf-visually-hidden">{all ? t('Downloads your invite links as a CSV file. As on this page, numbers under 5 aren’t shown.') : t('Downloads this tab as a CSV file for the period you picked. As on this page, days start at midnight UTC and very small numbers are combined.')}</span>
        </div>
      </header>
      {all ? (
        <p className="lf-caption lf-an-dates">{d.invites?.since ? t('All time · since you made your first invite link on {date}', { date: t.date(d.invites.since, { month: 'short', day: 'numeric', timeZone: 'UTC' }) }) : t('All time')}</p>
      ) : (
        <p className="lf-caption lf-an-dates">
          {day(t, p.from)} – {day(t, p.to, true)}
          {d.compare && <> · {t('compared with {from} – {to}', { from: day(t, p.prevFrom), to: day(t, p.prevTo) })}</>}
          {' · '}{t('days start at midnight UTC')}
        </p>
      )}
      <div className="lf-an-tabs"><UrlTabs tabs={tabs} current={d.tab} label={t('Analytics sections')} /></div>
      {loading ? <Loading /> : <Body d={d} />}
    </div>
  );
}

function workLine(t: T, w: { status: string; visibility: string; publishedAt: string | null }) {
  const vis = w.status !== 'published' ? t('Draft') : w.visibility === 'public' ? t('Public') : w.visibility === 'unlisted' ? t('Link-only') : t('Private');
  return `${t('Work')} · ${vis}${w.publishedAt ? ` · ${t('published {date}', { date: t.date(w.publishedAt, { month: 'short', day: 'numeric', timeZone: 'UTC' }) })}` : ''}.`;
}

function Body({ d }: { d: Data }) {
  if (d.work) return <WorkDetail d={d} w={d.work} />;
  if (d.overview) return <Overview d={d} o={d.overview} />;
  if (d.works) return <Works d={d} />;
  if (d.sources) return <SourcesTab d={d} />;
  if (d.links) return <LinksTab d={d} />;
  if (d.countries) return <CountriesTab d={d} c={d.countries} />;
  if (d.parts) return <PartsTab d={d} />;
  if (d.invites) return <InvitesTab v={d.invites} />;
  return null;
}

/** AN08 Loading: 숫자 카드 · 차트 자리 */
function Loading() {
  const t = useT();
  return (
    <div className="lf-stack" style={{ gap: 16 }} role="status" aria-label={t('Loading your numbers')}>
      <div className="lf-an-kpis">{[0, 1, 2, 3].map((i) => <div key={i} className="lf-panel lf-stack" style={{ gap: 10 }}><Skeleton width="40%" /><Skeleton width="60%" height={28} /><Skeleton width="80%" /></div>)}</div>
      <div className="lf-panel"><Skeleton shape="rect" width="100%" height={180} /></div>
    </div>
  );
}

const cmp = (d: Data, x: Pair, long = false, first?: string | null) => (d.compare ? <Delta n={x.n} prev={x.prev} days={d.period.days} long={long} first={first} /> : null);

/** 아무것도 없을 때: 공개한 것이 없으면 AN09, 있으면 AN08 "Nothing yet in this period" */
function Empty({ d, published }: { d: Data; published: boolean }) {
  const t = useT(); const href = useHref(); const { toast } = useToast();
  if (!published) {
    const profile = profileHref({ handle: d.handle, id: d.viewerId });
    return (
      <div className="lf-panel lf-an-empty">
        <EmptyState icon={<BarChart3 size={20} />} title={<h2 className="lf-an-empty__h">{t('Your numbers start when you publish')}</h2>}
          description={t('Publish a work or share your profile. Views, sources, link clicks and parts exports show up here as they happen — only you see them.')}
          actions={<><LinkButton href="/studio/projects" variant="primary">{t('Go to Works')}</LinkButton><Button variant="secondary" leadingIcon={<Copy size={16} />} onClick={() => void shareLink(profile, toast, t('Link copied')).catch(() => undefined)}>{t('Copy profile link')}</Button></>} />
      </div>
    );
  }
  return (
    <div className="lf-panel lf-an-empty">
      <EmptyState icon={<BarChart3 size={20} />} title={<h2 className="lf-an-empty__h">{t('Nothing yet in this period')}</h2>} description={t('When people open, share or click links on your published work, it shows up here.')}
        actions={d.period.days < 90 ? <LinkButton href={href({ days: '90' })} variant="secondary">{t('See the last 90 days')}</LinkButton> : undefined} />
    </div>
  );
}

// ── Overview (AN01 · ANM01) ──
function Overview({ d, o }: { d: Data; o: NonNullable<Data['overview']> }) {
  const t = useT(); const href = useHref(); const name = useCountryName();
  const k = o.kpis; const days = d.period.days;
  const nothing = k.views.n + k.linkClicks.n + k.shares.n + k.partsExports.n === 0;
  return (
    <div className="lf-stack" style={{ gap: 24 }}>
      <div className="lf-an-kpis">
        <Kpi label={t('Views')} icon={<Eye size={14} />} value={k.views.n} delta={cmp(d, k.views, true, o.firstView)} />
        <Kpi label={t('Link clicks')} icon={<MousePointerClick size={14} />} value={k.linkClicks.n} delta={cmp(d, k.linkClicks, true)} note={t('People who left Lefa through your links. Not sales.')} />
        <Kpi label={t('Shares')} icon={<Share2 size={14} />} value={k.shares.n} delta={cmp(d, k.shares, true)} />
        <Kpi label={t('Parts list exports')} icon={<Download size={14} />} value={k.partsExports.n} delta={cmp(d, k.partsExports, true)} note={t('Wanted List and CSV downloads by visitors')} />
      </div>
      {o.legacy && <InfoBox title={t('We changed how views are counted')}>{t('For these days, the old way counted {old} views of your works and posts, and the new way counts {now}. The new way started {date} and also counts profile visits, so the two differ for a while.', { old: t.num(o.legacy.legacy), now: t.num(o.legacy.current), date: o.legacy.since ? day(t, o.legacy.since, true) : '—' })}</InfoBox>}
      {nothing ? <Empty d={d} published={o.published} /> : <>
        <DayChart title={t('Views by day')} series={o.series} compare={d.compare} days={days} unit={t('Views')} />
        <div className="lf-an-two">
          <section className="lf-panel lf-an-card" aria-labelledby="lf-an-src">
            <PanelHead id="lf-an-src" title={t('Where visitors came from')} sub={t('Visits to your works, posts and profile, by source')} more={<Link href={href({ tab: 'sources' })}>{t.ctx('All sources', 'analytics')}</Link>} />
            <SourceBars s={o.sources} top={5} />
          </section>
          <section className="lf-panel lf-an-card" aria-labelledby="lf-an-ctr">
            <PanelHead id="lf-an-ctr" title={t('Countries')} sub={t('Worked out from the visitor’s internet connection. Country only.')} more={<Link href={href({ tab: 'countries' })}>{t('All countries')}</Link>} />
            <CountryBars c={o.countries} name={name} />
          </section>
        </div>
        <section className="lf-stack" style={{ gap: 12 }} aria-labelledby="lf-an-react">
          <h2 id="lf-an-react" className="lf-an-h2">{t('Reactions')}</h2>
          <div className="lf-an-kpis lf-an-kpis--small">
            {([['saves', 'Saves'], ['likes', 'Likes'], ['comments', 'Comments'], ['followers', 'New followers']] as const).map(([key, label]) => <Kpi key={key} label={t(label)} value={o.reactions[key].n} delta={cmp(d, o.reactions[key])} />)}
          </div>
        </section>
        {o.items.length > 0 && (
          <section className="lf-stack" style={{ gap: 12 }} aria-labelledby="lf-an-items">
            <div className="lf-row lf-row--between"><h2 id="lf-an-items" className="lf-an-h2">{t('Works and posts')}</h2><Link className="lf-caption" href={href({ tab: 'works' })}>{t('All works')}</Link></div>
            <ItemsTable d={d} items={o.items} withPosts />
          </section>
        )}
      </>}
      <p className="lf-caption lf-an-mnote">{t('Link clicks are people leaving Lefa through your links — not sales.')}</p>
      <HowWeCount short />
    </div>
  );
}

function PanelHead({ id, title, sub, more }: { id: string; title: string; sub?: string; more?: ReactNode }) {
  return (
    <div className="lf-an-panelhead">
      <div className="lf-stack" style={{ gap: 2 }}><h2 id={id} className="lf-an-h2">{title}</h2>{sub && <span className="lf-caption">{sub}</span>}</div>
      {more && <span className="lf-caption lf-an-more">{more}</span>}
    </div>
  );
}

/** 유입처 이름: direct · 사이트 · utm_source */
const SOURCE_NAMES: Record<string, string> = { lefa: 'From Lefa', invite: 'Invite links', instagram: 'Instagram', google: 'Google', youtube: 'YouTube', reddit: 'Reddit', x: 'X', facebook: 'Facebook', rebrickable: 'Rebrickable', pinterest: 'Pinterest' };
const sourceName = (t: T, key: string) => (key === 'direct' ? t('Direct') : SOURCE_NAMES[key] ? t(SOURCE_NAMES[key]) : key);

function SourceBars({ s, top }: { s: Sources; top: number }) {
  const t = useT();
  const named: BarRow[] = [{ key: 'direct', label: t('Direct'), n: s.direct.n }, ...s.rows.map((r) => ({ key: r.key, label: sourceName(t, r.key), n: r.n }))].filter((r) => r.n > 0).sort((a, b) => b.n - a.n);
  const shown = named.slice(0, top); const rest = named.slice(top);
  const otherN = rest.reduce((x, r) => x + r.n, 0) + (s.grouped?.n ?? 0); const otherCount = rest.length + (s.grouped?.count ?? 0);
  const rows: BarRow[] = [...shown, ...(otherN > 0 ? [{ key: '__other', label: t('Other sites · {n}', { n: otherCount }), n: otherN }] : [])];
  return (
    <div className="lf-stack" style={{ gap: 12 }}>
      {rows.length > 0 ? <BarList rows={rows} total={s.total} share label={t('Sources')} /> : <p className="lf-caption">{t('No visits from a known source in this period.')}</p>}
      {s.hidden && <p className="lf-caption">{t('Some visits aren’t shown. Too few came from those sites to show, even added together.')}</p>}
      {s.unknown.n > 0 && <div className="lf-an-apart"><BarList rows={[{ key: 'unknown', label: t('Unknown source'), n: s.unknown.n, muted: true, note: t('The visit said where it came from, but we couldn’t read it. It’s counted apart from Direct.') }]} total={s.total} share label={t('Unknown source')} /></div>}
    </div>
  );
}

function CountryBars({ c, name }: { c: Countries; name: (code: string) => string }) {
  const t = useT();
  if (!c.available && c.total > 0) return <CountriesUnavailable />;
  const shown = c.rows.slice(0, 5); const rest = c.rows.slice(5);
  const otherN = rest.reduce((x, r) => x + r.n, 0) + (c.grouped?.n ?? 0); const otherCount = rest.length + (c.grouped?.count ?? 0);
  const rows: BarRow[] = [...shown.map((r) => ({ key: r.key, label: name(r.key), n: r.n })),
    ...(otherN > 0 ? [{ key: '__other', label: t('Other countries · {n}', { n: otherCount }), n: otherN, muted: true, note: c.grouped ? t('Includes {n} countries with fewer than 5 visits each, added together.', { n: c.grouped.count }) : undefined }] : [])];
  return (
    <div className="lf-stack" style={{ gap: 12 }}>
      {rows.length > 0 ? <BarList rows={rows} total={c.total} label={t('Countries')} /> : <p className="lf-caption">{t('Too few visits to show countries yet.')}</p>}
      {c.hidden && <p className="lf-caption">{t('Some visits aren’t shown. Too few came from those countries to show, even added together.')}</p>}
      {c.notKnown.n > 0 && <div className="lf-an-apart"><BarList rows={[{ key: 'unknown', label: t('Not known'), n: c.notKnown.n, muted: true, note: t('We couldn’t tell which country this visit came from.') }]} total={c.total} label={t('Not known')} /></div>}
    </div>
  );
}

function CountriesUnavailable() {
  const t = useT();
  return <InfoBox title={t('Countries aren’t available yet')}>{t('Lefa can’t tell where visits come from yet. Countries will show once it can. Your other numbers aren’t affected.')}</InfoBox>;
}

/** 작품 · 게시물 표 (AN01 아래 · Works 탭) */
function ItemsTable({ d, items, withPosts }: { d: Data; items: Item[]; withPosts?: boolean }) {
  const t = useT(); const href = useHref();
  return (
    <div className="lf-panel lf-an-tablewrap">
      <table className="lf-an-table">
        <caption className="lf-visually-hidden">{withPosts ? t('Works and posts') : t('Works')}</caption>
        <thead><tr>
          <th scope="col">{withPosts ? t('Work or post') : t('Work')}</th><th scope="col">{t('Views')}</th>{d.compare && <th scope="col">{t('vs before')}</th>}
          <th scope="col">{t('Link clicks')}</th><th scope="col">{t('Shares')}</th><th scope="col">{t('Parts exports')}</th><th scope="col">{t('Saves')}</th>
        </tr></thead>
        <tbody>
          {items.map((it) => (
            <tr key={`${it.kind}:${it.id}`}>
              <th scope="row">
                <span className="lf-an-work">
                  <span className="lf-an-thumb">{it.thumb && <img src={it.thumb} alt="" loading="lazy" />}</span>
                  <span className="lf-stack" style={{ gap: 0, minWidth: 0 }}>
                    {it.kind === 'project' ? <Link href={href({ tab: 'works', work: it.id })} className="lf-clamp1">{it.title}</Link> : <Link href={`/posts/${it.id}`} className="lf-clamp1">{it.title || t('Post')}</Link>}
                    <span className="lf-caption">{it.kind === 'project' ? t('Work') : t('Post')}</span>
                  </span>
                </span>
              </th>
              <td>{t.num(it.views.n)}</td>{d.compare && <td><Delta n={it.views.n} prev={it.views.prev} days={d.period.days} /></td>}
              <td>{t.num(it.linkClicks)}</td><td>{t.num(it.shares)}</td><td>{it.kind === 'post' ? '—' : t.num(it.partsExports)}</td><td>{t.num(it.saves)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ── Works (목록 → AN02 작품 하나) ──
function Works({ d }: { d: Data }) {
  const w = d.works!;
  return (
    <div className="lf-stack" style={{ gap: 24 }}>
      {w.items.length ? <ItemsTable d={d} items={w.items} /> : <Empty d={d} published={w.published} />}
      <HowWeCount />
    </div>
  );
}

function WorkDetail({ d, w }: { d: Data; w: NonNullable<Data['work']> }) {
  const t = useT(); const k = w.kpis;
  const shareLabel: Record<string, string> = { 'copy-link': t('Copied the link'), native: t('Shared from their device'), card: t('Downloaded the share card') };
  return (
    <div className="lf-stack" style={{ gap: 24 }}>
      <div className="lf-an-kpis lf-an-kpis--five">
        <Kpi label={t('Views')} icon={<Eye size={14} />} value={k.views.n} delta={cmp(d, k.views, true, w.firstView)} />
        <Kpi label={t('Link clicks')} icon={<MousePointerClick size={14} />} value={k.linkClicks.n} delta={cmp(d, k.linkClicks, true)} note={t('Not sales — see below')} />
        <Kpi label={t('Shares')} icon={<Share2 size={14} />} value={k.shares.n} delta={cmp(d, k.shares, true)} />
        <Kpi label={t('Parts list opened')} icon={<Eye size={14} />} value={k.partsOpened.n} delta={cmp(d, k.partsOpened, true)} />
        <Kpi label={t('Parts list exports')} icon={<Download size={14} />} value={k.partsExports.n} delta={cmp(d, k.partsExports, true)} />
      </div>
      <DayChart title={t('Views by day')} series={w.series} compare={d.compare} days={d.period.days} unit={t('Views')} />
      <div className="lf-an-split">
        <div className="lf-stack" style={{ gap: 16 }}>
          <section className="lf-panel lf-an-card" aria-labelledby="lf-an-wlinks">
            <PanelHead id="lf-an-wlinks" title={t('Links on this work')} sub={t('From the Elsewhere links on the work page')} />
            <ClickNote />
            {w.links.length ? <LinkTable d={d} rows={w.links} /> : <p className="lf-caption">{t('This work has no links yet. Add them in Work › Links.')}</p>}
          </section>
          <section className="lf-panel lf-an-card" aria-labelledby="lf-an-wparts">
            <PanelHead id="lf-an-wparts" title={t('Parts list')} sub={t('What visitors did on the Parts tab of this work')}
              more={<Link href={`/studio/projects/${w.work.id}?tab=parts`}>{t('Check parts')}</Link>} />
            <dl className="lf-an-facts">
              <div><dt>{t('Opened the list')}</dt><dd>{t.num(k.partsOpened.n)}</dd></div>
              <div><dt>{t('Wanted List (XML)')}</dt><dd>{t.num(k.partsXml.n)}</dd></div>
              <div><dt>{t('CSV')}</dt><dd>{t.num(k.partsCsv.n)}</dd></div>
              {w.check && <div><dt>{t('Lines that need a check')}</dt><dd>{t('{n} of {total}', { n: t.num(w.check.need), total: t.num(w.check.total) })}</dd></div>}
            </dl>
            {w.check && w.check.need > 0 && <p className="lf-caption">{t('Visitors see these lines as “Unconfirmed”. Check them so the list is easier to buy from.')}</p>}
            <p className="lf-caption">{t('An export isn’t a purchase. Visitors take the list to BrickLink or another store; Lefa can’t see what they buy.')}</p>
          </section>
        </div>
        <div className="lf-stack" style={{ gap: 16 }}>
          <section className="lf-panel lf-an-card" aria-labelledby="lf-an-wshares">
            <PanelHead id="lf-an-wshares" title={t('Shares by method')} sub={t('How people shared it')} />
            {w.shares.length ? <BarList rows={w.shares.map((s) => ({ key: s.method, label: shareLabel[s.method] ?? s.method, n: s.n }))} total={0} label={t('Shares by method')} /> : <p className="lf-caption">{t('No shares in this period.')}</p>}
          </section>
          <section className="lf-panel lf-an-card" aria-labelledby="lf-an-wsrc">
            <PanelHead id="lf-an-wsrc" title={t('Top sources')} />
            <SourceBars s={w.sources} top={4} />
          </section>
        </div>
      </div>
      <HowWeCount />
    </div>
  );
}

/** 링크마다 누른 수 (AN02 · AN04) */
function LinkTable({ d, rows, withOn }: { d: Data; rows: LinkRowT[]; withOn?: boolean }) {
  const t = useT(); const href = useHref();
  return (
    <div className="lf-an-tablewrap">
      <table className="lf-an-table">
        <caption className="lf-visually-hidden">{t('Clicks by link')}</caption>
        <thead><tr>
          <th scope="col">{t('Link')}</th>{withOn && <th scope="col">{t('On')}</th>}<th scope="col">{t('Sale status')}</th>
          <th scope="col">{t('Clicks')}</th>{d.compare && <th scope="col">{t('vs before')}</th>}<th scope="col">{t('All time')}</th>
        </tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <th scope="row"><span className="lf-stack" style={{ gap: 0 }}><span>{r.status === 'removed' ? t('Removed link') : r.label}</span>{r.host && <span className="lf-caption">{r.host}</span>}</span></th>
              {withOn && <td className="lf-an-left">{r.on.kind === 'profile' ? t('Your profile') : r.on.title ? <Link href={href({ tab: 'works', work: r.on.id })}>{r.on.title}</Link> : '—'}</td>}
              <td className="lf-an-left"><SaleStatus status={r.status} /></td>
              <td>{t.num(r.n)}</td>{d.compare && <td><Delta n={r.n} prev={r.prev} days={d.period.days} /></td>}
              <td>{r.allTime === null ? '—' : t.num(r.allTime)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ── Sources (AN03) ──
const SOURCE_ICON: Record<string, ReactNode> = { direct: <Link2 size={16} />, google: <Search size={16} />, lefa: <Compass size={16} /> };
function SourcesTab({ d }: { d: Data }) {
  const t = useT(); const s = d.sources!.sources; const c = d.sources!.campaigns;
  const max = Math.max(1, s.direct.n, ...s.rows.map((r) => r.n), s.grouped?.n ?? 0);
  const rows = [
    ...(s.direct.n > 0 ? [{ key: 'direct', name: t('Direct'), sub: t('Typed in, a bookmark, or an app that hides the source'), n: s.direct.n, prev: s.direct.prev as number | null, icon: SOURCE_ICON.direct }] : []),
    ...s.rows.map((r) => ({ key: r.key, name: sourceName(t, r.key), sub: r.key === 'lefa' ? t('Explore, search, feeds and other pages on Lefa') : undefined, n: r.n, prev: r.prev, icon: SOURCE_ICON[r.key] ?? <Globe size={16} /> })),
  ].sort((a, b) => b.n - a.n);
  const profileUrl = typeof location === 'undefined' ? '' : new URL(profileHref({ handle: d.handle, id: d.viewerId }), location.origin).toString();
  return (
    <div className="lf-stack" style={{ gap: 24 }}>
      <div className="lf-an-split lf-an-split--side">
        <div className="lf-stack" style={{ gap: 16 }}>
          <section className="lf-panel lf-an-card lf-an-flush" aria-labelledby="lf-an-sources">
            <PanelHead id="lf-an-sources" title={t('Sources')} sub={t('The site or tag each visit to your works, posts and profile came from')} more={t.plural(s.total, 'visit')} />
            {rows.length || s.grouped ? (
              <BreakdownTable d={d} head={t.ctx('Source', 'analytics')} total={s.total} max={max} rows={[
                ...rows.map((r) => ({ key: r.key, name: r.name, sub: r.sub, icon: r.icon, n: r.n, prev: r.prev })),
                ...(s.grouped ? [{ key: '__group', name: t('{n} more sites, combined', { n: s.grouped.count }), sub: t('Each had fewer than 5 visits, so they’re shown together.'), icon: <Layers size={16} />, n: s.grouped.n, prev: undefined, muted: true }] : []),
              ]} />
            ) : <p className="lf-caption lf-an-pad">{t('No visits from a known source in this period.')}</p>}
            {s.hidden && <p className="lf-caption lf-an-pad">{t('Some visits aren’t shown. Too few came from those sites to show, even added together.')}</p>}
          </section>
          <section className="lf-panel lf-an-card" aria-labelledby="lf-an-unknown">
            <PanelHead id="lf-an-unknown" title={t('Unknown source')} sub={t('Counted apart from Direct visits')} more={<b className="lf-an-big">{t.num(s.unknown.n)} · {pct(s.unknown.n, s.total)}</b>} />
            <BreakdownTable d={d} head={t.ctx('Source', 'analytics')} total={s.total} max={max} rows={[{ key: 'unknown', name: t('Unknown source'), icon: <CircleHelp size={16} />, n: s.unknown.n, prev: s.unknown.prev, muted: true }]} />
            <p className="lf-caption">{t('Direct: the visit didn’t say where it came from. The person typed the address, used a bookmark, or came from an app that hides it.')}<br />{t('Unknown: the visit said where it came from, but we couldn’t read it (the address was broken or hidden). We count these apart so Direct stays accurate.')}</p>
          </section>
          <section className="lf-panel lf-an-card" aria-labelledby="lf-an-camp">
            <PanelHead id="lf-an-camp" title={t('Campaigns')} sub={t('From the campaign tags you add to your links (utm_campaign, utm_medium)')} />
            <div className="lf-an-tablewrap">
              <table className="lf-an-table">
                <caption className="lf-visually-hidden">{t('Campaigns')}</caption>
                <thead><tr><th scope="col">{t('Campaign')}</th><th scope="col" className="lf-an-left">{t('Source · medium')}</th><th scope="col">{t('Visits')}</th>{d.compare && <th scope="col">{t('vs before')}</th>}</tr></thead>
                <tbody>
                  {c.rows.map((r) => <tr key={`${r.campaign}|${r.source}|${r.medium}`}><th scope="row">{r.campaign}</th><td className="lf-an-left">{[r.source ?? t('unknown'), r.medium].filter(Boolean).join(' · ')}</td><td>{t.num(r.n)}</td>{d.compare && <td><Delta n={r.n} prev={r.prev} days={d.period.days} /></td>}</tr>)}
                  {c.grouped && <tr><th scope="row">{t('{n} more campaigns, combined', { n: c.grouped.count })}</th><td className="lf-an-left">{t('fewer than 5 visits each')}</td><td>{t.num(c.grouped.n)}</td>{d.compare && <td>—</td>}</tr>}
                  <tr><th scope="row" className="lf-an-dim">{t('No campaign tag')}</th><td className="lf-an-left">{t('all other visits')}</td><td>{t.num(c.untagged.n)}</td>{d.compare && <td><Delta n={c.untagged.n} prev={c.untagged.prev} days={d.period.days} /></td>}</tr>
                </tbody>
              </table>
            </div>
          </section>
        </div>
        <aside className="lf-stack" style={{ gap: 16 }} aria-label={t('About sources')}>
          {profileUrl && <TagLink profileUrl={profileUrl} />}
          <div className="lf-panel lf-an-card"><InfoBox title={t('Only the site name')}>{t('For a visit from another site we keep its name (like reddit.com) — never the page address or search words.')}</InfoBox></div>
        </aside>
      </div>
      <HowWeCount extra={t('Sources with fewer than 5 visits are combined into one line.')} />
    </div>
  );
}

type BRow = { key: string; name: string; sub?: string; icon: ReactNode; n: number; prev: number | null | undefined; muted?: boolean };
/** 이름 · 막대 · 방문 · 몫 · 견줌 표 (AN03 · AN05). prev가 undefined면 견줄 수 없는 줄(묶음) */
function BreakdownTable({ d, head, rows, total, max }: { d: Data; head: string; rows: BRow[]; total: number; max: number }) {
  const t = useT();
  return (
    <div className="lf-an-tablewrap">
      <table className="lf-an-table lf-an-table--bars">
        <caption className="lf-visually-hidden">{head}</caption>
        <thead><tr><th scope="col">{head}</th><th scope="col" className="lf-an-barcol"><span className="lf-visually-hidden">{t('Bar')}</span></th><th scope="col">{t('Visits')}</th><th scope="col">{t.ctx('Share', 'portion')}</th>{d.compare && <th scope="col">{t('vs before')}</th>}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} data-muted={r.muted || undefined}>
              <th scope="row"><span className="lf-an-src"><span className="lf-an-src__icon" aria-hidden>{r.icon}</span><span className="lf-stack" style={{ gap: 0 }}><span>{r.name}</span>{r.sub && <span className="lf-caption">{r.sub}</span>}</span></span></th>
              <td className="lf-an-barcol"><Meter value={r.n} max={max} muted={r.muted} /></td>
              <td>{t.num(r.n)}</td><td>{pct(r.n, total)}</td>
              {d.compare && <td>{r.prev === undefined ? '—' : <Delta n={r.n} prev={r.prev} days={d.period.days} />}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ── Link clicks (AN04) ──
function LinksTab({ d }: { d: Data }) {
  const t = useT(); const l = d.links!; const k = l.kpis; const days = d.period.days;
  const per100 = (clicks: number, views: number) => (views ? Math.round((clicks / views) * 1000) / 10 : 0);
  return (
    <div className="lf-stack" style={{ gap: 24 }}>
      <ClickNote long />
      <div className="lf-an-kpis">
        <Kpi label={t('Link clicks')} icon={<MousePointerClick size={14} />} value={k.linkClicks.n} delta={cmp(d, k.linkClicks, true, null)} />
        <Kpi label={t('From work pages')} icon={<FolderOpen size={14} />} value={k.linkClicksWork.n} delta={cmp(d, k.linkClicksWork, true)} />
        <Kpi label={t('From your profile')} icon={<UserRound size={14} />} value={k.linkClicksProfile.n} delta={cmp(d, k.linkClicksProfile, true)} />
        <div className="lf-panel lf-an-kpi">
          <span className="lf-an-kpi__label">{t('Clicks per 100 views')}<span aria-hidden className="lf-an-kpi__icon"><BarChart3 size={14} /></span></span>
          <b className="lf-an-kpi__num">{t.num(per100(k.linkClicks.n, k.views.n))}</b>
          {d.compare && <span className="lf-an-delta">{k.views.prev ? t('Was {n} in the {days} days before', { n: t.num(per100(k.linkClicks.prev, k.views.prev)), days }) : t('Nothing to compare yet')}</span>}
        </div>
      </div>
      {k.linkClicks.n + k.linkClicks.prev === 0 && l.links.every((x) => !x.allTime) ? <Empty d={d} published /> : <>
        <DayChart title={t('Clicks by day')} series={l.series} compare={d.compare} days={days} unit={t('Clicks')} />
        <section className="lf-stack" style={{ gap: 12 }} aria-labelledby="lf-an-bylink">
          <h2 id="lf-an-bylink" className="lf-an-h2">{t('By link')}</h2>
          <div className="lf-panel lf-an-flush">{l.links.length ? <LinkTable d={d} rows={l.links} withOn /> : <p className="lf-caption lf-an-pad">{t('No links yet. Add them to a work in Work › Links or to your profile in Portfolio.')}</p>}</div>
        </section>
      </>}
      <section className="lf-panel lf-an-card" aria-labelledby="lf-an-whatclick">
        <h2 id="lf-an-whatclick" className="lf-an-h2">{t('What counts as a click')}</h2>
        <div className="lf-an-three">
          <p className="lf-caption"><b>{t('Every press counts.')}</b> {t('The same person clicking twice counts twice, so clicks can be more than people.')}</p>
          <p className="lf-caption"><b>{t('Not you, not bots.')}</b> {t('Your own clicks and known bots aren’t counted. Bursts of more than 120 a minute from one place aren’t counted either.')}</p>
          <p className="lf-caption"><b>{t('Sale status is yours.')}</b> {t('Free · Paid · Not for sale is what you set in Work › Links. Lefa doesn’t check prices or take payment.')}</p>
        </div>
      </section>
      <HowWeCount />
    </div>
  );
}

// ── Countries (AN05) ──
function CountriesTab({ d, c }: { d: Data; c: Countries }) {
  const t = useT(); const name = useCountryName();
  const max = Math.max(1, ...c.rows.map((r) => r.n), c.grouped?.n ?? 0, c.notKnown.n);
  return (
    <div className="lf-stack" style={{ gap: 24 }}>
      <div className="lf-an-split lf-an-split--side">
        <section className="lf-panel lf-an-card lf-an-flush" aria-labelledby="lf-an-countries">
          <PanelHead id="lf-an-countries" title={t('Countries')} sub={t('Which countries visits to your works, posts and profile came from')} more={t.plural(c.total, 'visit')} />
          {!c.available && c.total > 0 ? <div className="lf-an-pad"><CountriesUnavailable /></div> : c.total === 0 ? <p className="lf-caption lf-an-pad">{t('No visits in this period.')}</p> : (
            <BreakdownTable d={d} head={t('Country')} total={c.total} max={max} rows={[
              ...c.rows.map((r) => ({ key: r.key, name: name(r.key), icon: <MapPin size={16} />, n: r.n, prev: r.prev })),
              ...(c.grouped ? [{ key: '__group', name: t('{n} countries, combined', { n: c.grouped.count }), sub: t('Fewer than 5 visits each, so shown only combined'), icon: <Layers size={16} />, n: c.grouped.n, prev: undefined, muted: true }] : []),
              ...(c.notKnown.n ? [{ key: '__unknown', name: t('Not known'), sub: t('We couldn’t tell which country these visits came from'), icon: <CircleHelp size={16} />, n: c.notKnown.n, prev: undefined, muted: true }] : []),
            ]} />
          )}
          {c.hidden && <p className="lf-caption lf-an-pad">{t('Some visits aren’t shown. Too few came from those countries to show, even added together.')}</p>}
        </section>
        <aside className="lf-stack" style={{ gap: 16 }} aria-label={t('About countries')}>
          <section className="lf-panel lf-an-card" aria-labelledby="lf-an-small">
            <h2 id="lf-an-small" className="lf-an-h2">{t('Small numbers are combined')}</h2>
            <p className="lf-caption">{t('A country with fewer than 5 visits in the period is never shown on its own, so no one can be identified, not even by you. Those countries are added together into one line.')}</p>
            <div className="lf-an-inset"><span className="lf-row lf-row--between"><span>{t('Fewer than 5 visits each, combined')}</span><b>{c.grouped ? t.num(c.grouped.n) : '—'}</b></span><span className="lf-caption">{t('If that combined line is still under 5, it’s left out of the list and the totals.')}</span></div>
          </section>
          <div className="lf-panel lf-an-card"><InfoBox title={t('Country only, no IP')}>{t('We work out the country from the visitor’s internet connection and keep only a two-letter code, like KR. Lefa never stores IP addresses or cities.')}</InfoBox></div>
          {d.compare && <div className="lf-panel lf-an-card"><InfoBox title={t('Changes compare with the {n} days before', { n: d.period.days })}>{t('“New” means the country had too few visits to show in the previous period.')}</InfoBox></div>}
        </aside>
      </div>
      <HowWeCount />
    </div>
  );
}

// ── Parts (AN06) ──
function PartsTab({ d }: { d: Data }) {
  const t = useT(); const p = d.parts!; const k = p.kpis;
  return (
    <div className="lf-stack" style={{ gap: 24 }}>
      <div className="lf-an-kpis">
        <Kpi label={t('Parts list opened')} icon={<Eye size={14} />} value={k.partsOpened.n} delta={cmp(d, k.partsOpened, true)} />
        <Kpi label={t('Exports')} icon={<Download size={14} />} value={k.partsExports.n} delta={cmp(d, k.partsExports, true)} />
        <Kpi label={t('Wanted List (XML)')} icon={<FileText size={14} />} value={k.partsXml.n} delta={cmp(d, k.partsXml, true)} />
        <Kpi label={t('CSV')} icon={<FileText size={14} />} value={k.partsCsv.n} delta={cmp(d, k.partsCsv, true)} />
      </div>
      <div className="lf-an-split lf-an-split--side">
        <section className="lf-panel lf-an-card" aria-labelledby="lf-an-pwork">
          <PanelHead id="lf-an-pwork" title={t('By work')} sub={t('Only works whose parts list visitors can see')} />
          {p.works.length ? (
            <div className="lf-an-tablewrap">
              <table className="lf-an-table">
                <caption className="lf-visually-hidden">{t('Parts by work')}</caption>
                <thead><tr><th scope="col">{t('Work')}</th><th scope="col">{t('Opened')}</th><th scope="col">{t('XML')}</th><th scope="col">{t('CSV')}</th>{d.compare && <th scope="col">{t('Exports vs before')}</th>}</tr></thead>
                <tbody>{p.works.map((w) => (
                  <tr key={w.id}>
                    <th scope="row"><span className="lf-an-work"><span className="lf-an-thumb">{w.thumb && <img src={w.thumb} alt="" loading="lazy" />}</span><Link href={`/studio/projects/${w.id}?tab=parts`} className="lf-clamp1">{w.title}</Link></span></th>
                    <td>{t.num(w.opened)}</td><td>{t.num(w.xml)}</td><td>{t.num(w.csv)}</td>{d.compare && <td><Delta n={w.exports.n} prev={w.exports.prev} days={d.period.days} /></td>}
                  </tr>
                ))}</tbody>
              </table>
            </div>
          ) : <p className="lf-caption">{t('No public work has a parts list yet.')}</p>}
        </section>
        <aside className="lf-stack" style={{ gap: 16 }} aria-label={t('About parts exports')}>
          <section className="lf-panel lf-an-card" aria-labelledby="lf-an-pcheck">
            <PanelHead id="lf-an-pcheck" title={t('Make the list easier to buy from')} sub={t('Lines you haven’t checked show as “Unconfirmed” to visitors')} />
            {p.toCheck.length ? (
              <ul className="lf-an-checklist">{p.toCheck.map((w) => (
                <li key={w.id}><Link href={`/studio/projects/${w.id}?tab=parts`} className="lf-clamp1">{w.title}</Link><span className="lf-caption">{t('{n} of {total} lines need a check', { n: t.num(w.need), total: t.num(w.total) })}</span></li>
              ))}</ul>
            ) : <p className="lf-caption">{t('Every line on your public parts lists is checked.')}</p>}
          </section>
          <div className="lf-panel lf-an-card"><InfoBox title={t('An export isn’t a purchase')}>{t('Visitors take the list to BrickLink or another store. Lefa doesn’t sell parts and can’t see what they buy.')}</InfoBox></div>
        </aside>
      </div>
      <HowWeCount extra={t('Exports you make yourself aren’t counted.')} />
    </div>
  );
}

/** AN08 Couldn't load: 화면 데이터를 읽지 못했을 때 (남의 · 없는 작품은 404) */
export function ErrorBoundary() {
  const e = useRouteError(); const t = useT(); const router = useRouter();
  if (isRouteErrorResponse(e) && e.status === 404) {
    return <div className="lf-an"><EmptyState icon={<BarChart3 size={20} />} title={<h2 className="lf-an-empty__h">{t('This work isn’t yours, or it was deleted.')}</h2>} actions={<LinkButton href="/studio/stats?tab=works" variant="secondary">{t('Back to Analytics')}</LinkButton>} /></div>;
  }
  return (
    <div className="lf-an">
      <h1 className="lf-title">{t('Analytics')}</h1>
      <div className="lf-an-error" role="alert">
        <CircleX size={18} aria-hidden />
        <div><b>{t('Couldn’t load your numbers')}</b><p>{t('Your numbers are safe and still being counted. Try again in a moment.')}</p></div>
      </div>
      <div><Button variant="secondary" leadingIcon={<RefreshCw size={16} />} onClick={() => router.refresh()}>{t('Try again')}</Button></div>
    </div>
  );
}
