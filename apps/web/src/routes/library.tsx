import { Bookmark, Boxes, ListChecks, MapPin } from 'lucide-react';
import { useLoaderData } from 'react-router';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { AddPart, ImportParts, InventoryTable } from '@/components/parts/PartsClient';
import { CollectionsStrip } from '@/components/Collections';
import { PostCard } from '@/components/PostCard';
import { ProjectCard } from '@/components/ProjectCard';
import { apiClientLoader, type Loaded } from '@/lib/api';
import { title } from '@/lib/meta';
import { usePathname, useRouter, useSearchParams } from '@/lib/navigation';
import { Alert, Button, Chip, EmptyState, NativeSelect, Progress, Tab, TabList, TabPanel, Tabs } from '@/ui';
import type { FeedPostData } from '@api/lib/view';
import { useT } from '@/lib/i18n';
import { wantedName } from '@/lib/wanted-name';
import type { load } from '@api/loaders/library';

export const clientLoader = apiClientLoader<typeof load>('library');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Library');
const TABS = [['projects', 'Works'], ['posts', 'Posts'], ['parts', 'My parts'], ['wanted', 'Wanted lists']] as const;
type Tab = (typeof TABS)[number][0];
type Data = Loaded<typeof load>;
type Parts = Extract<Data, { tab: 'parts' }>;
type WantedData = Extract<Data, { tab: 'wanted' }>;
type Saved = Extract<Data, { tab: 'projects' }>;

export default function LibraryPage() {
  const d = useLoaderData<typeof clientLoader>();
  const router = useRouter(); const t = useT();
  const tab = d.tab as Tab;
  const href = (k: Tab) => (k === 'projects' ? '/library' : `/library?tab=${k}`);
  return (
    <main className="lf-page">
      <div className="lf-libhead"><h1 className="lf-title">{t('Library')}</h1><span className="lf-caption">{t('Things you saved')}</span></div>
      <Tabs value={tab} defaultValue="projects" onValueChange={(k) => router.push(href(k as Tab), { scroll: false })} className="lf-libtabs">
        <TabList aria-label={t('Library')}>{TABS.map(([k, l]) => <Tab key={k} value={k} count={d.counts[k] || undefined}>{t(l)}</Tab>)}</TabList>
        {/* 탭 내용은 탭 패널 안에 (탭의 aria-controls가 가리키는 곳, 01-04) */}
        <TabPanel value={tab} className="lf-libpanel">
      {(tab === 'projects' || tab === 'posts') && (
        <p className="lf-libhint"><MapPin size={16} aria-hidden /><span><span className="lf-hide-mobile">{t('Looking for a 3D comment? Open it from its notification or a shared link — it takes you to the exact pin.')}</span><span className="lf-mobile-only">{t('3D comments open from their notification or a shared link.')}</span></span></p>
      )}
      {d.tab === 'projects' && <SavedProjects d={d} />}
      {d.tab === 'posts' && <SavedPosts posts={d.posts} userId={d.userId} />}
      {d.tab === 'parts' && <MyParts inv={d.inv} build={d.build} colors={d.colors} />}
      {d.tab === 'wanted' && <Wanted lists={d.lists} />}
        </TabPanel>
      </Tabs>
    </main>
  );
}

/** 저장한 프로젝트 거르기: 카테고리 · Buildable · 3D + 정렬. 상태는 주소에 */
function LibraryToolbar({ categories, sort }: { categories: string[]; sort: Saved['sort'] }) {
  const router = useRouter(); const path = usePathname(); const sp = useSearchParams();
  const set = (k: string, v: string | null) => { const n = new URLSearchParams(sp); if (!v) n.delete(k); else n.set(k, v); router.replace(`${path}?${n}`, { scroll: false }); };
  const has3d = sp.get('3d') === '1'; const buildable = sp.get('buildable') === '1'; const t = useT();
  return (
    <div className="lf-toolbar__row lf-libtools">
      <div className="lf-scroll-x">
        <NativeSelect aria-label={t('Category')} value={sp.get('category') ?? ''} onChange={(e) => set('category', e.target.value)} style={{ width: 170 }}>
          <option value="">{t('All categories')}</option>
          {categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </NativeSelect>
        <Chip selected={buildable} onClick={() => set('buildable', buildable ? null : '1')}>{t('Buildable')}</Chip>
        <Chip selected={has3d} onClick={() => set('3d', has3d ? null : '1')}>{t('3D available')}</Chip>
      </div>
      <NativeSelect aria-label={t('Sort')} value={sort} onChange={(e) => set('sort', e.target.value === 'saved' ? null : e.target.value)} style={{ width: 160 }}>
        <option value="saved">{t('Recently saved')}</option><option value="updated">{t('Recently updated')}</option><option value="title">{t.ctx('Title', 'sort')}</option>
      </NativeSelect>
    </div>
  );
}

function SavedProjects({ d }: { d: Saved }) {
  const router = useRouter(); const t = useT();
  if (!d.counts.projects) return <EmptyState icon={<Bookmark size={20} />} title={t('Nothing saved yet')} description={t('Tap the bookmark on any work to keep it here.')} actions={<LinkButton href="/explore?view=gallery" variant="primary">{t('Browse the gallery')}</LinkButton>} />;
  return (
    <div className="lf-stack" style={{ gap: 16 }}>
      <CollectionsStrip list={d.collections} mine />
      <LibraryToolbar categories={d.categories} sort={d.sort} />
      {d.projects.length ? <div className="lf-grid">{d.projects.map((p) => <ProjectCard key={p.id} p={p} />)}</div>
        : <EmptyState icon={<Bookmark size={20} />} title={t('No saved works match')} description={t('Remove a filter to see everything you saved.')} actions={<Button variant="primary" onClick={() => router.replace('/library', { scroll: false })}>{t('Clear filters')}</Button>} />}
    </div>
  );
}

function SavedPosts({ posts, userId }: { posts: FeedPostData[]; userId: string }) {
  const t = useT();
  return posts.length ? <div className="lf-feed-col" style={{ maxWidth: 720 }}>{posts.map((p) => <PostCard key={p.id} p={p} viewerId={userId} />)}</div>
    : <EmptyState icon={<Bookmark size={20} />} title={t('No saved posts')} description={t('Save posts to read them later.')} />;
}

function MyParts({ inv, build, colors }: Pick<Parts, 'inv' | 'build' | 'colors'>) {
  const t = useT();
  return (
    <div className="lf-stack" style={{ gap: 20 }}>
      {inv.checks > 0 && <Alert tone="warning" title={t.plural(inv.checks, 'line needs a check', 'lines need a check')}>{t('We couldn’t match them to one part for sure. Until you confirm them, they don’t count toward “Build this”.')}</Alert>}
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}>
        <div className="lf-stack" style={{ gap: 2 }}><h2 className="lf-h2">{t.plural(inv.pieces, 'piece')} · {t.plural(inv.kinds, 'kind')}</h2><p className="lf-caption">{t('Parts you own. Build this on any work compares its parts list with these.')}</p></div>
        <div className="lf-row" style={{ gap: 8 }}><LinkButton href="/parts" variant="ghost">{t('Find parts')}</LinkButton><AddPart colors={colors} /><ImportParts /></div>
      </div>
      <div className="lf-two-col">
        <div style={{ minWidth: 0 }}>{inv.rows.length ? <InventoryTable rows={inv.rows} />
          : <EmptyState icon={<Boxes size={20} />} title={t('No parts yet')} description={t('Import a BrickLink or Rebrickable list, add parts by hand, or use “I built this” on a work.')} />}</div>
        <aside className="lf-stack" style={{ gap: 16 }}>
          <section className="lf-panel lf-stack" style={{ gap: 14 }} aria-label={t('What you can build')}>
            <h2 className="lf-h2">{t('What you can build')}</h2>
            {build.length ? build.map((b) => (
              <Link key={b.id} href={`/projects/${b.id}?tab=parts`} className="lf-canbuild">
                <span className="lf-row lf-row--between"><span style={{ fontSize: 14, fontWeight: 500 }}>{b.title}</span><span className="lf-caption">{b.owned}%</span></span>
                <Progress value={b.owned} tone={b.owned === 100 ? 'success' : 'neutral'} label={t('{title}: pieces you own', { title: b.title })} />
                <span className="lf-caption">{b.missing ? t('{pieces} missing', { pieces: t.plural(b.missing, 'piece') }) : t('You have every piece')}</span>
              </Link>
            )) : <p className="lf-caption">{t('Save works with a 3D model to see how much of each you can build.')}</p>}
          </section>
          <section className="lf-panel lf-stack" style={{ gap: 8 }} aria-label={t('About matching')}>
            <h2 className="lf-h2">{t('How matching works')}</h2>
            <p className="lf-caption">{t('Parts use LDraw numbers and colours, the same as 3D models on Lefa. BrickLink numbers are matched through the LDraw library; anything we can’t match for sure is marked “Needs a check”.')}</p>
          </section>
        </aside>
      </div>
    </div>
  );
}

function Wanted({ lists }: { lists: WantedData['lists'] }) {
  const t = useT();
  if (!lists.length) return <EmptyState icon={<ListChecks size={20} />} title={t('No Wanted Lists yet')} description={t('Open a work’s Parts tab and choose “Save as Wanted List” to collect what you’re missing.')} actions={<LinkButton href="/library?tab=parts" variant="primary">{t('My parts')}</LinkButton>} />;
  return (
    <div className="lf-stack" style={{ gap: 12, maxWidth: 760 }}>
      {lists.map((l) => (
        <Link key={l.id} href={`/library/wanted/${l.id}`} className="lf-panel lf-row lf-row--between" style={{ gap: 16 }}>
          <span className="lf-stack" style={{ gap: 4, minWidth: 0 }}>
            <span style={{ fontWeight: 500 }}>{wantedName(t, l.name)}</span>
            <span className="lf-caption">{t.plural(l.kinds, 'kind')} · {t.plural(l.pieces, 'piece')}{l.received ? ` · ${t('{n} received', { n: t.num(l.received) })}` : ''} · {t('updated {ago}', { ago: t.ago(l.updatedAt) })}</span>
          </span>
          <span className="lf-caption">{l.received >= l.pieces ? t('Done') : t.ctx('Open', 'state')}</span>
        </Link>
      ))}
    </div>
  );
}
