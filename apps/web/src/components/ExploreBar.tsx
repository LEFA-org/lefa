import { LayoutGrid, Rows3, SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import { usePathname, useRouter, useSearchParams } from '@/lib/navigation';
import { Button, Chip, IconButton, NativeSelect, Popover, Switch } from '@/ui';
import { useT } from '@/lib/i18n';
import { LinkButton } from './LinkButton';
import { EXPLORE_TOPICS, PRODUCTION_METHODS } from '@api/lib/creator-space-config';

export type ExploreView = 'feed' | 'gallery';
export type ExploreTab = 'for-you' | 'following' | 'trending' | 'latest';
const TABS: [ExploreTab, string][] = [['for-you', 'For you'], ['following', 'Following'], ['trending', 'Trending']];
// 창작자 공간 (E01): 최신 탭이 있고, 거르기 단추는 보기 전환 옆으로 간다
const SPACE_TABS: [ExploreTab, string][] = [TABS[0]!, TABS[1]!, ['latest', 'Latest'], TABS[2]!];

export function ExploreBar({ view, tab, left, categories, space }: { view: ExploreView; tab: ExploreTab; left?: React.ReactNode; categories?: string[]; space?: boolean }) {
  const sp = useSearchParams(); const t = useT();
  // 탭을 바꿔도 거르기는 남긴다
  const tabHref = (v: ExploreTab) => { const n = new URLSearchParams(sp); n.delete('view'); n.delete('page'); if (v === 'for-you') n.delete('tab'); else n.set('tab', v); const q = n.toString(); return `/explore${q ? `?${q}` : ''}`; };
  // 피드 ↔ 갤러리를 오가도 거르기 · 탭은 남긴다. 분류 · 3D는 양쪽에서 뜻이 같고, 한쪽에만 있는 것(글 종류 · 정렬)은 다른 쪽에서 무시됐다가 돌아오면 다시 쓴다
  const viewHref = (view: ExploreView) => { const n = new URLSearchParams(sp); n.delete('page'); if (view === 'gallery') n.set('view', view); else n.delete('view'); const q = n.toString(); return `/explore${q ? `?${q}` : ''}`; };
  const viewNav = (
    <nav className="lf-tabs lf-viewnav" aria-label={t('View')} style={space ? undefined : { marginLeft: 'auto' }}>
      <LinkButton href={viewHref('feed')} variant={view === 'feed' ? 'soft' : 'ghost'} size="lg" icon={<Rows3 size={16} />} aria-label={t('Feed')} aria-current={view === 'feed' ? 'page' : undefined}>{t('Feed')}</LinkButton>
      <LinkButton href={viewHref('gallery')} variant={view === 'gallery' ? 'soft' : 'ghost'} size="lg" icon={<LayoutGrid size={16} />} aria-label={t('Gallery')} aria-current={view === 'gallery' ? 'page' : undefined}>{t('Gallery')}</LinkButton>
    </nav>
  );
  return (
    <div className="lf-explore-bar">
      {view === 'feed' ? (
        <div className="lf-row" style={{ gap: 4 }}>
          {!space && <FeedFilter categories={categories ?? []} />}
          <nav className="lf-tabs" aria-label={t('Feed')}>
            {(space ? SPACE_TABS : TABS).map(([v, l]) => <LinkButton key={v} href={tabHref(v)} variant={tab === v ? 'soft' : 'ghost'} size="lg" aria-current={tab === v ? 'page' : undefined}>{t(l)}</LinkButton>)}
          </nav>
        </div>
      ) : left}
      {space ? <div className="lf-ex-barend"><FeedFilter categories={categories ?? []} space gallery={view === 'gallery'} />{viewNav}</div> : viewNav}
    </div>
  );
}

const KINDS = [['', 'All posts'], ['progress', 'Progress'], ['showcase', 'Showcase'], ['general', 'General']] as const;

/** 거르기 단추 하나: 주제 · 제작 방식(창작자 공간), 글 종류 · 3D가 붙은 글 · 분류(피드). 갤러리의 3D · 분류는 아래 도구 줄에 있다. 상태는 URL에 */
function FeedFilter({ categories, space, gallery }: { categories: string[]; space?: boolean; gallery?: boolean }) {
  const router = useRouter(); const path = usePathname(); const sp = useSearchParams();
  const [open, setOpen] = useState(false); const t = useT();
  const kind = sp.get('kind') ?? ''; const has3d = sp.get('3d') === '1'; const category = sp.get('category') ?? '';
  const topic = space ? sp.get('topic') ?? '' : ''; const made = space ? sp.get('made') ?? '' : '';
  const count = (topic ? 1 : 0) + (made ? 1 : 0) + (gallery ? 0 : (kind ? 1 : 0) + (has3d ? 1 : 0) + (category ? 1 : 0));
  const set = (k: string, v: string | null) => { const n = new URLSearchParams(sp); n.delete('page'); if (!v) n.delete(k); else n.set(k, v); router.replace(`${path}?${n}`, { scroll: false }); };
  const clear = () => { const n = new URLSearchParams(sp); for (const k of gallery ? ['topic', 'made', 'page'] : ['topic', 'made', 'kind', '3d', 'category', 'page']) n.delete(k); router.replace(`${path}${n.size ? `?${n}` : ''}`, { scroll: false }); setOpen(false); };
  const group = (key: 'topic' | 'made', label: string, value: string, all: string, options: readonly (readonly [string, string])[]) => (
    <div className="lf-stack" style={{ gap: 8 }} role="group" aria-label={t(label)}>
      <span className="lf-caption" style={{ fontWeight: 500 }}>{t(label)}</span>
      <div className="lf-row lf-row--wrap" style={{ gap: 6 }}>{[['', all] as const, ...options].map(([v, l]) => <Chip key={v} selected={value === v} onClick={() => set(key, v || null)}>{t(l)}</Chip>)}</div>
    </div>
  );
  return (
    <span className="lf-feedfilter">
    <Popover open={open} onOpenChange={setOpen} width={space ? 360 : 300} aria-label={gallery ? t('Filter') : t('Filter the feed')} placement={space ? 'bottom-end' : 'bottom-start'}
      trigger={<IconButton variant="ghost" size="lg" aria-label={count ? t('Filter, {n} on', { n: count }) : t('Filter')} icon={<SlidersHorizontal size={18} />} />}>
      <div className="lf-stack lf-filterpanel" style={{ gap: 16 }}>
        {space && group('topic', 'Topics', topic, 'All', EXPLORE_TOPICS)}
        {space && group('made', 'Build method', made, 'Any', PRODUCTION_METHODS)}
        {!gallery && <>
        <div className="lf-stack" style={{ gap: 8 }}>
          <span className="lf-caption" style={{ fontWeight: 500 }}>{t('Post type')}</span>
          <div className="lf-row lf-row--wrap" style={{ gap: 6 }}>{KINDS.map(([v, l]) => <Chip key={v} selected={kind === v} onClick={() => set('kind', v || null)}>{t(l)}</Chip>)}</div>
        </div>
        <label className="lf-row lf-row--between" style={{ gap: 12 }}><span style={{ fontSize: 14 }}>{t('Only posts with a 3D model')}</span><Switch checked={has3d} onChange={(e) => set('3d', e.target.checked ? '1' : null)} aria-label={t('Only posts with a 3D model')} /></label>
        <div className="lf-stack" style={{ gap: 8 }}>
          <span className="lf-caption" style={{ fontWeight: 500 }}>{t('Category')}</span>
          <NativeSelect aria-label={t('Category')} value={category} onChange={(e) => set('category', e.target.value || null)}>
            <option value="">{t('All categories')}</option>
            {categories.map((c) => <option key={c} value={c}>{t(c)}</option>)}
          </NativeSelect>
        </div>
        </>}
        {count > 0 && <Button variant="ghost" size="sm" onClick={clear}>{t('Clear filters')}</Button>}
      </div>
    </Popover>
    {count > 0 && <span className="lf-feedfilter__count" aria-hidden>{count}</span>}
    </span>
  );
}
