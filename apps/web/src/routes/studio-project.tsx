import { Archive, ArrowRight, Camera, CircleCheck, Circle, Eye, FileBox, Import, Trash2, Video } from 'lucide-react';
import { useActionState, useEffect, useMemo, useRef, useState } from 'react';
import { useLoaderData } from 'react-router';
import { Alert, Breadcrumb, Button, NativeSelect, useToast } from 'ultima-ds';
import { deleteProject, saveSnapshot, setDefaultView, setProjectStatus, updateProject, type ActionState } from '@/actions/studio';
import { StepImagesField } from '@/components/assembly/StepImagesField';
import { PublishButton } from '@/components/studio/PublishButton';
import { VisibilityChoice } from '@/components/studio/VisibilityChoice';
import { ShareButton } from '@/components/ShareButton';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { ProjectCard } from '@/components/ProjectCard';
import { ActionButton } from '@/components/studio/ActionButton';
import { agoText, bytes, ConversionSteps } from '@/components/studio/Bits';
import { ModelPreview, type PreviewHandle } from '@/components/studio/ModelPreview';
import { InstructionsVersions } from '@/components/guide/InstructionsVersions';
import { CoverGallery, LinksField, ModelUpload, UnpublishedChanges } from '@/components/studio/ProjectEditor';
import { ExternalLinks } from '@/components/studio/ExternalLinks';
import { PermissionFields, ProjectFields } from '@/components/studio/ProjectFields';
import { useUnsavedGuard } from '@/components/studio/UnsavedGuard';
import { RefreshWhile } from '@/components/studio/RefreshWhile';
import { StatusTag } from '@/components/studio/StatusTag';
import { Term } from '@/components/studio/Term';
import { apiClientLoader } from '@/lib/api';
import { studioTitle } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import { Tag } from '@/ui';
import { viewerRef } from '@api/lib/view';
import { useT, type T } from '@/lib/i18n';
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
function matchLine(t: T, v: { partCount: number | null; capabilities: { partSelection: boolean } | null; unmatched: { undrawn: number; skipped: { count: number }[] } | null }) {
  const n = v.partCount ?? 0; const u = v.unmatched;
  if (!u) return v.capabilities?.partSelection ? t('{parts} · unmatched parts weren’t counted for this version', { parts: t.plural(n, 'part') }) : t('Some bricks couldn’t be matched · not counted for this version');
  const skipped = u.skipped.reduce((a, s) => a + s.count, 0);
  const left = skipped ? ` · ${t('{parts} left out', { parts: t.plural(skipped, 'unknown part') })}` : '';
  return `${t('{done} of {n} parts mapped', { done: n - u.undrawn, n })}${left}`;
}

export default function EditProject() {
  const { p, own, links, created, openPins, pdfs, draftCover, changes, versions, viewer, externalLinks } = useLoaderData<typeof clientLoader>();
  const pending = changes?.count ? changes : null;
  const router = useRouter(); const { toast } = useToast(); const t = useT();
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
    if (r?.ok) { toast({ title: t('Changes saved'), tone: 'success' }); setGen((g) => g + 1); }
    return r;
  }, undefined);
  // 창을 닫거나 다른 화면으로 가기 전에 묻는다 (04-04)
  const guard = useUnsavedGuard(changed.length > 0);

  const title = now.title ?? p.title;
  const card = useMemo(() => ({ id: p.id, title: title || t('Untitled project'), category: now.category ?? p.category, kind: ((now.kind ?? p.kind) === 'buildable' ? 'buildable' : 'showcase') as 'buildable' | 'showcase',
    cover: draftCover, owner: viewerRef(viewer), has3d: !!p.current?.capabilities?.view3d, saved: false, status: p.status, visibility: p.visibility, updatedAt: p.updatedAt }), [p, draftCover, title, now.category, now.kind, viewer, t]);

  return (
    <div key={`${p.id}:${gen}`} className="lf-se" onInput={touch} onChange={touch}>
      <RefreshWhile active={busy} ms={3000} />
      <form id={FORM} ref={form} action={save} hidden />
      {guard.dialog}
      <div className="lf-row lf-row--between lf-row--wrap lf-se__head">
        <Breadcrumb items={[{ label: t('Projects'), href: '/studio/projects' }, { label: p.title }]} />
        <div className="lf-row"><StatusTag status={p.status} visibility={p.visibility} />{pending && <Tag color="warning" dot>{t.plural(pending.count, 'unpublished change')}</Tag>}<LinkButton href={`/studio/import/new?project=${p.id}`} size="sm" variant="ghost" icon={<Import size={16} />}>{t('Import to this project')}</LinkButton><LinkButton href={`/projects/${p.id}`} size="sm" icon={<Eye size={16} />}>{t('Preview')}</LinkButton></div>
      </div>
      {p.tags.includes('sample') && <Alert tone="info" title={t('This is a sample project')}>{t('Look around, change anything, or delete it. It stays a private draft that only you can see, and it doesn’t count toward your getting-started steps.')}</Alert>}
      {created && <Alert tone="success" title={t('Project created')}>{t('Add photos and upload your model below. It stays a draft until you publish.')}</Alert>}
      {state?.error && <Alert tone="danger" title={state.error} />}

      <div className="lf-se__grid">
        <div className="lf-stack" style={{ gap: 16, minWidth: 0 }}>
          {pending && <UnpublishedChanges projectId={p.id} changes={pending} />}
          <section className="lf-panel lf-stack lf-se__card" aria-label={t('Basics')}>
            <div><h2 className="lf-h2">{t('Basics')}</h2><p className="lf-caption">{t('Shown on the project page and in the gallery.')}</p></div>
            <ProjectFields v={p} form={FORM} onChange={touch} />
            <CoverGallery projectId={p.id} media={own} coverId={draftCover?.id ?? null} changes={pending} />
            <InstructionsVersions projectId={p.id} pdfs={pdfs} versions={versions} />
          </section>

          <LinksField projectId={p.id} links={links} />
          <ExternalLinks projectId={p.id} links={externalLinks} />

          <section className="lf-panel lf-stack lf-se__card" aria-label={t('Model')}>
            <div className="lf-row lf-row--between">
              <div><h2 className="lf-h2"><Term k="conversion">{t('Model')}</Term></h2><p className="lf-caption">{t('3D view and part selection come from the conversion result.')}</p></div>
              <Link href={`/studio/projects/${p.id}/versions`} className="lf-row lf-caption" style={{ gap: 4, fontWeight: 500 }}>{t('Manage versions')} <ArrowRight size={14} /></Link>
            </div>
            {latest && (latest.status === 'uploaded' || latest.status === 'converting' || latest.status === 'failed') && (
              <div className="lf-se__conv">
                <div className="lf-row lf-row--between"><b style={{ fontWeight: 500 }}>{latest.status === 'failed' ? t('v{v} upload stopped', { v: latest.number }) : t('Uploading v{v}', { v: latest.number })}</b>
                  {latest.status === 'failed' ? <Tag color="danger" dot>{t('Failed')}</Tag> : <Tag color="warning" dot>{t('Converting')}</Tag>}</div>
                <ConversionSteps c={latest} />
                {latest.status === 'failed' && <p className="lf-caption">{latest.failure?.message} <Link href={`/studio/projects/${p.id}/versions`} className="lf-link">{t('See what to do')}</Link></p>}
              </div>
            )}
            {sel && (
              <>
                <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>
                  <span className="lf-se__file"><FileBox size={16} /><span><b>{sel.fileName}</b><span className="lf-caption">{bytes(sel.fileBytes)}</span></span></span>
                  <Term k="version">{''}</Term><NativeSelect aria-label={t('Version')} value={sel.id} onChange={(e) => setShown(e.target.value)} className="lf-se__ver">
                    {ready.map((r) => <option key={r.id} value={r.id}>v{r.number}{r.isCurrent ? ` · ${t('current')}` : ''}{r.label ? ` — ${r.label}` : ''}</option>)}
                  </NativeSelect>
                  {sel.isCurrent ? <Tag color="success" dot>{p.status === 'published' ? t('Published') : t('Ready')}</Tag> : <Tag color="neutral">{t('Snapshot')}</Tag>}
                </div>
                {sel.capabilities?.view3d && (
                  <ModelPreview key={sel.id} revisionId={sel.id} handle={stage} height={300} camera={sel.camera}>
                    {/* 기본 시점 (05-06): 프로젝트 3D 탭 · 이 버전을 붙인 게시물이 이 시점으로 열린다 */}
                    <button type="button" className="lf-mp__btn" onClick={async () => {
                      const cam = stage.current?.camera(); if (!cam) return;
                      const r = await setDefaultView(sel.id, cam); toast({ title: r?.error ?? r?.message ?? t.ctx('Saved', 'toast'), tone: r?.error ? 'danger' : 'success' }); router.refresh();
                    }}><Video size={14} />{t('Set as default view')}</button>
                    {sel.camera && <button type="button" className="lf-mp__btn" onClick={async () => {
                      const r = await setDefaultView(sel.id, null); toast({ title: r?.error ?? r?.message ?? t.ctx('Saved', 'toast'), tone: r?.error ? 'danger' : 'success' }); router.refresh();
                    }}>{t('Use automatic view')}</button>}
                    <button type="button" className="lf-mp__btn" onClick={async () => {
                      const shot = stage.current?.snapshot(); if (!shot) return;
                      const r = await saveSnapshot(p.id, shot, true); toast({ title: r?.error ?? r?.message ?? t.ctx('Saved', 'toast'), tone: r?.error ? 'danger' : 'success' }); router.refresh();
                    }}><Camera size={14} />{t('Use this view as cover')}</button>
                  </ModelPreview>
                )}
                <div className="lf-se__caps">
                  {([
                    [t('3D view'), sel.capabilities?.view3d ? t('Converted to GLTF') : t('Not available for this file'), !!sel.capabilities?.view3d],
                    [t('Part selection'), matchLine(t, sel), !!sel.capabilities?.partSelection],
                    [t('3D comments'), !p.permissions.allow3dComments ? t('Turned off below') : sel.capabilities?.partSelection ? t('Pins attach to parts') : t('Needs part selection'), !!sel.capabilities?.partSelection && p.permissions.allow3dComments],
                  ] as const).map(([name, d, on]) => (
                    <div key={name} className="lf-se__cap"><div><div className="lf-se__rowtitle">{name}</div><div className="lf-caption">{d}</div></div>{on ? <Tag color="success" dot>{t('Available')}</Tag> : <Tag color="neutral" dot>{t('Off')}</Tag>}</div>
                  ))}
                </div>
                {/* 10-04: 단계마다 그림 (선택) */}
                {sel.capabilities?.steps && <StepImagesField key={`steps-${sel.id}`} revisionId={sel.id} />}
              </>
            )}
            <ModelUpload projectId={p.id} first={versions.length === 0} />
            <div className="lf-se__litor">
              <div><div className="lf-row" style={{ gap: 8 }}><span className="lf-se__rowtitle">{t('Open in Litor')}</span><Tag color="neutral">{t('Soon')}</Tag></div><div className="lf-caption">{t('Edit this model in the Litor desktop app · compatible models only')}</div></div>
              <Button size="sm" variant="ghost" disabled>{t('Open in Litor')}</Button>
            </div>
          </section>

          <section className="lf-panel lf-stack lf-se__card" aria-label={t('Visibility and permissions')}>
            <div><h2 className="lf-h2">{t('Rights & permissions')}</h2><p className="lf-caption">{t('Showing your work on Lefa is the only thing it allows by default. Everything else is your choice, one by one.')}</p></div>
            <PermissionFields p={p.permissions} kind={p.kind} form={FORM} onChange={touch} rights={p.rights} published={!!p.publishedAt} ready={p.buildable} />
          </section>

          <section className="lf-se__danger" aria-label={t('Delete project')}>
            <div><div className="lf-se__rowtitle">{t('Delete this project')}</div><p className="lf-caption">{t('Deletes its versions, photos, pinned comments and feedback. Posts stay but lose the link.')}</p></div>
            <ActionButton variant="danger" icon={<Trash2 size={14} />} confirm={t('Delete “{title}”? This can’t be undone.', { title: p.title })} action={deleteProject.bind(null, p.id)}>{t('Delete')}</ActionButton>
          </section>
        </div>

        <aside className="lf-stack lf-se__rail" style={{ gap: 16 }}>
          <section className="lf-panel lf-stack" aria-label={t('Gallery preview')} style={{ gap: 12 }}>
            <h2 className="lf-h2" style={{ fontSize: 16 }}>{t('Gallery preview')}</h2>
            <div inert className="lf-se__preview"><ProjectCard p={card} /></div>
          </section>
          <section className="lf-panel lf-stack" aria-label={t('Publishing')} style={{ gap: 10 }}>
            <h2 className="lf-h2" style={{ fontSize: 16 }}>{t('Publishing')}</h2>
            <dl className="lf-se__facts">
              <dt>{t('Status')}</dt><dd data-tone={p.status === 'published' ? 'success' : undefined}>{t(p.status[0]!.toUpperCase() + p.status.slice(1))}</dd>
              <dt>{t('Visible to')}</dt><dd>{p.status === 'published' && p.visibility === 'unlisted' ? t('Anyone with the link') : VISIBLE[p.status] && t(VISIBLE[p.status]!)}</dd>
              <dt><Term k="pins">{t('3D comments')}</Term></dt><dd>{t('{n} open', { n: openPins })}</dd>
              <dt>{t('Last saved')}</dt><dd>{agoText(t, p.updatedAt)}</dd>
              {pending && <><dt>{t('Not published')}</dt><dd data-tone="warning">{t.plural(pending.count, 'change')}</dd></>}
            </dl>
            {p.status === 'published' && <p className="lf-caption">{t('Photos, the cover and the instructions PDF go live when you publish changes. Text fields and settings save straight away.')}</p>}
            {p.status !== 'published' && (
              <div className="lf-stack" style={{ gap: 6 }}>
                <span className="lf-caption">{t('Before you publish')}</span>
                <ul className="lf-gs-list" aria-label={t('Before you publish')}>
                  {([[t('A title'), !!title.trim()], [t('A category'), !!(now.category ?? p.category)], [t('A cover photo'), !!draftCover], [t('A 3D model (optional)'), !!p.current]] as [string, boolean][]).map(([l, ok]) => (
                    <li key={l} data-ok={ok || undefined}>{ok ? <CircleCheck size={16} /> : <Circle size={16} />}{l}</li>
                  ))}
                </ul>
                <span className="lf-caption"><Term k="draft">{t('Drafts are private until you publish.')}</Term></span>
              </div>
            )}
            <VisibilityChoice id={p.id} status={p.status} visibility={p.visibility} />
            <div className="lf-row lf-row--wrap">
              {p.status === 'published'
                ? <ActionButton action={setProjectStatus.bind(null, p.id, 'draft')}>{t('Unpublish…')}</ActionButton>
                : <PublishButton id={p.id} needsRights={!p.rights && !p.publishedAt} visibility={p.visibility} />}
              {p.status === 'published' && p.visibility !== 'private' && <ShareButton path={`/projects/${p.id}`} label={t('Copy link')} variant="secondary" />}
              {p.status !== 'archived' && <ActionButton variant="ghost" icon={<Archive size={14} />} action={setProjectStatus.bind(null, p.id, 'archived')}>{t('Archive project')}</ActionButton>}
            </div>
          </section>
        </aside>
      </div>

      {changed.length > 0 && (
        <div className="lf-se__savebar" role="region" aria-label={t('Unsaved changes')}>
          <span className="lf-row" style={{ gap: 8 }}><span className="lf-se__dot" />{t('Unsaved changes · {fields}', { fields: changed.map((k) => t(LABEL[k]!)).join(', ') })}</span>
          <div className="lf-row"><Button variant="ghost" onClick={() => setGen((g) => g + 1)}>{t('Discard')}</Button><Button variant="primary" type="submit" form={FORM} loading={saving}>{t('Save changes')}</Button></div>
        </div>
      )}
    </div>
  );
}
