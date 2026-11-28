import { Box, Download, Lock } from 'lucide-react';
import { useLoaderData } from 'react-router';
import { BackButton } from '@/components/BackButton';
import { Comments } from '@/components/Comments';
import { CreatorAvatar } from '@/components/CreatorChip';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { MediaCarousel } from '@/components/MediaCarousel';
import { ModelStage } from '@/components/ModelStage';
import { PartsTable } from '@/components/PartsTable';
import { BuildThis } from '@/components/parts/BuildThis';
import { PostCard } from '@/components/PostCard';
import { ShareButton } from '@/components/ShareButton';
import { FollowButton, SaveButton } from '@/components/SocialButtons';
import { UrlPagination } from '@/components/UrlPagination';
import { apiLoader } from '@/lib/api.server';
import { title } from '@/lib/meta';
import { EmptyState, Tag } from '@/ui';
import type { bom, projectById } from '@api/lib/queries/project';
import { plural, profileHref, timeAgo, type FeedPostData } from '@api/lib/view';
import type { load, Tab } from '@api/loaders/project';

export const loader = apiLoader<typeof load>('project');
type Data = Awaited<ReturnType<typeof load>>;
type Project = NonNullable<Awaited<ReturnType<typeof projectById>>>;
type Bom = NonNullable<Awaited<ReturnType<typeof bom>>>;

export const meta = ({ loaderData: d }: { loaderData?: Data }) => d
  ? title(`${d.p.title} by ${d.p.owner.displayName}`, { description: d.p.description.slice(0, 160), image: d.p.cover?.url })
  : title('Project');

export default function ProjectPage() {
  const { p, sel, access, has3d, parts, tabs, tab, viewerId, logPosts, partsTab, threeD, step, pin, pose, shot } = useLoaderData<typeof loader>();
  const base = `/projects/${p.id}`;
  const href = (t: Tab, extra = '') => `${base}${t === 'overview' ? '' : `?tab=${t}`}${extra}`;

  return (
    <main className="lf-page">
      <div className="lf-detail__top"><BackButton fallback="/explore?view=gallery" /></div>
      <header className="lf-project-head">
        <div className="lf-stack" style={{ gap: 8, minWidth: 0 }}>
          <div className="lf-row lf-row--wrap" style={{ gap: 6 }}>
            <Tag color={p.kind === 'buildable' ? 'success' : 'neutral'} dot>{p.kind === 'buildable' ? 'Buildable' : 'Showcase'}</Tag>
            {p.category && <Tag color="neutral">{p.category}</Tag>}
            {p.status !== 'published' && <Tag color="warning">{p.status === 'draft' ? 'Draft' : p.status === 'private' ? 'Private' : 'Archived'}</Tag>}
          </div>
          <h1 className="lf-title">{p.title}</h1>
          <div className="lf-row" style={{ gap: 10 }}>
            <Link href={profileHref(p.owner)}><CreatorAvatar c={p.owner} size="sm" /></Link>
            <Link href={profileHref(p.owner)} style={{ fontSize: 14, fontWeight: 500 }}>{p.owner.displayName}</Link>
            <span className="lf-caption">{plural(p.owner.followers, 'follower')} · {p.publishedAt ? `Published ${timeAgo(p.publishedAt)}` : `Updated ${timeAgo(p.updatedAt)}`}</span>
            {!p.isOwner && <FollowButton userId={p.owner.id} following={p.following} />}
          </div>
        </div>
        <div className="lf-row">
          {p.isOwner && <LinkButton href={`/studio/projects/${p.id}`} variant="secondary">Edit project</LinkButton>}
          <ShareButton path={base} />
          <SaveButton kind="project" id={p.id} saved={p.saved} />
        </div>
      </header>
      <nav className="lf-tabnav lf-scroll-x" aria-label="Project sections">
        {tabs.map(([t, l]) => <LinkButton key={t} href={href(t)} variant={tab === t ? 'soft' : 'ghost'} icon={t === '3d' ? <Box size={16} /> : undefined} aria-current={tab === t ? 'page' : undefined}>{l}</LinkButton>)}
      </nav>
      {tab === 'overview' && <Overview p={p} has3d={has3d} partCount={parts?.total ?? sel?.partCount ?? null} href={href} viewerId={viewerId} />}
      {tab === 'gallery' && (p.media.length
        ? <div className="lf-grid">{p.media.map((m) => <a key={m.id} href={m.url} className="lf-thumb" style={{ aspectRatio: '4 / 3' }}><img src={m.url} alt="" loading="lazy" />{m.credit && <span className="lf-credit">{m.credit}</span>}</a>)}</div>
        : <EmptyState title="No photos yet" description="Photos from this project’s posts show up here." />)}
      {tab === 'log' && <BuildLog projectId={p.id} viewerId={viewerId} isOwner={p.isOwner} posts={logPosts ?? []} />}
      {tab === 'parts' && (parts ? <PartsTab projectId={p.id} revisionId={sel!.id} parts={parts} viewerId={viewerId} data={partsTab} />
        : <EmptyState icon={<Lock size={20} />} title="The parts list isn’t shared" description={access?.canView ? 'The creator chose not to share the parts list.' : 'Upload a model to see its parts list.'} />)}
      {tab === 'instructions' && parts && <Instructions revisionId={sel!.id} projectId={p.id} steps={parts.steps} step={step} canDownload={p.permissions.allowDownloads} />}
      {tab === '3d' && sel && <ThreeD p={p} sel={sel} viewerId={viewerId} canAnnotate={!!access?.canComment3d && !!viewerId} pin={pin} pose={pose} shot={shot} data={threeD} />}
    </main>
  );
}

function Overview({ p, has3d, partCount, href, viewerId }: { p: Project; has3d: boolean; partCount: number | null; href: (t: Tab) => string; viewerId: string | null }) {
  void viewerId;
  return (
    <div className="lf-detail__grid">
      <div className="lf-stack" style={{ gap: 24 }}>
        {p.media.length ? <MediaCarousel media={p.media} alt={p.title} /> : has3d ? null : <div className="lf-stage-empty">No photos yet</div>}
        {has3d && (
          <Link href={href('3d')} className="lf-panel lf-row" style={{ gap: 14 }}>
            <span className="lf-iconbox"><Box size={20} /></span>
            <div className="lf-grow"><div style={{ fontWeight: 500 }}>Open the 3D model</div><div className="lf-caption">Rotate it, inspect any part, and pin comments to it.</div></div>
          </Link>
        )}
        <section className="lf-stack"><h2 className="lf-h2">About</h2><p className="lf-detail__body">{p.description || 'No description yet.'}</p>
          {p.tags.length > 0 && <div className="lf-tagwrap">{p.tags.map((t) => <Link key={t} href={`/search?q=${encodeURIComponent(t)}&tab=projects`} className="lf-caption">#{t}</Link>)}</div>}
        </section>
      </div>
      <aside className="lf-detail__side">
        <dl className="lf-panel lf-facts">
          {partCount !== null && <><dt>Parts</dt><dd>{partCount.toLocaleString('en')}</dd></>}
          <dt>Versions</dt><dd>{p.revisions.length || '—'}{p.current ? ` · current v${p.current.number}` : ''}</dd>
          <dt>Saved by</dt><dd>{p.saves}</dd>
          <dt>License</dt><dd>{p.permissions.license}</dd>
          <dt>Downloads</dt><dd>{p.permissions.allowDownloads ? 'Allowed' : 'Not allowed'}</dd>
        </dl>
      </aside>
    </div>
  );
}

function BuildLog({ projectId, viewerId, isOwner, posts }: { projectId: string; viewerId: string | null; isOwner: boolean; posts: FeedPostData[] }) {
  if (!posts.length) return <EmptyState title="No updates yet" description="Progress posts linked to this project show up here." actions={isOwner ? <LinkButton href={`/studio/posts/new?project=${projectId}`} variant="primary">Post an update</LinkButton> : undefined} />;
  return <div className="lf-feed-col" style={{ maxWidth: 720 }}>{posts.map((p) => <PostCard key={p.id} p={p} viewerId={viewerId} />)}</div>;
}

function Instructions({ revisionId, projectId, steps, step, canDownload }: { revisionId: string; projectId: string; steps: Bom['steps']; step: number; canDownload: boolean }) {
  const i = Math.min(Math.max(step, 1), steps.length) - 1; const s = steps[i]!;
  return (
    <div className="lf-detail__grid">
      <div className="lf-stack">
        <ModelStage revisionId={revisionId} target={{ kind: 'project', id: projectId }} pins={[]} signedIn={false} canAnnotate={false} step={s.index} />
      </div>
      <aside className="lf-detail__side">
        <div className="lf-row lf-row--between"><h2 className="lf-h2">Step {i + 1} <span className="lf-muted" style={{ fontWeight: 400 }}>of {steps.length}</span></h2>
          {canDownload && <LinkButton href={`/api/revisions/${revisionId}/parts.json`} variant="ghost" size="sm" icon={<Download size={16} />}>Parts data</LinkButton>}</div>
        <p className="lf-caption">{plural(s.added.reduce((n, a) => n + a.count, 0), 'part')} in this step · {s.total} so far</p>
        <UrlPagination count={steps.length} page={i + 1} param="step" label="Steps" />
        <ul className="lf-stack" style={{ gap: 10, listStyle: 'none', padding: 0 }}>
          {s.added.map((a) => (
            <li key={`${a.designation}:${a.color}`} className="lf-row" style={{ gap: 10 }}>
              <span className="lf-swatch lf-swatch--sm" style={{ background: a.rgb }} />
              <div className="lf-grow" style={{ minWidth: 0 }}><div style={{ fontSize: 14 }}>{a.name}</div><div className="lf-caption">#{a.designation} · {a.color}</div></div>
              <b style={{ fontSize: 14, fontWeight: 500 }}>×{a.count}</b>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}

function ThreeD({ p, sel, viewerId, canAnnotate, pin, pose, shot, data }: { p: Project; sel: Project['revisions'][number]; viewerId: string | null; canAnnotate: boolean; pin?: string; pose?: string; shot?: string; data: Data['threeD'] }) {
  const comments = data?.comments ?? [];
  const ready = p.revisions.filter((r) => r.status === 'ready');
  return (
    <div className="lf-detail__grid">
      <div className="lf-detail__stage lf-stack">
        <ModelStage revisionId={sel.id} target={{ kind: 'project', id: p.id }} pins={data?.pins ?? []} pin={pin ? Number(pin) : undefined} signedIn={!!viewerId} canAnnotate={canAnnotate}
          outdated={sel.isCurrent ? null : { latestHref: `/projects/${p.id}?tab=3d` }} initialPose={pose} initialShot={shot} ownerProjectId={p.isOwner ? p.id : null} />
        {ready.length > 1 && (
          <nav className="lf-row lf-row--wrap" aria-label="Versions">
            <span className="lf-caption">Version</span>
            {ready.map((r) => <LinkButton key={r.id} href={`/projects/${p.id}?tab=3d&v=${r.number}`} size="sm" variant={r.id === sel.id ? 'soft' : 'ghost'} aria-current={r.id === sel.id ? 'page' : undefined}>v{r.number}{r.isCurrent ? ' · current' : ''}</LinkButton>)}
          </nav>
        )}
      </div>
      <aside className="lf-detail__side">
        <p className="lf-caption">Click a part to see what it is. {canAnnotate ? 'Pin a comment to it so the creator sees exactly what you mean.' : ''}</p>
        <Comments threads={comments} target={{ kind: 'project', id: p.id }} signedIn={!!viewerId} pinBase={`/projects/${p.id}?tab=3d&pin=`} title="Feedback" />
      </aside>
    </div>
  );
}

// Parts 탭: 내 부품과 견준 Build this + 부품 표
function PartsTab({ projectId, revisionId, parts, viewerId, data }: { projectId: string; revisionId: string; parts: Bom; viewerId: string | null; data: Data['partsTab'] }) {
  const result = data?.result ?? null, pieces = data?.pieces ?? 0, status = data?.status;
  return (<>
    <BuildThis projectId={projectId} revisionId={revisionId} result={result} inventoryPieces={pieces} signedIn={!!viewerId} />
    <PartsTable lines={parts.lines} total={parts.total} status={status} />
  </>);
}
