import { Box, Download, Lock } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BackButton } from '@/components/BackButton';
import { Comments } from '@/components/Comments';
import { CreatorAvatar } from '@/components/CreatorChip';
import { LinkButton } from '@/components/LinkButton';
import { MediaCarousel } from '@/components/MediaCarousel';
import { ModelStage } from '@/components/ModelStage';
import { PartsTable } from '@/components/PartsTable';
import { BuildThis } from '@/components/parts/BuildThis';
import { buildThis, inventoryPieces } from '@/lib/queries/parts';
import { PostCard } from '@/components/PostCard';
import { ShareButton } from '@/components/ShareButton';
import { FollowButton, SaveButton } from '@/components/SocialButtons';
import { UrlPagination } from '@/components/UrlPagination';
import { getViewer } from '@/lib/auth';
import { pinsFor } from '@/lib/pins';
import { threads } from '@/lib/queries/comments';
import { postsForProject } from '@/lib/queries/posts';
import { bom, projectById } from '@/lib/queries/project';
import { revisionAccess } from '@/lib/queries/revisions';
import { plural, profileHref, timeAgo } from '@/lib/view';
import { EmptyState, Tag } from '@/ui';

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> };
const TABS = [['overview', 'Overview'], ['gallery', 'Gallery'], ['log', 'Build log'], ['parts', 'Parts'], ['instructions', 'Instructions'], ['3d', '3D model']] as const;
type Tab = (typeof TABS)[number][0];

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await projectById(null, (await params).id);
  return p ? { title: `${p.title} by ${p.owner.displayName}`, description: p.description.slice(0, 160), openGraph: { images: p.cover ? [p.cover.url] : [] } } : { title: 'Project' };
}

export default async function ProjectPage({ params, searchParams }: Props) {
  const { id } = await params; const sp = await searchParams;
  const viewer = await getViewer();
  const p = await projectById(viewer?.id ?? null, id);
  if (!p) notFound();
  const sel = sp.v ? p.revisions.find((r) => String(r.number) === sp.v && r.status === 'ready') ?? p.current : p.current;
  const access = sel ? await revisionAccess(viewer?.id ?? null, sel.id) : null;
  const has3d = !!(sel && sel.status === 'ready' && sel.capabilities?.view3d && access?.canView);
  const parts = sel && access?.canParts ? await bom(sel.id) : null;
  const tabs = TABS.filter(([t]) => (t === '3d' ? has3d : t === 'instructions' ? !!parts?.steps.length && p.kind === 'buildable' : t === 'parts' ? !!sel : true));
  const tab: Tab = (tabs.find(([t]) => t === sp.tab)?.[0] ?? 'overview') as Tab;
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
      {tab === 'overview' && <Overview p={p} has3d={has3d} partCount={parts?.total ?? sel?.partCount ?? null} href={href} viewerId={viewer?.id ?? null} />}
      {tab === 'gallery' && (p.media.length
        ? <div className="lf-grid">{p.media.map((m) => <a key={m.id} href={m.url} className="lf-thumb" style={{ aspectRatio: '4 / 3' }}><img src={m.url} alt="" loading="lazy" />{m.credit && <span className="lf-credit">{m.credit}</span>}</a>)}</div>
        : <EmptyState title="No photos yet" description="Photos from this project’s posts show up here." />)}
      {tab === 'log' && <BuildLog projectId={p.id} viewerId={viewer?.id ?? null} isOwner={p.isOwner} />}
      {tab === 'parts' && (parts ? <PartsTab projectId={p.id} revisionId={sel!.id} parts={parts} viewerId={viewer?.id ?? null} />
        : <EmptyState icon={<Lock size={20} />} title="The parts list isn’t shared" description={access?.canView ? 'The creator chose not to share the parts list.' : 'Upload a model to see its parts list.'} />)}
      {tab === 'instructions' && parts && <Instructions revisionId={sel!.id} projectId={p.id} steps={parts.steps} step={Number(sp.step) || 1} canDownload={p.permissions.allowDownloads} />}
      {tab === '3d' && sel && <ThreeD p={p} sel={sel} viewerId={viewer?.id ?? null} canAnnotate={!!access?.canComment3d && !!viewer} pin={sp.pin} pose={sp.pose} shot={sp.shot} />}
    </main>
  );
}

function Overview({ p, has3d, partCount, href, viewerId }: { p: NonNullable<Awaited<ReturnType<typeof projectById>>>; has3d: boolean; partCount: number | null; href: (t: Tab) => string; viewerId: string | null }) {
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

async function BuildLog({ projectId, viewerId, isOwner }: { projectId: string; viewerId: string | null; isOwner: boolean }) {
  const posts = await postsForProject(viewerId, projectId);
  if (!posts.length) return <EmptyState title="No updates yet" description="Progress posts linked to this project show up here." actions={isOwner ? <LinkButton href={`/studio/posts/new?project=${projectId}`} variant="primary">Post an update</LinkButton> : undefined} />;
  return <div className="lf-feed-col" style={{ maxWidth: 720 }}>{posts.map((p) => <PostCard key={p.id} p={p} viewerId={viewerId} />)}</div>;
}

function Instructions({ revisionId, projectId, steps, step, canDownload }: { revisionId: string; projectId: string; steps: NonNullable<Awaited<ReturnType<typeof bom>>>['steps']; step: number; canDownload: boolean }) {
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

async function ThreeD({ p, sel, viewerId, canAnnotate, pin, pose, shot }: { p: NonNullable<Awaited<ReturnType<typeof projectById>>>; sel: NonNullable<Awaited<ReturnType<typeof projectById>>>['revisions'][number]; viewerId: string | null; canAnnotate: boolean; pin?: string; pose?: string; shot?: string }) {
  const comments = await threads(viewerId, 'project', p.id);
  const ready = p.revisions.filter((r) => r.status === 'ready');
  return (
    <div className="lf-detail__grid">
      <div className="lf-detail__stage lf-stack">
        <ModelStage revisionId={sel.id} target={{ kind: 'project', id: p.id }} pins={pinsFor(comments, sel.id)} pin={pin ? Number(pin) : undefined} signedIn={!!viewerId} canAnnotate={canAnnotate}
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
async function PartsTab({ projectId, revisionId, parts, viewerId }: { projectId: string; revisionId: string; parts: NonNullable<Awaited<ReturnType<typeof bom>>>; viewerId: string | null }) {
  const [result, pieces] = viewerId ? await Promise.all([buildThis(viewerId, revisionId), inventoryPieces(viewerId)]) : [null, 0];
  const status = result && pieces > 0 ? Object.fromEntries([...result.rows].map(([k, r]) => [k, { status: r.status, have: r.have, missing: r.missing }])) : undefined;
  return (<>
    <BuildThis projectId={projectId} revisionId={revisionId} result={result} inventoryPieces={pieces} signedIn={!!viewerId} />
    <PartsTable lines={parts.lines} total={parts.total} status={status} />
  </>);
}
