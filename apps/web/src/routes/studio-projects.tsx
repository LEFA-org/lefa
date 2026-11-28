import { Box, ExternalLink, Loader2, Pencil, Plus, Trash2, Upload } from 'lucide-react';
import { useLoaderData } from 'react-router';
import { MenuItem, MenuSeparator } from 'ultima-ds';
import { deleteProject, setProjectStatus } from '@/actions/studio';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { QuerySearch, QuerySelect, QueryTabs, RowMenu, shortDate } from '@/components/studio/Bits';
import { RefreshWhile } from '@/components/studio/RefreshWhile';
import { StatusTag } from '@/components/studio/StatusTag';
import { apiClientLoader } from '@/lib/api';
import { studioTitle } from '@/lib/meta';
import { useRouter, useSearchParams } from '@/lib/navigation';
import { Alert, EmptyState, useToast } from '@/ui';
import { timeAgo } from '@api/lib/view';
import type { load } from '@api/loaders/studio-projects';

export const clientLoader = apiClientLoader<typeof load>('studio-projects');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('Projects');

type P = Awaited<ReturnType<typeof load>>['list'][number];

/** 모델 칸: 'v4 converting' · 'v1 · 3D ready' · 'No model' */
function ModelCell({ p }: { p: P }) {
  const l = p.latest;
  if (!l) return <span className="lf-row lf-caption" style={{ gap: 6 }}><Box size={14} />No model</span>;
  if (l.status === 'uploaded' || l.status === 'converting') return <span className="lf-row lf-sp__converting" style={{ gap: 6 }}><Loader2 size={14} className="lf-spin" />v{l.number} converting</span>;
  if (l.status === 'failed') return <span className="lf-row lf-danger-text" style={{ gap: 6 }}><Box size={14} />v{l.number} failed{p.current ? <span className="lf-caption"> · v{p.current} live</span> : null}</span>;
  return <span className="lf-row" style={{ gap: 6 }}><Box size={14} />v{p.current ?? l.number} · 3D ready</span>;
}

const recent = (iso: string) => { const d = (Date.now() - new Date(iso).getTime()) / 86400_000; return d < 1 ? timeAgo(iso) + (timeAgo(iso) === 'now' ? '' : ' ago') : d < 2 ? 'Yesterday' : shortDate(iso); };

export default function StudioProjects() {
  const { list, counts, tab, sort, q } = useLoaderData<typeof clientLoader>();
  const picking = useSearchParams().get('pick') === 'upload';
  const router = useRouter(); const { toast } = useToast();
  const busy = list.some((p) => p.latest && (p.latest.status === 'uploaded' || p.latest.status === 'converting'));
  const act = async (fn: () => Promise<{ error?: string; message?: string } | undefined | void>) => { const r = await fn(); if (r?.error) toast({ title: r.error, tone: 'danger' }); else if (r?.message) toast({ title: r.message, tone: 'success' }); router.refresh(); };
  return (
    <div className="lf-stack" style={{ gap: 20 }}>
      <RefreshWhile active={busy} ms={3000} />
      <div className="lf-row lf-row--between"><h1 className="lf-title">Projects</h1><LinkButton href="/studio/projects/new" variant="primary" icon={<Plus size={16} />}>New project</LinkButton></div>
      {picking && <Alert tone="info" title="Pick a project to upload a new model version" />}
      <QueryTabs name="status" value={tab} label="Project status" tabs={[['all', 'All', counts.all], ['draft', 'Draft', counts.draft], ['published', 'Published', counts.published], ['private', 'Private', counts.private], ['archived', 'Archived', counts.archived]]} />
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}>
        <QuerySearch value={q} placeholder="Search your projects" />
        <QuerySelect name="sort" value={sort === 'edited' ? '' : sort} label="Sort" options={[['', 'Last edited'], ['title', 'Title'], ['feedback', 'Most feedback']]} />
      </div>
      {list.length === 0 ? (counts.all === 0
        ? <EmptyState title="No projects yet" description="A project holds your photos, the 3D model and its versions, and the feedback people leave on it." actions={<LinkButton href="/studio/projects/new" variant="primary">New project</LinkButton>} />
        : <EmptyState title="No projects match" description="Try another word or status." actions={<LinkButton href="/studio/projects">Clear filters</LinkButton>} />) : (
        <div className="lf-sp__tablewrap">
          <table className="lf-table lf-sp__table">
            <thead><tr><th>Project</th><th>Status</th><th>Model</th><th>3D feedback</th><th>Updated</th><th aria-label="Actions" /></tr></thead>
            <tbody>{list.map((p) => {
              const edit = picking ? `/studio/projects/${p.id}/versions#upload` : `/studio/projects/${p.id}`;
              return (
                <tr key={p.id}>
                  <td><Link href={edit} className="lf-row" style={{ gap: 12 }}><span className="lf-thumb" style={{ width: 48, height: 36, flex: 'none' }}>{p.cover && <img src={p.cover} alt="" />}</span><span className="lf-sp__name"><b className="lf-clamp1" style={{ fontWeight: 500 }}>{p.title}</b><span className="lf-caption">{p.category || (p.kind === 'buildable' ? 'Buildable' : 'Showcase')}</span></span></Link></td>
                  <td><StatusTag status={p.status} /></td>
                  <td><ModelCell p={p} /></td>
                  <td>{p.open + p.review > 0 ? <Link href={`/studio/feedback?project=${p.id}`}>{p.open} open{p.review ? <span className="lf-warning-text"> · {p.review} to review</span> : null}</Link> : <span className="lf-caption">—</span>}</td>
                  <td className="lf-caption">{recent(p.updatedAt)}</td>
                  <td className="lf-sp__actions">
                    <LinkButton href={edit} size="sm" variant="secondary">{picking ? 'Upload' : 'Edit'}</LinkButton>
                    <RowMenu label={`More for ${p.title}`}>
                      <MenuItem icon={<Pencil size={16} />} onClick={() => router.push(`/studio/projects/${p.id}`)}>Edit details</MenuItem>
                      <MenuItem icon={<Upload size={16} />} onClick={() => router.push(`/studio/projects/${p.id}/versions#upload`)}>Model versions</MenuItem>
                      <MenuItem icon={<ExternalLink size={16} />} onClick={() => router.push(`/projects/${p.id}`)}>View page</MenuItem>
                      <MenuSeparator />
                      {p.status === 'published'
                        ? <MenuItem onClick={() => act(() => setProjectStatus(p.id, 'draft'))}>Unpublish</MenuItem>
                        : <MenuItem onClick={() => act(() => setProjectStatus(p.id, 'published'))}>Publish</MenuItem>}
                      {p.status !== 'archived' && <MenuItem onClick={() => act(() => setProjectStatus(p.id, 'archived'))}>Archive</MenuItem>}
                      <MenuItem icon={<Trash2 size={16} />} onClick={() => { if (window.confirm(`Delete “${p.title}”? This can’t be undone.`)) void act(() => deleteProject(p.id)); }}>Delete</MenuItem>
                    </RowMenu>
                  </td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}
