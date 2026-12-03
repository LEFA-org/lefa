import { AlertTriangle, Archive, ArrowLeft, ArrowRight, Box, Camera, CircleCheck, Circle, Copy, Download, ExternalLink, Eye, FileBox, Globe, Import, Info, Link2, Lock, Maximize, Plus, Trash2 } from 'lucide-react';
import { useActionState, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useLoaderData, type ShouldRevalidateFunctionArgs } from 'react-router';
import { Alert, Breadcrumb, Button, NativeSelect, Tab, TabList, Tabs, useToast } from 'ultima-ds';
import { deleteProject, saveSnapshot, setDefaultView, setProjectStatus, updateProject, type ActionState } from '@/actions/studio';
import { StepImagesField } from '@/components/assembly/StepImagesField';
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
import { ExternalLinks, linkIcon } from '@/components/studio/ExternalLinks';
import { BackgroundField, KindField, PermissionFields, ProjectFields, RightsCheck, RotateFields, WhoSelect } from '@/components/studio/ProjectFields';
import { useUnsavedGuard } from '@/components/studio/UnsavedGuard';
import { RefreshWhile } from '@/components/studio/RefreshWhile';
import { StatusTag } from '@/components/studio/StatusTag';
import { Term } from '@/components/studio/Term';
import { apiClientLoader } from '@/lib/api';
import { studioTitle } from '@/lib/meta';
import { usePathname, useRouter, useSearchParams } from '@/lib/navigation';
import { Tag } from '@/ui';
import { viewerRef } from '@api/lib/view';
import { useT, type T } from '@/lib/i18n';
import type { load } from '@api/loaders/studio-project';

export const clientLoader = apiClientLoader<typeof load>('studio-project');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('Edit project');

const FORM = 'project-form';
// 저장 막대에 보여 줄 이름
const LABEL: Record<string, string> = { title: 'Title', description: 'Description', category: 'Category', tags: 'Tags', autoRotate: 'Auto-rotate', rotateSpeed: 'Speed', background: 'Background', kind: 'Project type', viewModel: '3D model access', viewParts: 'Parts list access', sourceFile: 'Source file', allowDownloads: 'Downloads', allowComments: 'Comments', allow3dComments: '3D comments', license: 'License' };
// 편집기 탭 (S1 · D1): 주소는 그대로 두고 ?tab=으로 고른다 (처음 탭은 주소에 적지 않는다)
const TABS = [['overview', 'Overview'], ['showcase', 'Showcase'], ['parts', 'Parts'], ['links', 'Links'], ['publish', 'Publish']] as const;
type TabKey = (typeof TABS)[number][0];
// 저장 막대의 칸이 어느 탭에 있는지 — 다른 탭에서 고친 것도 그 탭에 점으로 보인다
const FIELD_TAB: Record<string, TabKey> = { title: 'overview', description: 'overview', category: 'overview', tags: 'overview', autoRotate: 'showcase', rotateSpeed: 'showcase', background: 'showcase', kind: 'parts', viewParts: 'parts', viewModel: 'publish', sourceFile: 'publish', allowDownloads: 'publish', allowComments: 'publish', allow3dComments: 'publish', license: 'publish' };
const VISIBLE: Record<string, string> = { published: 'Everyone', draft: 'Only you', private: 'Only you', archived: 'Only you' };

function snapshotOf(form: HTMLFormElement | null): Record<string, string> {
  if (!form) return {};
  const d = new FormData(form); const out: Record<string, string> = {};
  for (const k of Object.keys(LABEL)) out[k] = d.getAll(k).map(String).join('|');
  return out;
}

/** 탭만 바뀌면 다시 읽지 않는다 — 고치던 칸 · 3D 미리보기가 그대로 남는다 */
export function shouldRevalidate({ currentUrl, nextUrl, formMethod, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs) {
  const rest = (u: URL) => { const q = new URLSearchParams(u.search); q.delete('tab'); return q.toString(); };
  if (!formMethod && currentUrl.pathname === nextUrl.pathname && currentUrl.searchParams.get('tab') !== nextUrl.searchParams.get('tab') && rest(currentUrl) === rest(nextUrl)) return false;
  return defaultShouldRevalidate;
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
  const { p, own, links, created, openPins, pdfs, draftCover, changes, versions, viewer, externalLinks, parts } = useLoaderData<typeof clientLoader>();
  const pending = changes?.count ? changes : null;
  const router = useRouter(); const { toast } = useToast(); const t = useT();
  const latest = versions[0] ?? null;
  const busy = versions.some((r) => r.status === 'uploaded' || r.status === 'converting');
  const ready = versions.filter((r) => r.status === 'ready');
  const [shown, setShown] = useState('');
  // 고른 버전이 없으면 (처음 · 새 버전이 막 준비됨) 현재 버전을 보여 준다
  const sel = ready.find((r) => r.id === shown) ?? ready.find((r) => r.isCurrent) ?? ready[0] ?? null;
  const stage = useRef<PreviewHandle>(null);

  // ── 탭: 주소의 ?tab= (뒤로 가기 · 새로 고침 · 링크 공유). 패널은 모두 그려 두고 숨긴다 — 탭을 바꿔도 고치던 칸이 남는다
  const sp = useSearchParams(); const path = usePathname();
  const asked = sp.get('tab');
  const tab: TabKey = TABS.find(([k]) => k === asked)?.[0] ?? 'overview';
  const goTab = (k: string) => {
    if (k === tab) return;
    const q = new URLSearchParams(sp); if (k === 'overview') q.delete('tab'); else q.set('tab', k);
    router.push(`${path}${q.size ? `?${q}` : ''}`, { scroll: false });
  };
  // 3D 미리보기는 Showcase를 처음 열 때 불러온다. 고른 탭은 (좁은 화면에서) 탭 줄 안으로 보이게
  const [seen, setSeen] = useState<ReadonlySet<TabKey>>(() => new Set([tab]));
  useEffect(() => setSeen((s) => (s.has(tab) ? s : new Set([...s, tab]))), [tab]);
  useEffect(() => { document.getElementById(`se-tab-${tab}`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [tab]);
  // 저장하려는데 다른 탭의 칸이 비었으면 (제목) 그 탭을 열고 브라우저의 안내를 보여 준다 — 숨은 칸은 안내를 띄우지 못한다
  const recheck = useRef(false);
  useEffect(() => { if (recheck.current) { recheck.current = false; form.current?.reportValidity(); } }, [tab]);
  const saveClick = (e: React.MouseEvent) => {
    const bad = [...(form.current?.elements ?? [])].find((el) => (el as HTMLInputElement).validity && !(el as HTMLInputElement).validity.valid);
    const k = bad?.closest('[role=tabpanel]')?.id.replace('se-panel-', '');
    if (k && k !== tab) { e.preventDefault(); recheck.current = true; goTab(k); }
  };

  // ── 저장 안 한 바뀐 것: 폼의 처음 값과 지금 값을 견준다 (저장 막대의 Discard · Save changes)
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

  // ── 공개 (WE05): 권리 확인 칸과 공개 단추
  const [rightsOk, setRightsOk] = useState(!!p.rights);
  const [publishing, startPublish] = useTransition();
  const publish = (visibility?: 'public' | 'unlisted') => startPublish(async () => {
    const r = await setProjectStatus(p.id, 'published', rightsOk, visibility ?? (p.visibility === 'unlisted' ? 'unlisted' : 'public'));
    toast({ title: t(r?.error ?? r?.message ?? 'Published'), tone: r?.error ? 'danger' : 'success' }); router.refresh();
  });

  const title = now.title ?? p.title;
  const published = p.status === 'published';
  const hasBody = !!draftCover || !!p.current; // 공개하려면 사진(표지)이나 3D 모델 하나
  const checklist: [string, boolean][] = [[t('A title'), !!title.trim()], [t('A cover photo'), !!draftCover], [t('A category'), !!(now.category ?? p.category)], [t('A 3D model (optional)'), !!p.current]];
  const liveLinks = externalLinks.filter((l) => !l.hidden);
  // 탭의 점: 할 일이 남았거나(공개 전 점검 · 멈춘 업로드) 저장 안 한 칸이 그 탭에 있다
  const attention: Partial<Record<TabKey, 'todo' | 'unsaved'>> = {};
  for (const k of changed) attention[FIELD_TAB[k] ?? 'overview'] = 'unsaved';
  if (latest?.status === 'failed') attention.showcase = 'todo';
  if (!published && checklist.slice(0, 3).some(([, ok]) => !ok)) attention.publish = 'todo';
  const panel = (k: TabKey) => ({ role: 'tabpanel', id: `se-panel-${k}`, 'aria-labelledby': `se-tab-${k}`, hidden: tab !== k, className: 'lf-stack lf-se__panel' } as const);
  const card = useMemo(() => ({ id: p.id, title: title || t('Untitled project'), category: now.category ?? p.category, kind: ((now.kind ?? p.kind) === 'buildable' ? 'buildable' : 'showcase') as 'buildable' | 'showcase',
    cover: draftCover, owner: viewerRef(viewer), has3d: !!p.current?.capabilities?.view3d, saved: false, status: p.status, visibility: p.visibility, updatedAt: p.updatedAt }), [p, draftCover, title, now.category, now.kind, viewer, t]);
  const visibleTo = published && p.visibility === 'unlisted' ? t('Anyone with the link') : VISIBLE[p.status] && t(VISIBLE[p.status]!);
  const shareUrl = typeof location === 'undefined' ? `/projects/${p.id}` : `${location.origin}/projects/${p.id}`;

  const galleryPreview = (
    <section className="lf-panel lf-stack" aria-label={t('Gallery preview')} style={{ gap: 12 }}>
      <h2 className="lf-h2" style={{ fontSize: 16 }}>{t('Gallery preview')}</h2>
      <div inert className="lf-se__preview"><ProjectCard p={card} /></div>
    </section>
  );

  return (
    <div key={`${p.id}:${gen}`} className="lf-se" onInput={touch} onChange={touch}>
      <RefreshWhile active={busy} ms={3000} />
      <form id={FORM} ref={form} action={save} hidden />
      {guard.dialog}
      <div className="lf-row lf-row--between lf-row--wrap lf-se__head">
        <Breadcrumb items={[{ label: t('Projects'), href: '/studio/projects' }, { label: p.title }]} />
        {/* 휴대폰 (WEM01-03): ← 제목 · 상태 */}
        <div className="lf-se__mhead"><Link href="/studio/projects" aria-label={t('Back to works')} className="lf-iconlink"><ArrowLeft size={20} /></Link><b className="lf-clamp1">{p.title}</b></div>
        <div className="lf-row lf-se__headtools">
          <StatusTag status={p.status} />{pending && <Tag color="warning" dot>{t.plural(pending.count, 'unpublished change')}</Tag>}
          <Tag color="neutral" dot={false} className="lf-hide-mobile">{published ? t(p.visibility === 'unlisted' ? 'Link-only' : 'Public') : t('Private')}</Tag>
          <span className="lf-hide-mobile"><LinkButton href={`/projects/${p.id}`} size="sm" icon={<Eye size={16} />}>{t('Preview')}</LinkButton></span>
        </div>
      </div>
      {p.tags.includes('sample') && <Alert tone="info" title={t('This is a sample project')}>{t('Look around, change anything, or delete it. It stays a private draft that only you can see, and it doesn’t count toward your getting-started steps.')}</Alert>}
      {created && <Alert tone="success" title={t('Project created')}>{t('Add photos below. Upload your 3D model in Showcase. It stays a draft until you publish.')}</Alert>}
      {state?.error && <Alert tone="danger" title={state.error} />}
      {pending && <UnpublishedChanges projectId={p.id} changes={pending} />}

      <Tabs value={tab} defaultValue="overview" onValueChange={goTab} className="lf-se__tabs">
        <TabList aria-label={t('Project sections')}>
          {TABS.map(([k, l]) => (
            <Tab key={k} value={k} id={`se-tab-${k}`} aria-controls={`se-panel-${k}`}>
              {t(l)}{attention[k] && <span className="lf-se__tabdot" data-tone={attention[k]}><span className="lf-visually-hidden"> · {t(attention[k] === 'todo' ? 'Needs attention' : 'Unsaved changes')}</span></span>}
            </Tab>
          ))}
        </TabList>
      </Tabs>

      {/* ── Overview (WE01): 짧은 기본 정보 · 표지와 갤러리 | 갤러리 미리보기 · 공개 요약 */}
      <div {...panel('overview')}>
        <div className="lf-se__grid">
          <div className="lf-stack" style={{ gap: 16, minWidth: 0 }}>
            <section className="lf-panel lf-stack lf-se__card" aria-label={t('Basics')}>
              <div><h2 className="lf-h2">{t('Basics')}</h2><p className="lf-caption">{t('Shown on the project page and in the gallery.')}</p></div>
              <ProjectFields v={p} form={FORM} onChange={touch} />
              <CoverGallery projectId={p.id} media={own} coverId={draftCover?.id ?? null} changes={pending} />
              <div><LinkButton href={`/studio/import/new?project=${p.id}`} size="sm" variant="ghost" icon={<Import size={16} />}>{t('Import to this project')}</LinkButton></div>
            </section>
            <section className="lf-panel lf-stack lf-se__card" aria-label={t('Instructions')}><InstructionsVersions projectId={p.id} pdfs={pdfs} versions={versions} /></section>
            <LinksField projectId={p.id} links={links} />
          </div>
          <aside className="lf-stack lf-se__rail" style={{ gap: 16 }}>
            {galleryPreview}
            <section className="lf-panel lf-stack" aria-label={t('Publishing')} style={{ gap: 10 }}>
              <h2 className="lf-h2" style={{ fontSize: 16 }}>{t('Publishing')}</h2>
              <dl className="lf-se__facts">
                <dt>{t('Status')}</dt><dd data-tone={published ? 'success' : undefined}>{t(p.status[0]!.toUpperCase() + p.status.slice(1))}</dd>
                <dt>{t('Visible to')}</dt><dd>{visibleTo}</dd>
                <dt>{t('Links')}</dt><dd>{liveLinks.length ? t('{n} on the page', { n: liveLinks.length }) : '—'}</dd>
                <dt><Term k="pins">{t('3D comments')}</Term></dt><dd>{t('{n} open', { n: openPins })}</dd>
                <dt>{t('Last saved')}</dt><dd>{agoText(t, p.updatedAt)}</dd>
                {pending && <><dt>{t('Not published')}</dt><dd data-tone="warning">{t.plural(pending.count, 'change')}</dd></>}
              </dl>
              {published && <p className="lf-caption">{t('Photos, the cover and the instructions PDF go live when you publish changes. Text fields and settings save with Save changes.')}</p>}
              <Button fullWidth onClick={() => goTab('publish')}>{t('Go to Publish')}</Button>
            </section>
          </aside>
        </div>
      </div>

      {/* ── Showcase (WE02 · WE06): 큰 3D | 기본 시점 · 돌기 · 배경 · 못 불러올 때 */}
      <div {...panel('showcase')}>
        <div className="lf-se__grid lf-se__grid--wide">
          <div className="lf-stack" style={{ gap: 16, minWidth: 0 }}>
            {sel?.capabilities?.view3d && seen.has('showcase') ? (
              <div className="lf-stack" style={{ gap: 8 }}>
                <ModelPreview key={sel.id} revisionId={sel.id} handle={stage} height={460} camera={sel.camera} controls speed={(now.rotateSpeed || p.showcase.speed) as 'slow' | 'medium' | 'fast'}
                  background={(now.background || p.showcase.background) as 'studio_light' | 'studio_dark' | 'transparent'} poster={draftCover?.url ?? null}>
                  <button type="button" className="lf-mp__btn" onClick={async () => {
                    const shot = stage.current?.snapshot(); if (!shot) return;
                    const r = await saveSnapshot(p.id, shot, true); toast({ title: r?.error ?? r?.message ?? t.ctx('Saved', 'toast'), tone: r?.error ? 'danger' : 'success' }); router.refresh();
                  }}><Camera size={14} />{t('Use this view as cover')}</button>
                </ModelPreview>
                <p className="lf-caption lf-row" style={{ gap: 6 }}><Info size={14} aria-hidden />{t('Drag to turn, scroll to zoom. The view you set here is what visitors see first.')}</p>
              </div>
            ) : !sel && !busy && (
              <div className="lf-panel lf-se__empty"><span className="lf-fw__icon" aria-hidden><Box size={18} /></span><b>{t('No 3D model yet')}</b><span className="lf-caption">{t('Upload a Studio, LDraw or Litor file below. Photos alone are fine too — this tab is only for the 3D view.')}</span></div>
            )}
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
                    {sel.isCurrent ? <Tag color="success" dot>{published ? t('Published') : t('Ready')}</Tag> : <Tag color="neutral">{t('Snapshot')}</Tag>}
                  </div>
                  <div className="lf-se__caps">
                    {([
                      [t('3D view'), sel.capabilities?.view3d ? t('Converted to GLTF') : t('Not available for this file'), !!sel.capabilities?.view3d],
                      [t('Part selection'), matchLine(t, sel), !!sel.capabilities?.partSelection],
                      [t('3D comments'), !p.permissions.allow3dComments ? t('Turned off in Publish') : sel.capabilities?.partSelection ? t('Pins attach to parts') : t('Needs part selection'), !!sel.capabilities?.partSelection && p.permissions.allow3dComments],
                    ] as const).map(([name, d, on]) => (
                      <div key={name} className="lf-se__cap"><div><div className="lf-se__rowtitle">{name}</div><div className="lf-caption">{d}</div></div>{on ? <Tag color="success" dot>{t('Available')}</Tag> : <Tag color="neutral" dot>{t('Off')}</Tag>}</div>
                    ))}
                  </div>
                  {/* 10-04: 단계마다 그림 (선택) */}
                  {sel.capabilities?.steps && seen.has('showcase') && <StepImagesField key={`steps-${sel.id}`} revisionId={sel.id} />}
                </>
              )}
              <ModelUpload projectId={p.id} first={versions.length === 0} />
              <div className="lf-se__litor">
                <div><div className="lf-row" style={{ gap: 8 }}><span className="lf-se__rowtitle">{t('Open in Litor')}</span><Tag color="neutral">{t('Soon')}</Tag></div><div className="lf-caption">{t('Edit this model in the Litor desktop app · compatible models only')}</div></div>
                <Button size="sm" variant="ghost" disabled>{t('Open in Litor')}</Button>
              </div>
            </section>
          </div>
          <aside className="lf-stack lf-se__side" aria-label={t('Showcase settings')} role="region">
            {/* 기본 시점 (05-06): 프로젝트 3D 탭 · 이 버전을 붙인 게시물이 이 시점으로 열린다. 버전마다 바로 저장 */}
            <section className="lf-panel lf-stack" aria-label={t('Default view')} style={{ gap: 10 }}>
              <h2 className="lf-h2" style={{ fontSize: 16 }}>{t('Default view')}</h2>
              <p className="lf-caption">{t('The angle visitors see when the 3D view opens.')}</p>
              {sel?.capabilities?.view3d ? <>
                <div className="lf-row" style={{ gap: 8 }}>
                  <Button size="sm" variant="primary" leadingIcon={<Maximize size={14} />} onClick={async () => {
                    const cam = stage.current?.camera(); if (!cam) return;
                    const r = await setDefaultView(sel.id, cam); toast({ title: r?.error ?? r?.message ?? t.ctx('Saved', 'toast'), tone: r?.error ? 'danger' : 'success' }); router.refresh();
                  }}>{t('Use this angle')}</Button>
                  {sel.camera && <Button size="sm" variant="secondary" onClick={async () => {
                    const r = await setDefaultView(sel.id, null); toast({ title: r?.error ?? r?.message ?? t.ctx('Saved', 'toast'), tone: r?.error ? 'danger' : 'success' }); router.refresh(); stage.current?.reset();
                  }}>{t('Reset')}</Button>}
                </div>
                <span className="lf-caption lf-row" style={{ gap: 6 }}>{sel.camera ? <><CircleCheck size={14} className="lf-ok" aria-hidden />{t('Saved for v{v}', { v: sel.number })}</> : t('Automatic — the whole model, from the front corner')}</span>
              </> : <span className="lf-caption">{t('Upload a 3D model to choose the angle.')}</span>}
            </section>
            <section className="lf-panel lf-stack" aria-label={t('Auto-rotate')} style={{ gap: 10 }}>
              <h2 className="lf-h2" style={{ fontSize: 16 }}>{t('Auto-rotate')}</h2>
              <RotateFields autoRotate={p.showcase.autoRotate} speed={p.showcase.speed} form={FORM} onChange={touch} />
            </section>
            <section className="lf-panel lf-stack" aria-label={t('Background')} style={{ gap: 10 }}>
              <h2 className="lf-h2" style={{ fontSize: 16 }}>{t('Background')}</h2>
              <BackgroundField initial={p.showcase.background} form={FORM} onChange={touch} />
            </section>
            <section className="lf-panel lf-stack" aria-label={t('If the 3D view can’t load')} style={{ gap: 10 }}>
              <h2 className="lf-h2" style={{ fontSize: 16 }}>{t('If the 3D view can’t load')}</h2>
              <p className="lf-caption">{t('Visitors see your cover photo instead, with a Try again button.')}</p>
              {draftCover ? <span className="lf-row" style={{ gap: 12 }}><span className="lf-thumb" style={{ width: 64, height: 48, flex: 'none' }}><img src={draftCover.url} alt="" /></span>{t('Cover photo')}</span>
                : <span className="lf-row lf-caption" style={{ gap: 8 }}>{t('No cover yet.')} <button type="button" className="lf-link" onClick={() => goTab('overview')}>{t('Add one in Overview')}</button></span>}
            </section>
          </aside>
        </div>
      </div>

      {/* ── Parts (WE03): BrickLink에 맞춘 부품 목록 · 내보내기 · 누가 보는지 · 쇼케이스 / 조립 가능 */}
      <div {...panel('parts')}>
        <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12, alignItems: 'flex-end' }}>
          <div className="lf-stack" style={{ gap: 4 }}>
            <h2 className="lf-title" style={{ fontSize: 24 }}>{t('Parts list')}</h2>
            <span className="lf-caption">{parts ? t('From your model, v{v} · read {date}. {pieces} · {unique}.', { v: parts.number, date: t.date(parts.readAt), pieces: t.plural(parts.pieces, 'piece'), unique: t('{n} different parts', { n: t.num(parts.unique) }) }) : t('Upload a 3D model in Showcase to get a parts list.')}</span>
          </div>
          {parts && p.current && (
            <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>
              <a className="ult-button" data-variant="secondary" data-size="sm" href={`/api/projects/${p.id}/missing?all=1&format=bricklink&rev=${p.current.id}`} download><span className="ult-button__icon" aria-hidden><Download size={14} /></span><span className="ult-button__label">{t('Wanted List (XML)')}</span></a>
              <a className="ult-button" data-variant="secondary" data-size="sm" href={`/api/projects/${p.id}/missing?all=1&rev=${p.current.id}`} download><span className="ult-button__icon" aria-hidden><Download size={14} /></span><span className="ult-button__label">CSV</span></a>
              <LinkButton href={`/projects/${p.id}?tab=parts`} size="sm" icon={<Plus size={14} />}>{t('Estimate cost')}</LinkButton>
            </div>
          )}
        </div>
        <div className="lf-se__kpis">
          {parts && ([[t('Matched to BrickLink'), parts.matched, t('Ready to export')], [t('Needs a check'), parts.check, t('Colour or ID is unsure')], [t('Not found'), parts.missing, t('Not in the LDraw library')]] as const).map(([l, n, sub]) => (
            <div key={l} className="lf-panel lf-se__kpi"><span className="lf-caption">{l}</span><b className="lf-sd__num">{t.num(n)}</b><span className="lf-caption">{sub}</span></div>
          ))}
          <div className="lf-panel lf-se__kpi"><span className="lf-caption">{t('Who can see the parts list')}</span><WhoSelect name="viewParts" value={p.permissions.viewParts} label="Who can see the parts list" form={FORM} /><span className="lf-caption">{t('If hidden, the model still shows but part names and numbers don’t.')}</span></div>
        </div>
        {parts && (
          <div className="lf-sp__tablewrap">
            <table className="lf-table lf-se__parts" aria-label={t('Parts list')}>
              <thead><tr><th>{t('Part')}</th><th>{t('Colour')}</th><th style={{ textAlign: 'right' }}>{t('Qty')}</th><th>{t('BrickLink ID')}</th><th>{t('Status')}</th></tr></thead>
              <tbody>{parts.lines.slice(0, 300).map((l) => (
                <tr key={`${l.part}:${l.colour}`}>
                  <td><span className="lf-row" style={{ gap: 10 }}><span className="lf-se__swatch" style={{ background: l.rgb }} aria-hidden /><span><span className="lf-clamp1">{l.name}</span><span className="lf-caption">{l.part}</span></span></span></td>
                  <td>{l.colour}</td><td style={{ textAlign: 'right' }}>{t.num(l.qty)}</td><td>{l.bricklink ?? '—'}</td>
                  <td>{l.status === 'matched' ? <Tag color="success">{t('Matched')}</Tag> : l.status === 'check' ? <Tag color="warning" title={l.note ?? undefined}>{t('Check')}</Tag> : <Tag color="danger">{t('Not found')}</Tag>}</td>
                </tr>
              ))}</tbody>
            </table>
            {parts.lines.length > 300 && <p className="lf-caption" style={{ padding: 12 }}>{t('Showing the 300 most used parts. The exports have all {n}.', { n: parts.lines.length })}</p>}
          </div>
        )}
        <section className="lf-panel lf-stack lf-se__card" aria-label={t('Project type')}>
          <KindField initial={p.kind} form={FORM} onChange={touch} ready={p.buildable} />
        </section>
        <div className="lf-se__note"><Info size={18} aria-hidden /><div><b>{t('Lefa doesn’t sell parts')}</b><p className="lf-caption">{t('Exports use BrickLink part and colour numbers. Lines that need a check carry a note in the file. You buy from BrickLink sellers yourself.')}</p></div></div>
      </div>

      {/* ── Links (WE04): 어디서 더 구할 수 있는지 | 작품 페이지에서 보이는 모습 · 판매 상태 뜻 */}
      <div {...panel('links')}>
        <div className={liveLinks.length ? 'lf-se__grid' : undefined}>
          <div className="lf-stack" style={{ gap: 16, minWidth: 0 }}>
            <div className="lf-se__note"><Info size={18} aria-hidden /><div><b>{t('Where else can people get this?')}</b><p className="lf-caption">{t('Add your store, Rebrickable page or any page. Lefa doesn’t sell or take payment — visitors leave Lefa and go to your page.')}</p></div></div>
            <ExternalLinks projectId={p.id} links={externalLinks} />
          </div>
          {liveLinks.length > 0 && (
            <aside className="lf-stack lf-se__rail" style={{ gap: 16 }}>
              <section className="lf-panel lf-stack" aria-label={t('How it looks on your work page')} style={{ gap: 12 }}>
                <h2 className="lf-h2" style={{ fontSize: 16 }}>{t('How it looks on your work page')}</h2>
                <div className="lf-se__elsewhere">
                  <b>{t('Elsewhere')}</b>
                  {liveLinks.map((l) => { const I = linkIcon(l.kind); return (
                    <span key={l.id} className="lf-row" style={{ gap: 8 }}><I size={14} aria-hidden /><span className="lf-grow lf-clamp1">{l.label}</span>
                      <Tag color={l.kind === 'free' ? 'success' : l.kind === 'paid' ? 'warning' : 'neutral'}>{l.kind === 'free' ? t('Free') : l.kind === 'paid' ? t('Paid') : t.ctx('Not for sale', 'link')}</Tag></span>); })}
                  <span className="lf-caption">{t('Opens another site. Lefa isn’t involved in what happens there.')}</span>
                </div>
              </section>
              <section className="lf-panel lf-stack" aria-label={t('Sale status')} style={{ gap: 8 }}>
                <h2 className="lf-h2" style={{ fontSize: 16 }}>{t('Sale status')}</h2>
                <p className="lf-caption"><b>{t('Free.')}</b> {t('The page gives the files or instructions away.')}</p>
                <p className="lf-caption"><b>{t('Paid.')}</b> {t('The seller charges for it.')}</p>
                <p className="lf-caption"><b>{t('Not for sale.')}</b> {t('You only show the build; the link is for reading or following.')}</p>
              </section>
            </aside>
          )}
        </div>
      </div>

      {/* ── Publish (WE05 · WE05u · WE06): 누가 보는지 · 공개 전 점검과 권리 확인 · 공개 단추 | 공유할 주소 · 갤러리 · 공유 카드 */}
      <div {...panel('publish')}>
        <div className="lf-se__grid">
          <div className="lf-stack" style={{ gap: 16, minWidth: 0 }}>
            {published && p.visibility === 'unlisted' && <Alert tone="info" title={t('Anyone with the link can see this work')}>{t('It won’t appear in search, Explore or on your profile, and search engines are asked not to list it.')}</Alert>}
            <section className="lf-panel lf-stack lf-se__card" aria-label={t('Visibility')}>
              <h2 className="lf-h2">{t('Who can see it')}</h2>
              <VisibilityChoice id={p.id} status={p.status} visibility={p.visibility} />
            </section>
            <section className="lf-panel lf-stack lf-se__card" aria-label={t('Before you publish')}>
              <h2 className="lf-h2">{t('Before you publish')}</h2>
              <ul className="lf-gs-list" aria-label={t('Before you publish')}>
                {checklist.map(([l, ok]) => <li key={l} data-ok={ok || undefined}>{ok ? <CircleCheck size={16} /> : <Circle size={16} />}{l}</li>)}
              </ul>
              <div className="lf-se__sep" />
              <RightsCheck rights={p.rights} published={!!p.publishedAt} form={FORM} onToggle={setRightsOk} />
            </section>
            {!published && !hasBody && (
              <Alert tone="warning" title={t('Add a cover photo or a 3D model first')}>{t('A work needs at least one of them before it can be published.')}</Alert>
            )}
            <div className="lf-row lf-row--wrap lf-se__publishbar">
              {published ? <>
                <ActionButton action={setProjectStatus.bind(null, p.id, 'draft')}>{t('Unpublish…')}</ActionButton>
                {p.visibility === 'unlisted' && <Button variant="secondary" loading={publishing} onClick={() => publish('public')}>{t('Make public')}</Button>}
                {p.visibility !== 'private' && <ShareButton path={`/projects/${p.id}`} label={t('Copy link')} variant="secondary" />}
              </> : <>
                <Button variant="primary" loading={publishing} disabled={!rightsOk || !hasBody} onClick={() => publish()}>{t(p.visibility === 'unlisted' ? 'Publish as Link-only' : 'Publish as Public')}</Button>
                {!hasBody ? <Button variant="secondary" onClick={() => goTab('overview')}>{t('Go to Overview')}</Button> : <LinkButton href={`/projects/${p.id}`}>{t('Preview')}</LinkButton>}
              </>}
            </div>
            <section className="lf-panel lf-stack lf-se__card" aria-label={t('Visibility and permissions')}>
              <div><h2 className="lf-h2">{t('Rights & permissions')}</h2><p className="lf-caption">{t('Showing your work on Lefa is the only thing it allows by default. Everything else is your choice, one by one.')}</p></div>
              <PermissionFields p={p.permissions} form={FORM} />
            </section>
            <section className="lf-se__danger" aria-label={t('Delete project')}>
              <div><div className="lf-se__rowtitle">{t('Delete this project')}</div><p className="lf-caption">{t('Deletes its versions, photos, pinned comments and feedback. Posts stay but lose the link.')}</p></div>
              <span className="lf-row" style={{ gap: 8 }}>
                {p.status !== 'archived' && <ActionButton variant="ghost" icon={<Archive size={14} />} action={setProjectStatus.bind(null, p.id, 'archived')}>{t('Archive project')}</ActionButton>}
                <ActionButton variant="danger" icon={<Trash2 size={14} />} confirm={t('Delete “{title}”? This can’t be undone.', { title: p.title })} action={deleteProject.bind(null, p.id)}>{t('Delete')}</ActionButton>
              </span>
            </section>
          </div>
          <aside className="lf-stack lf-se__rail" style={{ gap: 16 }}>
            {published && p.visibility !== 'private' && (
              <section className="lf-panel lf-stack" aria-label={t('Link to share')} style={{ gap: 10 }}>
                <h2 className="lf-h2" style={{ fontSize: 16 }}>{t('Link to share')}</h2>
                <div className="lf-row lf-se__share"><span className="lf-grow lf-clamp1">{shareUrl.replace(/^https?:\/\//, '')}</span><ShareButton path={`/projects/${p.id}`} label={t('Copy the link')} /></div>
              </section>
            )}
            {galleryPreview}
            <section className="lf-panel lf-stack" aria-label={t('How it looks when shared')} style={{ gap: 10 }}>
              <h2 className="lf-h2" style={{ fontSize: 16 }}>{t('How it looks when shared')}</h2>
              <div className="lf-thumb lf-se__og">{draftCover ? <img src={draftCover.url} alt="" /> : <span className="lf-caption">{t('Add a cover photo to get a picture here.')}</span>}</div>
              <p className="lf-caption">{t('Made from your cover. Shown when the link is shared on X, Slack, messengers and in search results.')}</p>
            </section>
          </aside>
        </div>
      </div>

      {changed.length > 0 && (
        <div className="lf-se__savebar" role="region" aria-label={t('Unsaved changes')}>
          <span className="lf-row" style={{ gap: 8 }}><span className="lf-se__dot" />{t('Unsaved changes · {fields}', { fields: changed.map((k) => t(LABEL[k]!)).join(', ') })}</span>
          <div className="lf-row"><Button variant="ghost" onClick={() => setGen((g) => g + 1)}>{t('Discard')}</Button><Button variant="primary" type="submit" form={FORM} loading={saving} onClick={saveClick}>{t('Save changes')}</Button></div>
        </div>
      )}
    </div>
  );
}
