import { AlertTriangle, Archive, CircleHelp, Clapperboard, ArrowLeft, ArrowRight, Box, Camera, CircleCheck, Circle, Copy, ExternalLink, Eye, FileBox, Globe, Image as ImageIcon, Info, Link2, Lock, Maximize, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useLoaderData, type ShouldRevalidateFunctionArgs } from 'react-router';
import { Alert, Breadcrumb, Button, IconButton, NativeSelect, Tab, TabList, Tabs, useToast } from 'ultima-ds';
import { dismissHint } from '@/actions/settings';
import { saveExternalLinks } from '@/actions/external-links';
import { deleteProject, saveSnapshot, setDefaultView, setProjectStatus, updateProject } from '@/actions/studio';
import { StepImagesField } from '@/components/assembly/StepImagesField';
import { VisibilityChoice } from '@/components/studio/VisibilityChoice';
import { ShareButton } from '@/components/ShareButton';
import { SpotlightTour, type TourStep } from '@/components/SpotlightTour';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { ProjectCard } from '@/components/ProjectCard';
import { ActionButton } from '@/components/studio/ActionButton';
import { agoText, bytes, ConversionSteps } from '@/components/studio/Bits';
import { ModelPreview, type PreviewHandle } from '@/components/studio/ModelPreview';
import { EDGE_LABEL } from '@/components/EdgesControl';
import { isEdgeMode } from '@lefa/viewer/edge-look';
import { InstructionsVersions } from '@/components/guide/InstructionsVersions';
import { PartsEditor } from '@/components/parts/PartsEditor';
import { CoverGallery, LinksField, ModelUpload, UnpublishedChanges } from '@/components/studio/ProjectEditor';
import { ExternalLinks, linkIcon, rowError, rowInput, rowsOf, sameRows, type LinkRow } from '@/components/studio/ExternalLinks';
import { BackgroundField, EdgesField, KindField, PermissionFields, ProjectFields, RightsCheck, RotateFields, WhoSelect } from '@/components/studio/ProjectFields';
import { useUnsavedGuard } from '@/components/studio/UnsavedGuard';
import { RefreshWhile } from '@/components/studio/RefreshWhile';
import { StatusTag } from '@/components/studio/StatusTag';
import { Term } from '@/components/studio/Term';
import { apiClientLoader } from '@/lib/api';
import { studioTitle } from '@/lib/meta';
import { usePathname, useRouter, useSearchParams } from '@/lib/navigation';
import { Tag } from '@/ui';
import { viewerRef } from '@api/lib/view';
import { sendMediaEvent } from '@/lib/events';
import { useT, type T } from '@/lib/i18n';
import { useRoot } from '@/lib/root';
import type { load } from '@api/loaders/studio-project';

export const clientLoader = apiClientLoader<typeof load>('studio-project');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('Edit work');

const FORM = 'project-form';
// 저장 막대에 보여 줄 이름
const LABEL: Record<string, string> = { title: 'Title', description: 'Description', category: 'Category', tags: 'Tags', autoRotate: 'Auto-rotate', rotateSpeed: 'Speed', background: 'Background', edges: 'Edges for visitors', kind: 'Work type', viewModel: '3D model access', viewParts: 'Parts list access', sourceFile: 'Source file', allowDownloads: 'Downloads', allowComments: 'Comments', allow3dComments: '3D comments', license: 'License' };
// 편집기 탭 (S1 · D1): 주소는 그대로 두고 ?tab=으로 고른다 (처음 탭은 주소에 적지 않는다)
const TABS = [['overview', 'Overview'], ['showcase', 'Showcase'], ['parts', 'Parts'], ['links', 'Links'], ['publish', 'Publish']] as const;
type TabKey = (typeof TABS)[number][0];
// 저장 막대의 칸이 어느 탭에 있는지 — 다른 탭에서 고친 것도 그 탭에 점으로 보인다 (links = Links 탭의 줄들, 폼 칸이 아니다)
const FIELD_TAB: Record<string, TabKey> = { links: 'links', title: 'overview', description: 'overview', category: 'overview', tags: 'overview', autoRotate: 'showcase', rotateSpeed: 'showcase', background: 'showcase', edges: 'showcase', kind: 'parts', viewParts: 'parts', viewModel: 'publish', sourceFile: 'publish', allowDownloads: 'publish', allowComments: 'publish', allow3dComments: 'publish', license: 'publish' };
const VISIBLE: Record<string, string> = { published: 'Everyone', draft: 'Only you', private: 'Only you', archived: 'Only you' };
// 휴대폰에서 저장 막대가 늘 아래에 있는 탭 (WEM02 · WEM03). Parts · Publish는 그 탭의 막대(내보내기 · 공개)가 있다
const PHONE_BAR: TabKey[] = ['overview', 'showcase', 'links'];
/** 저장하지 못했을 때 (WE06): 링크 한 줄이 틀림 · 서버가 칸을 거절 · 연결이 끊김. 어느 경우든 고치던 값은 그대로 둔다 */
type SaveFail = { kind: 'links'; error: string; row: string | null; name: string } | { kind: 'fields'; error: string } | { kind: 'network' };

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
  if (!u) return v.capabilities?.partSelection ? t('{parts} · converted before Lefa counted bricks without a 3D shape', { parts: t.plural(n, 'part') }) : t('Some bricks couldn’t be matched to parts · this version didn’t count how many');
  const skipped = u.skipped.reduce((a, s) => a + s.count, 0);
  const left = skipped ? ` · ${t('{parts} left out', { parts: t.plural(skipped, 'unknown part') })}` : '';
  return `${t('{done} of {n} parts can be selected', { done: n - u.undrawn, n })}${left}`;
}

export default function EditProject() {
  const { p, own, links, created, openPins, pdfs, draftCover, changes, versions, viewer, externalLinks, parts, partsVersion, refusedSync, prices, tour } = useLoaderData<typeof clientLoader>();
  const pending = changes?.count ? changes : null;
  const router = useRouter(); const { toast } = useToast(); const t = useT(); const litorUi = useRoot().litor; const mediaV2 = useRoot().mediaV2;
  // 둘러보기: 처음 한 번 저절로 열리고(본 적 없고 아직 공개한 작품이 없을 때), 머리줄의 ? 단추로 언제든 다시 연다. 닫으면(건너뛰기 · 끝) 본 것으로 남긴다
  const [touring, setTouring] = useState(false);
  useEffect(() => { if (tour) setTouring(true); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const tourSteps: TourStep[] = [
    { target: '#se-tab-overview', title: t('Overview'), body: t('The basics: title, description, tags and instructions.') },
    { target: '#se-tab-showcase', title: t.ctx('Showcase', 'tab'), body: t('Photos, the cover and the 3D model. Choose what visitors see first and in which order, and how the 3D view looks.') },
    { target: '#se-tab-parts', title: t('Parts'), body: t('Lefa reads the parts list from your model. Check the lines it isn’t sure about, then export a Wanted list.') },
    { target: '#se-tab-links', title: t('Links'), body: t('Add where people can get the instructions or buy the build: your shop, Rebrickable or a free download.') },
    { target: '#se-tab-publish', title: t('Publish'), body: t('Choose who can see this work, then publish it. A draft stays private until you do.') },
    { target: '.lf-se__savebar', title: t('Save changes'), body: t('Changes in Overview, Showcase and Links are saved together here.') },
  ];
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
  const fields = Object.keys(LABEL).filter((k) => base[k] !== undefined && now[k] !== base[k]);
  // 미리보기는 고르는 중인 방문자용 테두리 (저장 전에도)
  const previewEdges = isEdgeMode(now.edges) ? now.edges : p.showcase.edges;

  // ── Links 탭의 줄 (WE04): 저장 막대로 한 번에 저장한다. 저장한 뒤 다시 읽으면 서버 값으로 맞춘다 (고치는 중이면 그대로)
  const linkBase = useMemo(() => rowsOf(externalLinks), [externalLinks]);
  const [linkRows, setLinkRows] = useState(linkBase);
  const prevBase = useRef(linkBase); const syncLinks = useRef(false);
  useEffect(() => {
    const sync = syncLinks.current; const prev = prevBase.current; // 갱신 함수는 나중에 돈다 — 지금 값을 잡아 둔다
    setLinkRows((cur) => (sync || sameRows(cur, prev) ? linkBase : cur));
    prevBase.current = linkBase; syncLinks.current = false;
  }, [linkBase]);
  const [touched, setTouched] = useState<ReadonlySet<string>>(() => new Set()); // 칸을 떠난 줄 — 그때부터 틀린 것을 보여 준다
  const [showAll, setShowAll] = useState(false); // 저장을 누른 뒤에는 모든 줄
  const [fail, setFail] = useState<SaveFail | null>(null);
  const linksChanged = !sameRows(linkRows, linkBase);
  const linkErrors: Record<string, string> = {};
  for (const r of linkRows) {
    const e = fail?.kind === 'links' && fail.row === r.key ? fail.error : showAll || (touched.has(r.key) && r.url.trim()) ? rowError(r) : null;
    if (e) linkErrors[r.key] = e;
  }
  const badLinks = Object.keys(linkErrors).length;
  const changeRows = (next: LinkRow[]) => {
    setLinkRows(next);
    // 서버가 돌려보낸 줄의 주소를 고치면 그 오류는 내린다
    if (fail?.kind === 'links' && fail.row && next.find((r) => r.key === fail.row)?.url !== linkRows.find((r) => r.key === fail.row)?.url) setFail(null);
  };
  const changed = linksChanged ? [...fields, 'links'] : fields;

  // ── 저장 (WE01 · WE04 · WE06): 링크 줄 → 폼 칸 순서로. 실패하면 고치던 값을 그대로 두고 무엇이 왜 안 됐는지와 다시 해 보기를 보여 준다
  const [saving, startSave] = useTransition();
  const firstBadLink = () => document.querySelector<HTMLInputElement>(`#se-panel-links [aria-invalid="true"], #se-panel-links li[data-invalid] input[data-link-url]`);
  const saveAll = () => {
    if (linksChanged && linkRows.some((r) => rowError(r))) {
      setShowAll(true); setFail(null); goTab('links');
      requestAnimationFrame(() => firstBadLink()?.focus());
      return;
    }
    startSave(async () => {
      try {
        if (linksChanged) {
          // 저장하면서 다시 읽은 줄(서버가 정리한 이름 · 새 id)로 맞춘다 — 다시 읽기가 이 함수보다 먼저 끝날 수도, 나중에 끝날 수도 있다
          syncLinks.current = true;
          const r = await saveExternalLinks(p.id, linkRows.map(rowInput)).catch((e) => { syncLinks.current = false; throw e; });
          if (!r?.ok) {
            syncLinks.current = false;
            const row = r?.row != null ? linkRows[r.row] ?? null : null;
            setFail({ kind: 'links', error: r?.error ?? 'Couldn’t save your links.', row: row?.key ?? null, name: row ? row.label.trim() || row.url.trim() : '' });
            goTab('links'); return;
          }
        }
        if (fields.length) {
          const r = await updateProject(p.id, undefined, new FormData(form.current!));
          if (!r?.ok) { setFail({ kind: 'fields', error: r?.error ?? 'Couldn’t save your changes.' }); return; }
          setGen((g) => g + 1);
        }
        setFail(null); setShowAll(false); setTouched(new Set());
        toast({ title: t('Changes saved'), tone: 'success' });
      } catch { setFail({ kind: 'network' }); } // 연결이 끊겼거나 서버 오류 — 아무것도 잃지 않는다
    });
  };
  const retry = () => form.current?.requestSubmit();
  const discard = () => { setGen((g) => g + 1); setLinkRows(linkBase); setFail(null); setShowAll(false); setTouched(new Set()); };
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
  const hasCategory = !!(now.category ?? p.category);
  // 3D 모델이 있으면 표지 사진은 없어도 공개된다(위 hasBody) — 그때는 "선택"이라고 쓰고 할 일로 세지 않는다
  const coverOptional = !draftCover && !!p.current;
  const checklist: [string, boolean][] = [[t('A title'), !!title.trim()], [t(coverOptional ? 'A cover photo (optional)' : 'A cover photo'), !!draftCover], [t('A category'), hasCategory], [t('A 3D model (optional)'), !!p.current]];
  const liveLinks = externalLinks.filter((l) => !l.hidden);
  // Links 탭 오른쪽 미리보기 (WE04): 고치는 중인 줄 가운데 저장될 수 있는 것 그대로 (숨겨진 것 빼고)
  const draftLinks = linkRows.filter((r) => !r.saved?.hidden && !rowError(r)).map((r) => ({ key: r.key, kind: r.kind, label: r.label.trim() || r.url.replace(/^https?:\/\/(www\.)?/, '').split(/[/?#]/)[0]! }));
  // 탭의 점: 할 일이 남았거나(공개 전 점검 · 멈춘 업로드) 저장 안 한 칸이 그 탭에 있다
  const attention: Partial<Record<TabKey, 'todo' | 'unsaved'>> = {};
  for (const k of changed) attention[FIELD_TAB[k] ?? 'overview'] = 'unsaved';
  if (fail?.kind === 'links' || badLinks) attention.links = 'todo';
  if (latest?.status === 'failed') attention.showcase = 'todo';
  if (!published && (!title.trim() || !hasCategory || !hasBody)) attention.publish = 'todo';
  const panel = (k: TabKey) => ({ role: 'tabpanel', id: `se-panel-${k}`, 'aria-labelledby': `se-tab-${k}`, hidden: tab !== k, className: 'lf-stack lf-se__panel' } as const);
  const card = useMemo(() => ({ id: p.id, title: title || t('Untitled work'), category: now.category ?? p.category, kind: ((now.kind ?? p.kind) === 'buildable' ? 'buildable' : 'showcase') as 'buildable' | 'showcase',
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
      <SpotlightTour open={touring} steps={tourSteps} label={t('Work editor tour')} onClose={() => { setTouring(false); void dismissHint('work_tour'); }} />
      <form id={FORM} ref={form} onSubmit={(e) => { e.preventDefault(); saveAll(); }} hidden />
      {guard.dialog}
      <div className="lf-row lf-row--between lf-row--wrap lf-se__head">
        <Breadcrumb items={[{ label: t('Works'), href: '/studio/projects' }, { label: p.title }]} />
        {/* 휴대폰 (WEM01-03): ← 제목 · 상태 */}
        <div className="lf-se__mhead"><Link href="/studio/projects" aria-label={t('Back to works')} className="lf-iconlink"><ArrowLeft size={20} /></Link><b className="lf-clamp1">{p.title}</b></div>
        <div className="lf-row lf-se__headtools">
          <IconButton variant="ghost" size="sm" aria-label={t('Tour this page')} title={t('Tour this page')} icon={<CircleHelp size={16} />} onClick={() => setTouring(true)} />
          <StatusTag status={p.status} />{pending && <Tag color="warning" dot>{t.plural(pending.count, 'unpublished change')}</Tag>}
          <Tag color="neutral" dot={false} className="lf-hide-mobile">{published ? t(p.visibility === 'unlisted' ? 'Link-only' : 'Public') : t('Private')}</Tag>
          <span className="lf-hide-mobile"><LinkButton href={`/projects/${p.id}`} size="sm" icon={<Eye size={16} />}>{t('Preview')}</LinkButton></span>
          {/* Media Lab v2 (켜져 있을 때): 이 작품으로 영상 프로젝트 만들기 (?source=work&work=) */}
          {mediaV2 && <span className="lf-hide-mobile"><LinkButton href={`/studio/media/new?source=work&work=${p.id}`} onClick={() => sendMediaEvent('media_entry_clicked', { entry: 'work_editor' })} size="sm" icon={<Clapperboard size={16} />}>{t('Make a video')}</LinkButton></span>}
        </div>
      </div>
      {p.tags.includes('sample') && <Alert tone="info" title={t('This is a sample work')}>{t('Look around, change anything, or delete it. It stays a private draft that only you can see, and it doesn’t count toward your getting-started steps.')}</Alert>}
      {created && <Alert tone="success" title={t('Work created')}>{t('Add photos or a 3D model. It stays a draft until you publish.')}</Alert>}
      {(fail?.kind === 'fields' || fail?.kind === 'network') && (
        <Alert tone="danger" title={t('Couldn’t save your changes')}>
          <span className="lf-stack" style={{ gap: 8 }}>
            <span>{fail.kind === 'fields' ? t(fail.error) : t('Check your connection and try again. Your edits are still here.')}</span>
            <span className="lf-row" style={{ gap: 8 }}><Button size="sm" variant="secondary" onClick={retry} loading={saving}>{t('Try again')}</Button></span>
          </span>
        </Alert>
      )}
      {pending && <UnpublishedChanges projectId={p.id} changes={pending} />}

      <Tabs value={tab} defaultValue="overview" onValueChange={goTab} className="lf-se__tabs">
        <TabList aria-label={t('Work sections')}>
          {TABS.map(([k, l]) => (
            <Tab key={k} value={k} id={`se-tab-${k}`} aria-controls={`se-panel-${k}`}>
              {k === 'showcase' ? t.ctx(l, 'tab') : t(l)}{attention[k] && <span className="lf-se__tabdot" data-tone={attention[k]}><span className="lf-visually-hidden"> · {t(attention[k] === 'todo' ? 'Needs attention' : 'Unsaved changes')}</span></span>}
            </Tab>
          ))}
        </TabList>
      </Tabs>

      {/* ── Overview (WE01): 짧은 기본 정보 · 표지와 갤러리 | 갤러리 미리보기 · 공개 요약 */}
      <div {...panel('overview')}>
        <div className="lf-se__grid">
          <div className="lf-stack" style={{ gap: 16, minWidth: 0 }}>
            <section className="lf-panel lf-stack lf-se__card" aria-label={t('Basics')}>
              <div><h2 className="lf-h2">{t('Basics')}</h2><p className="lf-caption">{t('Shown on the work page and in the gallery.')}</p></div>
              <ProjectFields v={p} form={FORM} onChange={touch} />
              {/* 사진 · 표지 · 순서는 사진·3D 탭으로 옮겼다 (Studio IA v2) — 여기는 표지만 보여 주고 그 탭으로 보낸다 */}
              <div className="lf-row lf-se__coverrow">
                <span className="lf-thumb lf-se__coverthumb">{draftCover ? <img src={draftCover.url} alt={t('Cover')} /> : <ImageIcon size={20} aria-hidden />}</span>
                <span className="lf-stack lf-grow" style={{ gap: 2, minWidth: 0 }}>
                  <span className="lf-se__label">{t('Cover')}</span>
                  <span className="lf-caption">{[draftCover ? null : t('No cover yet'), own.length || versions.length ? t('Showcase items · {n}', { n: own.length + (versions.length ? 1 : 0) }) : null].filter(Boolean).join(' · ')}</span>
                </span>
                <Button size="sm" variant="secondary" onClick={() => goTab('showcase')}>{t(draftCover ? 'Change in Showcase' : 'Add in Showcase')}</Button>
              </div>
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
              {published && <p className="lf-caption">{t('New photos, the cover and the instructions PDF reach visitors when you publish changes. Text and settings are saved when you press Save changes.')}</p>}
              <Button fullWidth onClick={() => goTab('publish')}>{t('Go to Publish')}</Button>
            </section>
          </aside>
        </div>
      </div>

      {/* ── 사진·3D (Studio IA v2 · FT-IA-A1 ~ AM3 · WE02 · WE06): 고른 자료의 큰 미리보기 | 전시 자료 목록. 3D 모델을 고르면 3D 미리보기 · 버전 | 방문자용 3D 표시 */}
      <div {...panel('showcase')}>
        <CoverGallery projectId={p.id} media={own} coverId={draftCover?.id ?? null} changes={pending} importHref={`/studio/import/new?project=${p.id}`}
          model={sel ? { number: sel.number, status: 'ready', current: sel.isCurrent, next: latest && latest.id !== sel.id && latest.status !== 'ready' && latest.number > sel.number ? { number: latest.number, failed: latest.status === 'failed' } : null }
            : latest ? { number: latest.number, status: latest.status, current: latest.isCurrent } : null}
          addModel={versions.length === 0 ? <ModelUpload projectId={p.id} first button={own.length ? 'secondary' : 'primary'} /> : null}
          modelStage={sel?.capabilities?.view3d && seen.has('showcase') ? (
            <div className="lf-stack" style={{ gap: 8 }}>
              <ModelPreview key={sel.id} revisionId={sel.id} handle={stage} height={460} camera={sel.camera} controls speed={(now.rotateSpeed || p.showcase.speed) as 'slow' | 'medium' | 'fast'}
                background={(now.background || p.showcase.background) as 'studio_light' | 'studio_dark' | 'transparent'} poster={draftCover?.url ?? null} edges={previewEdges}>
                {/* 방문자용 테두리를 바로 보여 준다 (VE05) */}
                <span className="lf-mp__badge"><Eye size={14} aria-hidden />{t('Preview · Edges {level}', { level: t.ctx(EDGE_LABEL[previewEdges], 'edges') })}</span>
                {/* 지금 각도를 그림으로 (표지) — 모델 · 버전 · 기본 시점은 바뀌지 않는다 */}
                <button type="button" className="lf-mp__btn" onClick={async () => {
                  const shot = stage.current?.snapshot(); if (!shot) return;
                  const r = await saveSnapshot(p.id, shot, true, { revisionId: sel.id }); toast({ title: r?.error ?? r?.message ?? t.ctx('Saved', 'toast'), tone: r?.error ? 'danger' : 'success' }); router.refresh();
                }}><Camera size={14} />{t('Use this view as cover')}</button>
              </ModelPreview>
              <p className="lf-caption lf-row" style={{ gap: 6 }}><Info size={14} aria-hidden />{t('Drag to turn, scroll to zoom. Use this view as cover saves a picture; the model doesn’t change.')}</p>
            </div>
          ) : (
            <div className="lf-panel lf-se__empty"><span className="lf-fw__icon" aria-hidden><Box size={18} /></span>
              <b>{busy ? t('Converting') : sel ? t('No 3D view for this file') : latest ? t('v{v} upload stopped', { v: latest.number }) : null}</b>
              <span className="lf-caption">{busy ? t('You can keep adding photos or switch tabs while it converts. We’ll show it here when it’s ready.') : sel ? t('Not available for this file') : latest?.failure?.message}</span></div>
          )}
          modelPanel={
            <section className="lf-panel lf-stack lf-se__card" aria-label={t('Model')}>
              <div className="lf-row lf-row--between">
                <div><h2 className="lf-h2"><Term k="conversion">{t('Model')}</Term></h2><p className="lf-caption">{t('What works in 3D depends on how well we could read your file.')}</p></div>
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
                    {sel.isCurrent ? <Tag color="success" dot>{published ? t('Published') : t('Ready')}</Tag> : <Tag color="neutral">{t('Not current')}</Tag>}
                  </div>
                  <div className="lf-se__caps">
                    {([
                      [t('3D view'), sel.capabilities?.view3d ? t('Viewable in the browser') : t('Not available for this file'), !!sel.capabilities?.view3d],
                      [t('Part selection'), matchLine(t, sel), !!sel.capabilities?.partSelection],
                      [t('3D comments'), !p.permissions.allow3dComments ? t('Turned off in Publish') : sel.capabilities?.partSelection ? t('Comments can be pinned to single parts') : t('Works only when parts can be selected'), !!sel.capabilities?.partSelection && p.permissions.allow3dComments],
                    ] as const).map(([name, d, on]) => (
                      <div key={name} className="lf-se__cap"><div><div className="lf-se__rowtitle">{name}</div><div className="lf-caption">{d}</div></div>{on ? <Tag color="success" dot>{t('Available')}</Tag> : <Tag color="neutral" dot>{t('Off')}</Tag>}</div>
                    ))}
                  </div>
                  {/* 10-04: 단계마다 그림 (선택) */}
                  {sel.capabilities?.steps && seen.has('showcase') && <StepImagesField key={`steps-${sel.id}`} revisionId={sel.id} />}
                </>
              )}
              {versions.length > 0 && <ModelUpload projectId={p.id} first={false} />}
              {litorUi && (
                <div className="lf-se__litor">
                  <div><div className="lf-row" style={{ gap: 8 }}><span className="lf-se__rowtitle">{t('Open in Litor')}</span><Tag color="neutral">{t('Soon')}</Tag></div><div className="lf-caption">{t('Edit this model in the Litor desktop app · compatible models only')}</div></div>
                  <Button size="sm" variant="ghost" disabled>{t('Open in Litor')}</Button>
                </div>
              )}
            </section>
          }
          modelSide={
            <aside className="lf-stack lf-se__side" aria-label={t('Showcase settings')} role="region">
              <h2 className="lf-h2" style={{ fontSize: 16 }}>{t('3D display for visitors')}</h2>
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
              <section className="lf-panel lf-stack" aria-label={t('Edges for visitors')} style={{ gap: 10 }}>
                <h2 className="lf-h2" style={{ fontSize: 16 }}>{t('Edges for visitors')}</h2>
                <EdgesField initial={p.showcase.edges} form={FORM} onChange={touch} />
              </section>
              <section className="lf-panel lf-stack" aria-label={t('Background')} style={{ gap: 10 }}>
                <h2 className="lf-h2" style={{ fontSize: 16 }}>{t('Background')}</h2>
                <BackgroundField initial={p.showcase.background} form={FORM} onChange={touch} />
              </section>
              <section className="lf-panel lf-stack" aria-label={t('If the 3D view can’t load')} style={{ gap: 10 }}>
                <h2 className="lf-h2" style={{ fontSize: 16 }}>{t('If the 3D view can’t load')}</h2>
                <p className="lf-caption">{t('Visitors see your cover photo instead, with a Try again button.')}</p>
                {draftCover ? <span className="lf-row" style={{ gap: 12 }}><span className="lf-thumb" style={{ width: 64, height: 48, flex: 'none' }}><img src={draftCover.url} alt="" /></span>{t('Cover photo')}</span>
                  : <span className="lf-caption">{t('No cover yet.')} {t('Turn the model to a good angle and press Use this view as cover. It becomes the first picture visitors see.')}</span>}
              </section>
            </aside>
          } />
      </div>

      {/* ── Parts (D3 · PT01 ~ PT06): 부품 확인 · 내보내기 · 어림값 · Litor 버전 상태 | 누가 보는지 · 쇼케이스 / 조립 가능 */}
      <div {...panel('parts')}>
        <PartsEditor projectId={p.id} title={p.title} parts={parts} version={partsVersion} refused={refusedSync} prices={prices} hidden={p.permissions.viewParts !== 'everyone'} onShowcase={() => goTab('showcase')}
          who={<WhoSelect name="viewParts" value={p.permissions.viewParts} label="Who can see the parts list" form={FORM} />} />
        <section className="lf-panel lf-stack lf-se__card" aria-label={t('Work type')}>
          <KindField initial={p.kind} form={FORM} onChange={touch} ready={p.buildable} />
        </section>
      </div>

      {/* ── Links (WE04): 어디서 더 구할 수 있는지 | 작품 페이지에서 보이는 모습 · 판매 상태 뜻 */}
      <div {...panel('links')}>
        <div className={draftLinks.length ? 'lf-se__grid' : undefined}>
          <div className="lf-stack" style={{ gap: 16, minWidth: 0 }}>
            <div className="lf-se__note"><Info size={18} aria-hidden /><div><b>{t('Where else can people get this?')}</b><p className="lf-caption">{t('Add your store, Rebrickable page or any page. Lefa doesn’t sell or take payment — visitors leave Lefa and go to your page.')}</p></div></div>
            {/* 저장하지 못했을 때 (WE06 Links · couldn’t save): 다른 줄은 그대로이고, 고치던 값도 남아 있다 */}
            {fail?.kind === 'links' && (
              <Alert tone="danger" title={t('Couldn’t save your links')}>
                <span className="lf-stack" style={{ gap: 8 }}>
                  <span>{fail.row ? t('“{name}”: {reason} Fix it and save again. Your other links are unchanged.', { name: fail.name || t('Link'), reason: t(fail.error) }) : `${t(fail.error)} ${t('Your links are unchanged.')}`}</span>
                  <span className="lf-row" style={{ gap: 8 }}>
                    {fail.row ? <Button size="sm" variant="secondary" onClick={() => document.querySelector<HTMLInputElement>(`#se-panel-links [data-link-url="${fail.row}"]`)?.focus()}>{t('Fix the link')}</Button>
                      : <Button size="sm" variant="secondary" onClick={retry} loading={saving}>{t('Try again')}</Button>}
                    <Button size="sm" variant="ghost" onClick={() => { setLinkRows(linkBase); setFail(null); setShowAll(false); }}>{t('Discard')}</Button>
                  </span>
                </span>
              </Alert>
            )}
            <ExternalLinks rows={linkRows} onChange={changeRows} errors={linkErrors} onBlurRow={(k) => setTouched((s) => (s.has(k) ? s : new Set([...s, k])))} />
          </div>
          {draftLinks.length > 0 && (
            <aside className="lf-stack lf-se__rail" style={{ gap: 16 }}>
              <section className="lf-panel lf-stack" aria-label={t('How it looks on your work page')} style={{ gap: 12 }}>
                <h2 className="lf-h2" style={{ fontSize: 16 }}>{t('How it looks on your work page')}</h2>
                <div className="lf-se__elsewhere">
                  <b>{t('Elsewhere')}</b>
                  {draftLinks.map((l) => { const I = linkIcon(l.kind); return (
                    <span key={l.key} className="lf-row" style={{ gap: 8 }}><I size={14} aria-hidden /><span className="lf-grow lf-clamp1">{l.label}</span>
                      <Tag color={l.kind === 'free' ? 'success' : l.kind === 'paid' ? 'warning' : 'neutral'}>{l.kind === 'free' ? t('Free') : l.kind === 'paid' ? t('Paid') : t.ctx('Not for sale', 'link')}</Tag></span>); })}
                  <span className="lf-caption">{t('Opens another site. Lefa isn’t involved in what happens there.')}</span>
                </div>
              </section>
              <section className="lf-panel lf-stack" aria-label={t('Sale status')} style={{ gap: 8 }}>
                <h2 className="lf-h2" style={{ fontSize: 16 }}>{t('Sale status')}</h2>
                <p className="lf-caption"><b>{t('Free.')}</b> {t('The page gives the files or instructions away.')}</p>
                <p className="lf-caption"><b>{t('Paid.')}</b> {t('The seller charges for it.')}</p>
                <p className="lf-caption"><b>{t('Not for sale.')}</b> {t('You only show the build here. The link is for reading more or following you.')}</p>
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
              <RightsCheck rights={p.rights} published={!!p.publishedAt} form={FORM} onToggle={setRightsOk} />
            </section>
            {!published && !hasBody && (
              <Alert tone="warning" title={t('Add a cover photo or a 3D model first')}>{t('A work needs at least one of them before it can be published.')}</Alert>
            )}
            <div className="lf-row lf-row--wrap lf-se__publishbar">
              {published ? <>
                <ActionButton action={setProjectStatus.bind(null, p.id, 'draft')}>{t('Unpublish…')}</ActionButton>
                {p.visibility === 'unlisted' && <Button variant="secondary" loading={publishing} onClick={() => publish('public')}>{t('Make public')}</Button>}
              </> : <>
                <Button variant="primary" loading={publishing} disabled={!rightsOk || !hasBody} onClick={() => publish()}>{t(p.visibility === 'unlisted' ? 'Publish as Link-only' : 'Publish as Public')}</Button>
                {!hasBody ? <Button variant="secondary" onClick={() => goTab('showcase')}>{t('Go to Showcase')}</Button> : <LinkButton href={`/projects/${p.id}`}>{t('Preview')}</LinkButton>}
              </>}
            </div>
            <section className="lf-panel lf-stack lf-se__card" aria-label={t('Visibility and permissions')}>
              <div><h2 className="lf-h2">{t('Rights & permissions')}</h2><p className="lf-caption">{t('By default, people can only view your work on Lefa. You choose everything else, one setting at a time.')}</p></div>
              <PermissionFields p={p.permissions} form={FORM} />
            </section>
            <section className="lf-se__danger" aria-label={t('Delete work')}>
              <div><div className="lf-se__rowtitle">{t('Delete this work')}</div><p className="lf-caption">{t('Deletes its versions, photos, pinned comments and feedback. Posts stay but lose the link.')}</p></div>
              <span className="lf-row" style={{ gap: 8 }}>
                {p.status !== 'archived' && <ActionButton variant="ghost" icon={<Archive size={14} />} action={setProjectStatus.bind(null, p.id, 'archived')}>{t('Archive work')}</ActionButton>}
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

      {/* 저장 막대 (WE01 · WE04): 바뀐 칸 · 고칠 링크 수 · 저장 중 · 저장하지 못함(다시 해 보기). 휴대폰(WEM02 · 03)은 Overview · Showcase · Links에 늘 있다 */}
      {(changed.length > 0 || fail || PHONE_BAR.includes(tab)) && (
        <div className="lf-se__savebar" role="region" aria-label={changed.length ? t('Unsaved changes') : t('Save changes')}
          data-idle={!changed.length && !fail ? true : undefined} data-phone={PHONE_BAR.includes(tab) ? true : undefined}>
          {fail ? <span className="lf-se__savestate lf-se__savefail" data-failed role="alert"><AlertTriangle size={16} aria-hidden />{t('Couldn’t save')} · <button type="button" className="lf-link" onClick={retry}>{t('Retry')}</button></span>
            : <span className="lf-row lf-se__savestate" style={{ gap: 8 }} role="status">
              {saving ? t('Saving…') : changed.length > 0 && <><span className="lf-se__dot" />{[t('Unsaved changes · {fields}', { fields: changed.map((k) => t(k === 'links' ? 'Links' : LABEL[k]!)).join(', ') }), badLinks ? t.plural(badLinks, 'link needs fixing', 'links need fixing') : ''].filter(Boolean).join(' · ')}</>}
            </span>}
          <div className="lf-row">
            <Button variant="ghost" onClick={discard} disabled={!changed.length || saving}>{t('Discard')}</Button>
            <Button variant="primary" type="submit" form={FORM} loading={saving} disabled={!changed.length} onClick={saveClick}>
              <span className="lf-se__savewide">{t('Save changes')}</span><span className="lf-se__savenarrow">{tab === 'links' ? t('Save links') : t('Save')}</span>
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
