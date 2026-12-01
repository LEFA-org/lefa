import { Skeleton } from '@/ui';
import { useT } from '@/lib/i18n';

// 화면을 옮겨 가는 동안 (E0_feed_loading · M09). 서버에서 그리는 첫 화면에는 쓰지 않는다
function PostSkeleton() {
  return (
    <div className="lf-skel-post">
      <div className="lf-row" style={{ gap: 10 }}><Skeleton shape="circle" width={32} height={32} /><div className="lf-stack" style={{ gap: 6 }}><Skeleton width={160} /><Skeleton width={100} /></div></div>
      <Skeleton lines={2} width="100%" />
      <Skeleton shape="rect" height="auto" className="lf-skel-post__media" />
      <div className="lf-row" style={{ gap: 8 }}><Skeleton shape="rect" width={56} height={20} /><Skeleton shape="rect" width={56} height={20} /><Skeleton shape="rect" width={56} height={20} /></div>
    </div>
  );
}

function AsideSkeleton() {
  return (
    <div className="lf-panel lf-stack" style={{ gap: 14 }}>
      <Skeleton width={140} />
      {[0, 1, 2].map((i) => <div key={i} className="lf-row" style={{ gap: 10 }}><Skeleton shape="circle" width={28} height={28} /><div className="lf-stack lf-grow" style={{ gap: 6 }}><Skeleton width="50%" /><Skeleton width="80%" /></div></div>)}
    </div>
  );
}

export function FeedColumnSkeleton() {
  const t = useT();
  return <div className="lf-feed-col" aria-busy="true" aria-label={t('Loading')}>{[0, 1].map((i) => <PostSkeleton key={i} />)}</div>;
}

export function FeedSkeleton() {
  const t = useT();
  return (
    <main className="lf-page" aria-busy="true" aria-label={t('Loading')}>
      <div className="lf-explore-bar"><Skeleton shape="rect" width={280} height={40} /></div>
      <div className="lf-feed-layout">
        <div className="lf-feed-col">{[0, 1].map((i) => <PostSkeleton key={i} />)}</div>
        <aside className="lf-aside">{[0, 1, 2].map((i) => <AsideSkeleton key={i} />)}</aside>
      </div>
    </main>
  );
}

export function GridSkeleton({ head = true }: { head?: boolean }) {
  const t = useT();
  return (
    <main className="lf-page" aria-busy="true" aria-label={t('Loading')}>
      {head && <div className="lf-stack" style={{ gap: 12, marginBottom: 24 }}><Skeleton width={240} height={28} /><Skeleton shape="rect" width={360} height={36} /></div>}
      <div className="lf-grid">{Array.from({ length: 6 }, (_, i) => <div key={i} className="lf-stack" style={{ gap: 8 }}><Skeleton shape="rect" height="auto" className="lf-skel-card" /><Skeleton width="60%" /></div>)}</div>
    </main>
  );
}
