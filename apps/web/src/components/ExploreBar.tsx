import { LayoutGrid, Rows3 } from 'lucide-react';
import { LinkButton } from './LinkButton';

export type ExploreView = 'feed' | 'gallery';
export type ExploreTab = 'for-you' | 'following' | 'trending';
const TABS: [ExploreTab, string][] = [['for-you', 'For you'], ['following', 'Following'], ['trending', 'Trending']];

export function ExploreBar({ view, tab, left }: { view: ExploreView; tab: ExploreTab; left?: React.ReactNode }) {
  return (
    <div className="lf-explore-bar">
      {view === 'feed' ? (
        <nav className="lf-tabs" aria-label="Feed">
          {TABS.map(([v, l]) => <LinkButton key={v} href={`/explore?tab=${v}`} variant={tab === v ? 'soft' : 'ghost'} size="lg" aria-current={tab === v ? 'page' : undefined}>{l}</LinkButton>)}
        </nav>
      ) : left}
      <nav className="lf-tabs lf-viewnav" aria-label="View" style={{ marginLeft: 'auto' }}>
        <LinkButton href="/explore" variant={view === 'feed' ? 'soft' : 'ghost'} size="lg" icon={<Rows3 size={16} />} aria-label="Feed" aria-current={view === 'feed' ? 'page' : undefined}>Feed</LinkButton>
        <LinkButton href="/explore?view=gallery" variant={view === 'gallery' ? 'soft' : 'ghost'} size="lg" icon={<LayoutGrid size={16} />} aria-label="Gallery" aria-current={view === 'gallery' ? 'page' : undefined}>Gallery</LinkButton>
      </nav>
    </div>
  );
}
