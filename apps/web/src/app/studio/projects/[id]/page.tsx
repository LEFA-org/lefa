import { AlertTriangle, ExternalLink, RefreshCw } from 'lucide-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { LinkButton } from '@/components/LinkButton';
import { ActionButton } from '@/components/studio/ActionButton';
import { ActionForm } from '@/components/studio/Forms';
import { ModelUpload, PhotoManager, SnapshotHint } from '@/components/studio/ProjectEditor';
import { PermissionFields, ProjectFields } from '@/components/studio/ProjectFields';
import { RefreshWhile } from '@/components/studio/RefreshWhile';
import { StatusTag } from '@/components/studio/StatusTag';
import { requireViewer } from '@/lib/auth';
import { projectById } from '@/lib/queries/project';
import { projectPhotos } from '@/lib/queries/studio';
import { timeAgo } from '@/lib/view';
import { Alert, FormSection, Tag } from '@/ui';
import { deleteProject, makeCurrent, retryRevision, setProjectStatus, updateProject } from '../../actions';

export const metadata: Metadata = { title: 'Edit project' };
const STEP: Record<string, string> = { read: 'reading the file', library: 'finding the parts library', parse: 'reading the model', geometry: 'building the 3D shapes', write: 'saving', validate: 'checking the result', timeout: 'converting', start: 'starting the converter', convert: 'converting', internal: 'converting' };

export default async function EditProject({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  const { id } = await params; const sp = await searchParams;
  const v = await requireViewer(`/studio/projects/${id}`);
  const p = await projectById(v.id, id);
  if (!p || !p.isOwner) notFound();
  const busy = p.revisions.some((r) => r.status === 'uploaded' || r.status === 'converting');
  const cover = p.cover?.id ?? null;
  const own = await projectPhotos(p.id);
  return (
    <div className="lf-stack" style={{ gap: 28, maxWidth: 880 }}>
      <RefreshWhile active={busy} />
      <div className="lf-row lf-row--between lf-row--wrap">
        <div className="lf-stack" style={{ gap: 4 }}><div className="lf-row"><h1 className="lf-title">{p.title}</h1><StatusTag status={p.status} /></div><span className="lf-caption">Updated {timeAgo(p.updatedAt)}</span></div>
        <div className="lf-row">
          <LinkButton href={`/projects/${p.id}`} variant="ghost" icon={<ExternalLink size={16} />}>View page</LinkButton>
          {p.status === 'published'
            ? <ActionButton size="md" action={setProjectStatus.bind(null, p.id, 'draft')}>Unpublish</ActionButton>
            : <ActionButton size="md" variant="primary" action={setProjectStatus.bind(null, p.id, 'published')}>Publish</ActionButton>}
        </div>
      </div>
      {sp.created && <Alert tone="success" title="Project created">Add photos and upload your model below. It stays a draft until you publish.</Alert>}

      <FormSection title="3D model" description="Upload the file you built in Studio, LDraw or Litor. Each upload becomes a new version; comments pinned to parts carry over when the parts are unchanged.">
        <div className="lf-stack">
          {p.revisions.length > 0 && (
            <table className="lf-table">
              <thead><tr><th>Version</th><th>Status</th><th className="lf-num">Parts</th><th>Uploaded</th><th /></tr></thead>
              <tbody>{p.revisions.map((r) => (
                <tr key={r.id}>
                  <td><b style={{ fontWeight: 500 }}>v{r.number}</b>{r.isCurrent && <> <Tag color="info">Current</Tag></>}{r.label && <div className="lf-caption">{r.label}</div>}</td>
                  <td>{r.status === 'ready' ? <Tag color="success" dot>Ready</Tag> : r.status === 'failed'
                    ? <span className="lf-stack" style={{ gap: 2 }}><Tag color="danger" dot>Failed</Tag><span className="lf-caption">Problem while {STEP[r.failure?.step ?? ''] ?? 'converting'}: {r.failure?.message}</span></span>
                    : <Tag color="info" dot>Converting…</Tag>}</td>
                  <td className="lf-num">{r.partCount?.toLocaleString('en') ?? '—'}</td>
                  <td className="lf-caption">{timeAgo(r.createdAt)}</td>
                  <td style={{ textAlign: 'right' }}>
                    {r.status === 'ready' && !r.isCurrent && <ActionButton action={makeCurrent.bind(null, r.id)}>Make current</ActionButton>}
                    {r.status === 'ready' && <LinkButton href={`/projects/${p.id}?tab=3d&v=${r.number}`} variant="ghost" size="sm">Open</LinkButton>}
                    {r.status === 'failed' && <ActionButton icon={<RefreshCw size={14} />} action={retryRevision.bind(null, r.id)}>Try again</ActionButton>}
                  </td>
                </tr>
              ))}</tbody>
            </table>
          )}
          <ModelUpload projectId={p.id} first={p.revisions.length === 0} />
          {p.current && <SnapshotHint />}
        </div>
      </FormSection>

      <FormSection title="Photos" description="The first photo is the cover unless you pick another one.">
        <PhotoManager projectId={p.id} media={own} coverId={cover} />
      </FormSection>

      <FormSection title="Details">
        <ActionForm action={updateProject.bind(null, p.id)}>
          <ProjectFields v={p} />
          <h3 className="lf-h2" style={{ fontSize: 16, marginTop: 8 }}>Sharing</h3>
          <PermissionFields p={p.permissions} />
        </ActionForm>
      </FormSection>

      <FormSection title="Danger zone">
        <div className="lf-panel lf-row lf-row--between lf-row--wrap" style={{ borderColor: 'var(--color-feedback-danger-border, #5a2522)' }}>
          <div><div className="lf-row" style={{ gap: 6, fontWeight: 500 }}><AlertTriangle size={16} />Delete this project</div><p className="lf-caption">Deletes its versions, photos, pinned comments and feedback. Posts stay but lose the link.</p></div>
          <div className="lf-row">
            {p.status !== 'archived' && <ActionButton action={setProjectStatus.bind(null, p.id, 'archived')}>Archive</ActionButton>}
            <ActionButton variant="danger" confirm={`Delete “${p.title}”? This can’t be undone.`} action={deleteProject.bind(null, p.id)}>Delete</ActionButton>
          </div>
        </div>
      </FormSection>
    </div>
  );
}
