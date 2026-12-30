import { ChevronRight, ImageOff, SearchX, SlidersHorizontal, Check, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Button, Checkbox, Drawer, NativeSelect, Switch } from 'ultima-ds';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { MobileSearch } from '@/components/MobileSearch';
import { SaveButton } from '@/components/SocialButtons';
import { UrlTabs } from '@/components/UrlTabs';
import { EmptyState } from '@/ui';
import { exhibitionPeriod, STATUS_TEXT } from '@/lib/exhibition';
import { useT } from '@/lib/i18n';
import { usePathname, useRouter, useSearchParams } from '@/lib/navigation';
import { EXPLORE_TOPICS, PRODUCTION_METHODS, WORK_VIEWS, type WorkView } from '@api/lib/creator-space-config';
import type { SearchExhibition, SearchSeries } from '@api/lib/queries/search-creator';
import { profileHref, type ProjectCardData } from '@api/lib/view';
import type { load, SearchTab } from '@api/loaders/search';

// 검색 E02 (CREATOR_SPACE_ENABLED): 작품 · 작가 · 시리즈 · 전시 · 게시물. 거르는 조건은 모두 주소에 있어 작품을 보고 돌아와도 그대로다
type Data = Awaited<ReturnType<typeof load>>;
type ListParam = 'topic' | 'method' | 'view';
const LABELS: Record<SearchTab, [string, string?]> = { projects: ['Works'], creators: ['Artists'], series: ['Series'], exhibitions: ['Exhibitions', 'search'], posts: ['Posts'] };
const ORDER: SearchTab[] = ['projects', 'creators', 'series', 'exhibitions', 'posts'];
const GROUPS = [['topic', 'topics', 'Topics', EXPLORE_TOPICS], ['method', 'methods', 'Build method', PRODUCTION_METHODS], ['view', 'views', 'Ways to view', WORK_VIEWS]] as const;

function useFilters(data: Data) {
  const router = useRouter(); const path = usePathname(); const sp = useSearchParams(); const t = useT();
  const go = (n: URLSearchParams) => { n.set('tab', 'projects'); router.replace(`${path}?${n}`, { scroll: false }); };
  const set = (k: string, v: string | null) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); go(n); };
  const has = (k: ListParam, v: string) => (data.facets[`${k}s`] as string[]).includes(v);
  const toggle = (k: ListParam, v: string) => {
    const now = data.facets[`${k}s`] as string[];
    const next = now.includes(v) ? now.filter((x) => x !== v) : [...now, v];
    const n = new URLSearchParams(sp); if (k === 'view') n.delete('3d');
    if (next.length) n.set(k, next.join(',')); else n.delete(k);
    go(n);
  };
  const clear = () => { const n = new URLSearchParams(sp); for (const k of ['topic', 'method', 'view', '3d', 'category', 'buildable']) n.delete(k); go(n); };
  const label = (k: ListParam, l: string) => (k === 'view' ? t.ctx(l, 'view') : t(l));
  const category = sp.get('category') ?? ''; const buildable = sp.get('buildable') === '1'; const sort = sp.get('sort') ?? 'recommended';
  const applied = [
    ...GROUPS.flatMap(([k, , , list]) => list.filter(([v]) => has(k, v)).map(([v, l]) => ({ key: `${k}:${v}`, label: label(k, l), remove: () => toggle(k, v) }))),
    ...(category ? [{ key: 'category', label: t(category), remove: () => set('category', null) }] : []),
    ...(buildable ? [{ key: 'buildable', label: t('Buildable'), remove: () => set('buildable', null) }] : []),
  ];
  return { has, toggle, set, clear, label, category, buildable, sort, applied };
}
type Filters = ReturnType<typeof useFilters>;

function AppliedChips({ f }: { f: Filters }) {
  const t = useT();
  return <>{f.applied.map((a) => <Button key={a.key} variant="secondary" size="sm" trailingIcon={<X size={14} />} aria-label={t.ctx('Remove {name}', 'filter', { name: a.label })} onClick={a.remove}>{a.label}</Button>)}</>;
}

function CategoryAndBuildable({ f, cats }: { f: Filters; cats: string[] }) {
  const t = useT();
  return (
    <>
      <div className="lf-sf-group">
        <h2 className="lf-sf-group__title">{t('Category')}</h2>
        <NativeSelect aria-label={t('Category')} value={f.category} onChange={(e) => f.set('category', e.target.value)} style={{ width: '100%' }}>
          <option value="">{t('All categories')}</option>
          {cats.map((c) => <option key={c} value={c}>{t(c)}</option>)}
        </NativeSelect>
      </div>
      <label className="lf-sf-switch">
        <span><b>{t('Buildable')}</b><small>{t('Instructions and parts list included')}</small></span>
        <Switch checked={f.buildable} onChange={(e) => f.set('buildable', e.target.checked ? '1' : null)} aria-label={t('Buildable')} />
      </label>
    </>
  );
}

function Sidebar({ f, cats }: { f: Filters; cats: string[] }) {
  const t = useT();
  return (
    <aside className="lf-sf-side" aria-label={t.ctx('Filter', 'search')}>
      {GROUPS.map(([k, , title, list]) => (
        <fieldset key={k} className="lf-sf-group">
          <legend className="lf-sf-group__title">{t(title)}</legend>
          {list.map(([v, l]) => <Checkbox key={v} label={f.label(k, l)} checked={f.has(k, v)} onChange={() => f.toggle(k, v)} />)}
          {k === 'method' && <p className="lf-caption">{t('Works without a build method are left out when you choose one.')}</p>}
        </fieldset>
      ))}
      <CategoryAndBuildable f={f} cats={cats} />
    </aside>
  );
}

function Sheet({ f, cats, total, open, onClose }: { f: Filters; cats: string[]; total: number; open: boolean; onClose: () => void }) {
  const t = useT();
  return (
    <Drawer open={open} onOpenChange={(o) => { if (!o) onClose(); }} className="lf-sf-sheet" title={t.ctx('Filter', 'search')} closeLabel={t('Close')} dismissible
      footer={<><Button variant="secondary" onClick={f.clear}>{t('Reset')}</Button><Button variant="primary" className="lf-sf-sheet__show" onClick={onClose}>{t('Show {works}', { works: t.plural(total, 'work') })}</Button></>}>
      {GROUPS.map(([k, , title, list]) => (
        <div key={k} className="lf-sf-group" role="group" aria-label={t(title)}>
          <h3 className="lf-sf-group__title">{t(title)}</h3>
          <div className="lf-sf-pick">{list.map(([v, l]) => <Button key={v} variant="secondary" aria-pressed={f.has(k, v)} leadingIcon={f.has(k, v) ? <Check size={14} /> : undefined} onClick={() => f.toggle(k, v)}>{f.label(k, l)}</Button>)}</div>
          {k === 'method' && <p className="lf-caption">{t('Works without a build method are left out when you choose one.')}</p>}
        </div>
      ))}
      <CategoryAndBuildable f={f} cats={cats} />
    </Drawer>
  );
}

function WorkTile({ p, views }: { p: ProjectCardData; views: WorkView[] }) {
  const t = useT();
  const modes = WORK_VIEWS.filter(([v]) => views.includes(v)).map(([, l]) => t.ctx(l, 'view')).join(' · ');
  return (
    <article className="lf-sw">
      <Link href={`/projects/${p.id}`} className="lf-sw__link">
        <span className="lf-thumb">{p.cover && <img src={p.cover.url} alt="" loading="lazy" />}</span>
        <span className="lf-sw__title">{p.title}</span>
      </Link>
      <SaveButton kind="project" id={p.id} saved={p.saved} overlay />
      <div className="lf-sw__meta"><Link href={profileHref(p.owner)} className="lf-sw__by">{p.owner.displayName}</Link>{modes && <span>{modes}</span>}</div>
    </article>
  );
}

function Row({ href, kind, title, meta, cover }: { href: string; kind: string; title: string; meta: string; cover: string | null }) {
  return (
    <Link href={href} className="lf-sr">
      <span className="lf-sr__thumb">{cover ? <img src={cover} alt="" loading="lazy" /> : <ImageOff size={18} aria-hidden />}</span>
      <span className="lf-sr__text"><span className="lf-caption">{kind}</span><b>{title}</b><span className="lf-caption">{meta}</span></span>
      <ChevronRight size={18} aria-hidden />
    </Link>
  );
}

function SeriesRow({ s }: { s: SearchSeries }) {
  const t = useT();
  return <Row href={s.href} kind={t('Series')} title={s.title} cover={s.cover} meta={`${s.creator.displayName} · ${t.ctx('Works: {n}', 'search', { n: s.works })}`} />;
}

function ExhibitionRow({ e }: { e: SearchExhibition }) {
  const t = useT();
  const when = [exhibitionPeriod(t, e.startsOn, e.endsOn), e.status && t.ctx(STATUS_TEXT[e.status], 'exhibition')].filter(Boolean).join(' · ');
  return <Row href={e.href} kind={t('Exhibition')} title={e.title} cover={e.cover} meta={when || [e.creator.displayName, e.venue].filter(Boolean).join(' · ')} />;
}

function Works({ data, f }: { data: Data; f: Filters }) {
  const t = useT(); const [sheet, setSheet] = useState(false);
  const items = data.projects?.items ?? []; const total = data.projects?.total ?? 0;
  const cats = (data.cats ?? []).map((c) => c.name);
  const empty = items.length === 0 && f.applied.length > 0;
  const series = data.series?.[0]; const exhibition = data.exhibitions?.[0];
  return (
    <div className="lf-sf-body">
      <Sidebar f={f} cats={cats} />
      <Sheet f={f} cats={cats} total={total} open={sheet} onClose={() => setSheet(false)} />
      <section className="lf-sf-main">
        <div className="lf-sf-bar" data-empty={empty || undefined}>
          <span className="lf-sf-bar__open"><Button variant="secondary" leadingIcon={<SlidersHorizontal size={16} />} onClick={() => setSheet(true)} aria-haspopup="dialog">
            {f.applied.length ? t.ctx('Filter {n}', 'search', { n: f.applied.length }) : t.ctx('Filter', 'search')}
          </Button></span>
          <p className="lf-sf-bar__count" role="status">{t.plural(total, 'work')}</p>
          {f.applied.length > 0 && <div className="lf-sf-bar__chips"><AppliedChips f={f} /><Button variant="ghost" size="sm" onClick={f.clear}>{t.ctx('Remove all', 'search')}</Button></div>}
          <div className="lf-sf-bar__sort">
            <span className="lf-caption lf-hide-mobile">{t('Sort by')}</span>
            <NativeSelect aria-label={t('Sort')} value={f.sort} onChange={(e) => f.set('sort', e.target.value === 'recommended' ? null : e.target.value)} style={{ width: 160 }}>
              <option value="recommended">{t.ctx('Recommended', 'sort')}</option><option value="recent">{t.ctx('Recent', 'sort')}</option><option value="popular">{t.ctx('Popular', 'sort')}</option>
            </NativeSelect>
          </div>
        </div>

        {items.length > 0 && <div className="lf-grid lf-sf-grid">{items.map((p) => <WorkTile key={p.id} p={p} views={data.views[p.id] ?? []} />)}</div>}
        {empty && (
          <div className="lf-sf-none">
            <SearchX size={32} aria-hidden />
            <h2>{t('No works match these conditions')}</h2>
            <p className="lf-caption">{t('Take the conditions off one at a time.')}</p>
            <div className="lf-sf-none__chips"><AppliedChips f={f} /></div>
            <Button variant="primary" onClick={f.clear}>{t('Remove all conditions')}</Button>
            <LinkButton href="/explore">{t('Go to Explore')}</LinkButton>
          </div>
        )}
        {items.length === 0 && !empty && <EmptyState icon={<SearchX size={20} />} title={t('No works match “{q}”.', { q: data.q })} description={t('Try the other tabs.')} />}

        {!empty && (series || exhibition) && (
          <section className="lf-sf-also" aria-labelledby="lf-sf-also">
            <h2 id="lf-sf-also" className="lf-h2">{t('Found in series and exhibitions too')}</h2>
            <div className="lf-sf-rows">{series && <SeriesRow s={series} />}{exhibition && <ExhibitionRow e={exhibition} />}</div>
          </section>
        )}
      </section>
    </div>
  );
}

/** creatorsPanel · postsPanel: 지금 검색 화면의 창작자 · 게시물 목록 그대로 */
export function SpaceSearch({ data, creatorsPanel, postsPanel }: { data: Data; creatorsPanel: ReactNode; postsPanel: ReactNode }) {
  const t = useT(); const f = useFilters(data); const sp = useSearchParams();
  const { q, typed, tab } = data; const counts = data.counts!;
  const total = ORDER.reduce((n, k) => n + counts[k], 0);
  // 탭을 옮겨도 작품 탭에서 고른 조건은 남는다
  const href = (k: SearchTab) => { const n = new URLSearchParams(sp); n.set('q', q); n.set('tab', k); return `/search?${n}`; };
  return (
    <main className="lf-page lf-sf">
      <MobileSearch key={q} initial={q} />
      <div className="lf-search-head lf-sf-head">
        <h1 className="lf-title">{t('Results for “{q}”', { q })}</h1>
        <span className="lf-caption">{t.ctx('{n} in total', 'search', { n: total })}</span>
      </div>
      {typed && (
        <p className="lf-search-fixed" role="status">
          {t('Nothing matched “{typed}”, so these are results for “{q}”.', { typed, q })} <Link href={`/search?q=${encodeURIComponent(typed)}&exact=1`}>{t('Search for “{typed}” instead', { typed })}</Link>
        </p>
      )}
      <UrlTabs label={t('Result types')} current={tab} tabs={ORDER.map((k) => ({ key: k, label: LABELS[k][1] ? t.ctx(LABELS[k][0], LABELS[k][1]!) : t(LABELS[k][0]), href: href(k), count: counts[k] }))} />
      {tab === 'projects' && <Works data={data} f={f} />}
      {tab === 'creators' && creatorsPanel}
      {tab === 'posts' && postsPanel}
      {tab === 'series' && (data.series?.length
        ? <div className="lf-sf-rows">{data.series.map((s) => <SeriesRow key={s.id} s={s} />)}</div>
        : <EmptyState icon={<SearchX size={20} />} title={t('No series match “{q}”', { q })} description={t('Only public series and exhibition pages show up here.')} />)}
      {tab === 'exhibitions' && (data.exhibitions?.length
        ? <div className="lf-sf-rows">{data.exhibitions.map((e) => <ExhibitionRow key={e.id} e={e} />)}</div>
        : <EmptyState icon={<SearchX size={20} />} title={t('No exhibitions match “{q}”', { q })} description={t('Only public series and exhibition pages show up here.')} />)}
    </main>
  );
}
