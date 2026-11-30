import { Archive, ArrowRight, Camera, Eye, FileBox, Import, Trash2, Video } from 'lucide-react';
import { useActionState, useEffect, useMemo, useRef, useState } from 'react';
import { useLoaderData } from 'react-router';
import { Alert, Breadcrumb, Button, NativeSelect, useToast } from 'ultima-ds';
import { deleteProject, saveSnapshot, setDefaultView, setProjectStatus, updateProject, type ActionState } from '@/actions/studio';
import { PublishButton } from '@/components/studio/PublishButton';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { ProjectCard } from '@/components/ProjectCard';
import { ActionButton } from '@/components/studio/ActionButton';
import { bytes, ConversionSteps } from '@/components/studio/Bits';
import { ModelPreview, type PreviewHandle } from '@/components/studio/ModelPreview';
import { CoverGallery, InstructionsField, LinksField, ModelUpload, UnpublishedChanges } from '@/components/studio/ProjectEditor';
import { PermissionFields, ProjectFields } from '@/components/studio/ProjectFields';
import { RefreshWhile } from '@/components/studio/RefreshWhile';
import { StatusTag } from '@/components/studio/StatusTag';
import { apiClientLoader } from '@/lib/api';
import { studioTitle } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import { Tag } from '@/ui';
import { timeAgo, viewerRef } from '@api/lib/view';
import type { load } from '@api/loaders/studio-project';

export const clientLoader = apiClientLoader<typeof load>('studio-project');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('Edit project');

const FORM = 'project-form';
// 저장 막대에 보여 줄 이름
const LABEL: Record<string, string> = { title: 'Title', description: 'Description', category: 'Category', tags: 'Tags', kind: 'Project type', viewModel: '3D model access', viewParts: 'Parts list access', sourceFile: 'Source file', allowDownloads: 'Downloads', allowComments: 'Comments', allow3dComments: '3D comments', license: 'License' };
const VISIBLE: Record<string, string> = { published: 'Everyone', draft: 'Only you', private: 'Only you', archived: 'Only you' };

function snapshotOf(form: HTMLFormElement | null): Record<string, string> {
  if (!form) return {};
  const d = new FormData(form); const out: Record<string, string> = {};
  for (const k of Object.keys(LABEL)) out[k] = d.getAll(k).map(String).join('|');
  return out;
}

/** 부품 맞추기 줄 (05-07): litor-pack이 센 그대로. 셀 수 없는 예전 변환본이면 그렇다고 말한다 */
function matchLine(v: { partCount: number | null; capabilities: { partSelection: boolean } | null; unmatched: { undrawn: number; skipped: { count: number }[] } | null }) {
  const n = v.partCount ?? 0; const u = v.unmatched;
  if (!u) return v.capabilities?.partSelection ? `${n.toLocaleString('en')} parts · unmatched parts weren’t counted for this version` : 'Some bricks couldn’t be matched · not counted for this version';
  const skipped = u.skipped.reduce((a, s) => a + s.count, 0);
  const left = skipped ? ` · ${skipped.toLocaleString('en')} unknown ${skipped === 1 ? 'part' : 'parts'} left out` : '';
  return `${(n - u.undrawn).toLocaleString('en')} of ${n.toLocaleString('en')} parts mapped${left}`;
}

export default function EditProject() {
  const { p, own, links, created, openPins, pdf, draftCover, changes, versions, viewer } = useLoaderData<typeof clientLoader>();
  const pending = changes?.count ? changes : null;
  const router = useRouter(); const { toast } = useToast();
  const latest = versions[0] ?? null;
  const busy = versions.some((r) => r.status === 'uploaded' || r.status === 'converting');
  const ready = versions.filter((r) => r.status === 'ready');
  const [shown, setShown] = useState('');
  // 고른 버전이 없으면 (처음 · 새 버전이 막 준비됨) 현재 버전을 보여 준다
  const sel = ready.find((r) => r.id === shown) ?? ready.find((r) => r.isCurrent) ?? ready[0] ?? null;
  const stage = useRef<PreviewHandle>(null);

  // ── 저장 안 한 바뀐 것: 폼의 처음 값과 지금 값을 견준다
  const form = useRef<HTMLFormElement>(null);
  const [base, setBase] = useState<Record<string, string>>({});
  const [now, setNow] = useState<Record<string, string>>({});
  const [gen, setGen] = useState(0); // 버리기 · 저장 뒤 필드를 처음 값으로 다시 그린다
  useEffect(() => { const s = snapshotOf(form.current); setBase(s); setNow(s); }, [gen, p.updatedAt]);
  const touch = () => requestAnimationFrame(() => setNow(snapshotOf(form.current)));
  const changed = Object.keys(LABEL).filter((k) => base[k] !== undefined && now[k] !== base[k]);
  const [state, save, saving] = useActionState(async (s: ActionState, f: FormData) => {
    const r = await updateProject(p.id, s, f);
    if (r?.ok) { toast({ title: 'Changes saved', tone: 'success' }); setGen((g) => g + 1); }
    return r;
  }, undefined);
  useEffect(() => {
    if (!changed.length) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener('beforeunload', warn); return () => removeEventListener('beforeunload', warn);
  }, [changed.length]);

  const title = now.title ?? p.title;
  const card = useMemo(() => ({ id: p.id, title: title || 'Untitled project', category: now.category ?? p.category, kind: ((now.kind ?? p.kind) === 'buildable' ? 'buildable' : 'showcase') as 'buildable' | 'showcase',
    cover: draftCover, owner: viewerRef(viewer), has3d: !!p.current?.capabilities?.view3d, saved: false, status: p.status, updatedAt: p.updatedAt }), [p, draftCover, title, now.category, now.kind, viewer]);

  return (
    <div key={`${p.id}:${gen}`} className="lf-se" onInput={touch} onChange={touch}>
      <RefreshWhile active={busy} ms={3000} />
      <form id={FORM} ref={form} action={save} hidden />
      <div className="lf-row lf-row--between lf-row--wrap lf-se__head">
        <Breadcrumb items={[{ label: 'Projects', href: '/studio/projects' }, { label: p.title }]} />
        <div className="lf-row"><StatusTag status={p.status} />{pending && <Tag color="warning" dot>{pending.count} unpublished {pending.count === 1 ? 'change' : 'changes'}</Tag>}<LinkButton href={`/studio/import/new?project=${p.id}`} size="sm" variant="ghost" icon={<Import size={16} />}>Import to this project</LinkButton><LinkButton href={`/projects/${p.id}`} size="sm" icon={<Eye size={16} />}>Preview</LinkButton></div>
      </div>
      {created && <Alert tone="success" title="Project created">Add photos and upload your model below. It stays a draft until you publish.</Alert>}
      {state?.error && <Alert tone="danger" title={state.error} />}

      <div className="lf-se__grid">
        <div className="lf-stack" style={{ gap: 16, minWidth: 0 }}>
          {pending && <UnpublishedChanges projectId={p.id} changes={pending} />}
          <section className="lf-panel lf-stack lf-se__card" aria-label="Basics">
            <div><h2 className="lf-h2">Basics</h2><p className="lf-caption">Shown on the project page and in the gallery.</p></div>
            <ProjectFields v={p} form={FORM} onChange={touch} />
            <CoverGallery projectId={p.id} media={own} coverId={draftCover?.id ?? null} changes={pending} />
            <InstructionsField projectId={p.id} pdf={pdf} />
          </section>

          <LinksField projectId={p.id} links={links} />

          <section className="lf-panel lf-stack lf-se__card" aria-label="Model">
            <div className="lf-row lf-row--between">
              <div><h2 className="lf-h2">Model</h2><p className="lf-caption">3D view and part selection come from the conversion result.</p></div>
              <Link href={`/studio/projects/${p.id}/versions`} className="lf-row lf-caption" style={{ gap: 4, fontWeight: 500 }}>Manage versions <ArrowRight size={14} /></Link>
            </div>
            {latest && (latest.status === 'uploaded' || latest.status === 'converting' || latest.status === 'failed') && (
              <div className="lf-se__conv">
                <div className="lf-row lf-row--between"><b style={{ fontWeight: 500 }}>{latest.status === 'failed' ? `v${latest.number} upload stopped` : `Uploading v${latest.number}`}</b>
                  {latest.status === 'failed' ? <Tag color="danger" dot>Failed</Tag> : <Tag color="warning" dot>Converting</Tag>}</div>
                <ConversionSteps c={latest} />
                {latest.status === 'failed' && <p className="lf-caption">{latest.failure?.message} <Link href={`/studio/projects/${p.id}/versions`} className="lf-link">See what to do</Link></p>}
              </div>
            )}
            {sel && (
              <>
                <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>
                  <span className="lf-se__file"><FileBox size={16} /><span><b>{sel.fileName}</b><span className="lf-caption">{bytes(sel.fileBytes)}</span></span></span>
                  <NativeSelect aria-label="Version" value={sel.id} onChange={(e) => setShown(e.target.value)} className="lf-se__ver">
                    {ready.map((r) => <option key={r.id} value={r.id}>v{r.number}{r.isCurrent ? ' · current' : ''}{r.label ? ` — ${r.label}` : ''}</option>)}
                  </NativeSelect>
                  {sel.isCurrent ? <Tag color="success" dot>{p.status === 'published' ? 'Published' : 'Ready'}</Tag> : <Tag color="neutral">Snapshot</Tag>}
                </div>
                {sel.capabilities?.view3d && (
                  <ModelPreview key={sel.id} revisionId={sel.id} handle={stage} height={300} camera={sel.camera}>
                    {/* 기본 시점 (05-06): 프로젝트 3D 탭 · 이 버전을 붙인 게시물이 이 시점으로 열린다 */}
                    <button type="button" className="lf-mp__btn" onClick={async () => {
                      const cam = stage.current?.camera(); if (!cam) return;
                      const r = await setDefaultView(sel.id, cam); toast({ title: r?.error ?? r?.message ?? 'Saved', tone: r?.error ? 'danger' : 'success' }); router.refresh();
                    }}><Video size={14} />Set as default view</button>
                    {sel.camera && <button type="button" className="lf-mp__btn" onClick={async () => {
                      const r = await setDefaultView(sel.id, null); toast({ title: r?.error ?? r?.message ?? 'Saved', tone: r?.error ? 'danger' : 'success' }); router.refresh();
                    }}>Use automatic view</button>}
                    <button type="button" className="lf-mp__btn" onClick={async () => {
                      const shot = stage.current?.snapshot(); if (!shot) return;
                      const r = await saveSnapshot(p.id, shot, true); toast({ title: r?.error ?? r?.message ?? 'Saved', tone: r?.error ? 'danger' : 'success' }); router.refresh();
                    }}><Camera size={14} />Use this view as cover</button>
                  </ModelPreview>
                )}
                <div className="lf-se__caps">
                  {([
                    ['3D view', sel.capabilities?.view3d ? 'Converted to GLTF' : 'Not available for this file', !!sel.capabilities?.view3d],
                    ['Part selection', matchLine(sel), !!sel.capabilities?.partSelection],
                    ['3D comments', !p.permissions.allow3dComments ? 'Turned off below' : sel.capabilities?.partSelection ? 'Pins attach to parts' : 'Needs part selection', !!sel.capabilities?.partSelection && p.permissions.allow3dComments],
                  ] as const).map(([t, d, on]) => (
                    <div key={t} className="lf-se__cap"><div><div className="lf-se__rowtitle">{t}</div><div className="lf-caption">{d}</div></div>{on ? <Tag color="success" dot>Available</Tag> : <Tag color="neutral" dot>Off</Tag>}</div>
                  ))}
                </div>
              </>
            )}
            <ModelUpload projectId={p.id} first={versions.length === 0} />
            <div className="lf-se__litor">
              <div><div className="lf-row" style={{ gap: 8 }}><span className="lf-se__rowtitle">Open in Litor</span><Tag color="neutral">Soon</Tag></div><div className="lf-caption">Edit this model in the Litor desktop app · compatible models only</div></div>
              <Button size="sm" variant="ghost" disabled>Open in Litor</Button>
            </div>
          </section>

          <section className="lf-panel lf-stack lf-se__card" aria-label="Visibility and permissions">
            <div><h2 className="lf-h2">Rights &amp; permissions</h2><p className="lf-caption">Showing your work on Lefa is the only thing it allows by default. Everything else is your choice, one by one.</p></div>
            <PermissionFields p={p.permissions} kind={p.kind} form={FORM} onChange={touch} rights={p.rights} published={!!p.publishedAt} />
          </section>

          <section className="lf-se__danger" aria-label="Delete project">
            <div><div className="lf-se__rowtitle">Delete this project</div><p className="lf-caption">Deletes its versions, photos, pinned comments and feedback. Posts stay but lose the link.</p></div>
            <ActionButton variant="danger" icon={<Trash2 size={14} />} confirm={`Delete “${p.title}”? This can’t be undone.`} action={deleteProject.bind(null, p.id)}>Delete</ActionButton>
          </section>
        </div>

        <aside className="lf-stack lf-se__rail" style={{ gap: 16 }}>
          <section className="lf-panel lf-stack" aria-label="Gallery preview" style={{ gap: 12 }}>
            <h2 className="lf-h2" style={{ fontSize: 16 }}>Gallery preview</h2>
            <div inert className="lf-se__preview"><ProjectCard p={card} /></div>
          </section>
          <section className="lf-panel lf-stack" aria-label="Publishing" style={{ gap: 10 }}>
            <h2 className="lf-h2" style={{ fontSize: 16 }}>Publishing</h2>
            <dl className="lf-se__facts">
              <dt>Status</dt><dd data-tone={p.status === 'published' ? 'success' : undefined}>{p.status[0]!.toUpperCase() + p.status.slice(1)}</dd>
              <dt>Visible to</dt><dd>{VISIBLE[p.status]}</dd>
              <dt>3D comments</dt><dd>{openPins} open</dd>
              <dt>Last saved</dt><dd>{timeAgo(p.updatedAt) === 'now' ? 'just now' : `${timeAgo(p.updatedAt)} ago`}</dd>
              {pending && <><dt>Not published</dt><dd data-tone="warning">{pending.count} {pending.count === 1 ? 'change' : 'changes'}</dd></>}
            </dl>
            {p.status === 'published' && <p className="lf-caption">Photos, the cover and the instructions PDF go live when you publish changes. Text fields and settings save straight away.</p>}
            <div className="lf-row lf-row--wrap">
              {p.status === 'published'
                ? <ActionButton action={setProjectStatus.bind(null, p.id, 'draft')}>Unpublish…</ActionButton>
                : <PublishButton id={p.id} needsRights={!p.rights && !p.publishedAt} />}
              {p.status !== 'archived' && <ActionButton variant="ghost" icon={<Archive size={14} />} action={setProjectStatus.bind(null, p.id, 'archived')}>Archive project</ActionButton>}
            </div>
          </section>
        </aside>
      </div>

      {changed.length > 0 && (
        <div className="lf-se__savebar" role="region" aria-label="Unsaved changes">
          <span className="lf-row" style={{ gap: 8 }}><span className="lf-se__dot" />Unsaved changes · {changed.map((k) => LABEL[k]).join(', ')}</span>
          <div className="lf-row"><Button variant="ghost" onClick={() => setGen((g) => g + 1)}>Discard</Button><Button variant="primary" type="submit" form={FORM} loading={saving}>Save changes</Button></div>
        </div>
      )}
    </div>
  );
}
