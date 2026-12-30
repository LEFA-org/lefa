import { AlertTriangle, Archive, BookOpen, CircleHelp, Clapperboard, ArrowLeft, ArrowRight, Box, Camera, ChevronDown, CircleCheck, Circle, Copy, ExternalLink, Eye, FileBox, Globe, Image as ImageIcon, Images, Info, Link2, Lock, Maximize, MoreHorizontal, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useLoaderData, type ShouldRevalidateFunctionArgs } from 'react-router';
import { Alert, Breadcrumb, Button, Dialog, DropdownMenu, IconButton, MenuItem, NativeSelect, Tab, TabList, Tabs, useToast } from 'ultima-ds';
import { dismissHint } from '@/actions/settings';
import { saveExternalLinks } from '@/actions/external-links';
import { copyWork } from '@/actions/work-draft';
import { discardProjectChanges } from '@/actions/studio';
import { readBackup, useAutosave } from '@/components/studio/useAutosave';
import { SaveFailed, SaveStatus } from '@/components/studio/SaveStatus';
import { ConflictDialog } from '@/components/studio/ConflictDialog';
import { MediaCard, StartCards, WorkComposition } from '@/components/studio/WorkPanels';
import { deleteProject, saveSnapshot, setDefaultView, setProjectStatus, updateProject } from '@/actions/studio';
import { PostPhotos } from '@/components/studio/PostPhotos';
import { JournalTab } from '@/components/studio/JournalTab';
import { StepImagesField } from '@/components/assembly/StepImagesField';
import { VisibilityChoice } from '@/components/studio/VisibilityChoice';
import { ShareButton } from '@/components/ShareButton';
import { SpotlightTour, type TourStep } from '@/components/SpotlightTour';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { ProjectCard } from '@/components/ProjectCard';
import { ActionButton } from '@/components/studio/ActionButton';
import { useDeleteWorkAsk } from '@/components/studio/delete-work';
import { agoText, bytes, ConversionSteps } from '@/components/studio/Bits';
import { BuildLogCard } from '@/components/studio/BuildLogCard';
import { FEED_FILTER_ORDER, WorkFeed } from '@/components/studio/WorkFeed';
import { PhotoMode } from '@/components/photo/PhotoMode';
import { PhotoApplyDialog, type PhotoApplied } from '@/components/photo/PhotoApplyDialog';
import { PhotoShots } from '@/components/photo/PhotoShots';
import { usePhotoResults } from '@/components/photo/usePhotoResults';
import { createImageProject, replaceProjectPhoto } from '@/actions/photo-results';
import { editorUrl, howUrl, parseEntry as parsePhotoEntry, sampleOfTags } from '@/lib/photo-ml';
import type { ApplyAs, ShotSnapshot } from '@api/lib/photo';
import { useModelScenes } from '@/components/story/edit/space/ModelScenes';
import { ModelPreview, type PreviewHandle } from '@/components/studio/ModelPreview';
import type { CameraState } from '@lefa/viewer';
import { EDGE_LABEL } from '@/components/EdgesControl';
import { isEdgeMode } from '@lefa/viewer/edge-look';
import { InstructionsVersions } from '@/components/guide/InstructionsVersions';
import { PartsEditor } from '@/components/parts/PartsEditor';
import { CoverGallery, LinksField, ModelUpload, UnpublishedChanges, type ShowcaseSection } from '@/components/studio/ProjectEditor';
import { sectionOf, withSection } from '@/lib/showcase-section';
import { DisplayRows } from '@/components/studio/DisplayRows';
import { ExternalLinks, linkIcon, rowError, rowInput, rowsOf, sameRows, type LinkRow } from '@/components/studio/ExternalLinks';
import { BackgroundField, EdgesField, KindField, PermissionFields, ProjectFields, RightsCheck, RotateFields, WhoSelect, WorkMetaFields } from '@/components/studio/ProjectFields';
import { useUnsavedGuard } from '@/components/studio/UnsavedGuard';
import { RefreshWhile } from '@/components/studio/RefreshWhile';
import { StatusTag } from '@/components/studio/StatusTag';
import { Term } from '@/components/studio/Term';
import { apiClientLoader } from '@/lib/api';
import { studioTitle } from '@/lib/meta';
import { usePathname, useRouter, useSearchParams } from '@/lib/navigation';
import { tutorialActive } from '@/lib/tutorial-state';
import { Tag } from '@/ui';
import { viewerRef } from '@api/lib/view';
import { sendMediaEvent } from '@/lib/events';
import { useT, type T } from '@/lib/i18n';
import { useRoot } from '@/lib/root';
import type { load } from '@api/loaders/studio-project';
import type { FeedFilter } from '@api/lib/studio-feed';
import { entryHref, readReturn, returnKey, type EntryIntent } from '@api/lib/media-entry-config';
import { TURN_TEMPLATE } from '@api/lib/media-recommend';
import { MediaSuggest } from '@/components/studio/MediaSuggest';
import { ApprovalNotice } from '@/components/publication/ApprovalNotice';
import '@/styles/media-apply.css';
import '@/styles/rd-studio.css';

const read = apiClientLoader<typeof load>('studio-project');
// 자동 저장 뒤 다시 읽기가 끊겨도 편집 화면(쓰던 글)을 지킨다: 같은 작품의 마지막 것을 그대로 보여 준다 (작업실이 켜진 화면만)
let last: { path: string; data: Awaited<ReturnType<typeof read>> } | null = null;
export const clientLoader = async (args: Parameters<typeof read>[0]) => {
  const path = new URL(args.request.url).pathname;
  try { const data = await read(args); last = { path, data }; return data; } catch (e) {
    if (e instanceof Error && !args.request.signal.aborted && last?.path === path && last.data.work) return last.data;
    throw e;
  }
};
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('Edit work');

const FORM = 'project-form';
// 저장 막대에 보여 줄 이름
const LABEL: Record<string, string> = { title: 'Title', description: 'Description', category: 'Category', tags: 'Tags', productionMethod: 'Build method', topics: 'Topics', designDiffNote: 'How it differs from the design', autoRotate: 'Auto-rotate', rotateSpeed: 'Speed', background: 'Background', edges: 'Edges for visitors', kind: 'Work type', viewModel: '3D model access', viewParts: 'Parts list access', sourceFile: 'Source file', allowDownloads: 'Downloads', allowComments: 'Comments', allow3dComments: '3D comments', license: 'License' };
// 편집기 탭 (S1 · D1): 주소는 그대로 두고 ?tab=으로 고른다 (처음 탭은 주소에 적지 않는다)
const TABS = [['overview', 'Overview'], ['showcase', 'Showcase'], ['journal', 'Build journal'], ['feed', 'Log & posts'], ['parts', 'Parts'], ['links', 'Links'], ['publish', 'Publish']] as const;
type TabKey = (typeof TABS)[number][0];
// 위쪽 탭 줄에는 사진과 3D 모델이 따로 보인다. 주소는 그대로 ?tab=showcase&section=photos|model (둘 다 같은 패널이고 구역만 다르다)
const VIEW_TABS: readonly (readonly [TabKey | 'photos' | 'model', string])[] = [['overview', 'Overview'], ['photos', 'Photos'], ['model', '3D model'], ['journal', 'Build journal'], ['feed', 'Log & posts'], ['parts', 'Parts'], ['links', 'Links'], ['publish', 'Publish']];
type ViewKey = TabKey | 'photos' | 'model' | 'story';
// 작업실 (CREATOR_SPACE_ENABLED, 시안 5-S02)의 탭 줄: 전시 구성은 따로 있는 화면이다
const WORK_TABS: readonly (readonly [ViewKey, string])[] = [['overview', 'Overview'], ['photos', 'Photos'], ['model', '3D model'], ['story', 'Story'], ['journal', 'Build journal'], ['feed', 'Log & posts'], ['parts', 'Parts'], ['links', 'Links'], ['publish', 'Publish']];
// 저장 막대의 칸이 어느 탭에 있는지 — 다른 탭에서 고친 것도 그 탭에 점으로 보인다 (links = Links 탭의 줄들, 폼 칸이 아니다)
const FIELD_TAB: Record<string, TabKey> = { links: 'links', title: 'overview', description: 'overview', category: 'overview', tags: 'overview', productionMethod: 'overview', topics: 'overview', designDiffNote: 'overview', autoRotate: 'showcase', rotateSpeed: 'showcase', background: 'showcase', edges: 'showcase', kind: 'parts', viewParts: 'parts', viewModel: 'publish', sourceFile: 'publish', allowDownloads: 'publish', allowComments: 'publish', allow3dComments: 'publish', license: 'publish' };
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
  // 탭 · 촬영 화면(mode=photo)만 바뀌면 다시 읽지 않는다 — 고치던 칸 · 3D 미리보기가 그대로 남는다
  const rest = (u: URL) => { const q = new URLSearchParams(u.search); q.delete('tab'); q.delete('section'); q.delete('mode'); q.delete('shot'); q.delete('from'); q.delete('origin'); q.delete('edit'); q.delete('filter'); return q.toString(); };
  const moved = (k: string) => currentUrl.searchParams.get(k) !== nextUrl.searchParams.get(k);
  if (!formMethod && currentUrl.pathname === nextUrl.pathname && (moved('tab') || moved('section') || moved('mode') || moved('shot') || moved('from') || moved('filter')) && rest(currentUrl) === rest(nextUrl)) return false;
  return defaultShouldRevalidate;
}

/** 부품 맞추기 줄 (05-07): litor-pack이 센 그대로. 셀 수 없는 예전 변환본이면 그렇다고 말한다 */
function matchLine(t: T, v: { partCount: number | null; capabilities: { partSelection: boolean } | null; unmatched: { undrawn: number; skipped: { count: number }[] } | null }) {
  const n = v.partCount ?? 0; const u = v.unmatched;
  if (!u) return v.capabilities?.partSelection ? t('{parts}. This version was converted before Lefa counted bricks without a 3D shape.', { parts: t.plural(n, 'part') }) : t('Some bricks couldn’t be matched to parts. This version didn’t count how many.');
  const skipped = u.skipped.reduce((a, s) => a + s.count, 0);
  const left = skipped ? ` · ${t('{parts} left out', { parts: t.plural(skipped, 'unknown part') })}` : '';
  return `${t('{done} of {n} parts can be selected', { done: n - u.undrawn, n })}${left}`;
}

export default function EditProjectRoute() {
  const { p } = useLoaderData<typeof clientLoader>();
  return <EditProject key={p.id} />;
}

function EditProject() {
  const { p, own, links, created, openPins, pdfs, draftCover, changes, versions, viewer, externalLinks, parts, partsVersion, refusedSync, prices, tour, mediaJobs, mediaJobByPhoto, returned, buildLog, storyOn, workMeta, work, publishInfo, composition, approval, scenes } = useLoaderData<typeof clientLoader>();
  const pending = changes?.count ? changes : null;
  const router = useRouter(); const { toast } = useToast(); const t = useT(); const litorUi = useRoot().litor; const mediaV2 = useRoot().mediaV2; const photoOn = useRoot().photoMode; const deleteAsk = useDeleteWorkAsk();
  // 둘러보기: 처음 한 번 저절로 열리고(본 적 없고 아직 공개한 작품이 없을 때), 머리줄의 ? 단추로 언제든 다시 연다. 닫으면(건너뛰기 · 끝) 본 것으로 남긴다
  const [touring, setTouring] = useState(false);
  useEffect(() => { if (tour && !tutorialActive()) setTouring(true); }, []); // eslint-disable-line react-hooks/exhaustive-deps // Studio 튜토리얼 중에는 이 둘러보기가 위에 겹치지 않는다
  const tourSteps: TourStep[] = [
    { target: '#se-tab-overview', title: t('Overview'), body: t('The basics: title, description, tags and instructions.') },
    { target: '#se-tab-photos', title: t('Photos'), body: t('Photos, the cover and the 3D model. Choose what visitors see first and in which order, and how the 3D view looks.') },
    { target: '#se-tab-feed', title: t('Log & posts'), body: t('Photos, build log entries and posts linked to this work in one list, newest first. Open one to edit it.') },
    { target: '#se-tab-parts', title: t('Parts'), body: t('Lefa reads the parts list from your model. Check the lines it isn’t sure about, then export a Wanted list.') },
    { target: '#se-tab-links', title: t('Links'), body: t('Add where people can get the instructions or buy the build: your shop, Rebrickable or a free download.') },
    { target: '#se-tab-publish', title: t('Publish'), body: t('Choose who can see this work, then publish it. A draft stays private until you do.') },
    work ? { target: '[data-testid=work-save]', title: t('Save changes'), body: t('What you change here is saved automatically. Only links have a save button.') }
      : { target: '.lf-se__savebar', title: t('Save changes'), body: t('Changes in Overview, Showcase and Links are saved together here.') },
  ];
  const latest = versions[0] ?? null;
  const busy = versions.some((r) => r.status === 'uploaded' || r.status === 'converting');
  const ready = versions.filter((r) => r.status === 'ready');
  const [shown, setShown] = useState('');
  // 고른 버전이 없으면 (처음 · 새 버전이 막 준비됨) 현재 버전을 보여 준다
  const sel = ready.find((r) => r.id === shown) ?? ready.find((r) => r.isCurrent) ?? ready[0] ?? null;
  const stage = useRef<PreviewHandle>(null);
  // 저장한 3D 장면 (STORY_3D_ENABLED일 때만 scenes가 온다)
  const saved = useModelScenes(p.id, scenes, () => stage.current?.camera() ?? null);

  // ── 탭: 주소의 ?tab= (뒤로 가기 · 새로 고침 · 링크 공유). 패널은 모두 그려 두고 숨긴다 — 탭을 바꿔도 고치던 칸이 남는다
  const sp = useSearchParams(); const path = usePathname();
  const asked = sp.get('tab');
  const tab: TabKey = TABS.find(([k]) => k === asked && (k !== 'journal' || storyOn))?.[0] ?? 'overview';
  // Photo Mode (PHOTO_MODE): 촬영 화면은 이 화면의 같은 상태다 (?tab=showcase&mode=photo). 꺼져 있으면 mode를 무시하고 옛 화면 그대로. 주소를 열어도 촬영 · 저장은 실행되지 않는다
  const entryCam = useRef<CameraState | null>(null);
  // 출발지 (D30): ?origin=media = Media Lab에서 왔다 (PHOTO_MODE · MEDIA_LAB_V2 둘 다 켜져 있을 때만 — 하나라도 꺼지면 옛 화면 그대로). &edit=<이미지 프로젝트> = 편집기에서 다시 촬영하러 왔다
  const via = parsePhotoEntry(sp, photoOn && mediaV2); const mlOrigin = via.origin === 'medialab';
  const photoOpen = photoOn && tab === 'showcase' && sp.get('mode') === 'photo' && !!sel?.capabilities?.view3d;
  // 촬영한 사진 (S5): ?tab=showcase&mode=shots[&shot=<결과 id>][&from=photo]. from=photo = 촬영 화면에서 열었다 (뒤로 가면 거기로). 주소를 열었다고 쓰기 · 지우기는 실행되지 않는다
  const shotsOpen = photoOn && tab === 'showcase' && sp.get('mode') === 'shots';
  const shotId = shotsOpen ? sp.get('shot') : null; const shotsFrom = sp.get('from') === 'photo';
  // 사진·3D 탭의 구역 (D31): ?section=photos|model. 촬영 화면에서 돌아와도 같은 구역으로 (modeUrl이 section을 그대로 둔다)
  const section: ShowcaseSection = sectionOf(sp.get('section'), { hasModel: versions.length > 0, photos: own.length });
  // Log & posts 탭 (work-feed): 거르기는 주소의 ?filter= (기본 all). 사진 줄은 사진 탭에서 그 사진을 고른 채로 연다 (아래 pick)
  const feedFilter: FeedFilter = FEED_FILTER_ORDER.find((f) => f === sp.get('filter')) ?? 'all';
  const setFeedFilter = (f: FeedFilter) => { const q = new URLSearchParams(sp); if (f === 'all') q.delete('filter'); else q.set('filter', f); router.replace(`${path}?${q}`, { scroll: false }); };
  const goSection = (to: ShowcaseSection) => { if (to !== section) router.replace(`${path}?${withSection(sp, to)}`, { scroll: false }); };
  const viewTab: ViewKey = tab === 'showcase' ? section : tab;
  const arrowing = useRef(false); // 화살표로 탭을 지나가는 중인가
  const pickView = (k: string) => { if (k === 'story') router.push(`/studio/projects/${p.id}/story`); else if (k === 'photos' || k === 'model') { if (viewTab !== k) { const q = withSection(sp, k); q.delete('filter'); router.push(`${path}?${q}`, { scroll: false }); } } else goTab(k); };
  const modeUrl = (mode: 'photo' | 'shots' | null, o: { shot?: string | null; from?: boolean } = {}) => {
    const q = new URLSearchParams(sp); q.set('tab', 'showcase'); q.delete('shot'); q.delete('from');
    if (mode) q.set('mode', mode); else q.delete('mode');
    if (mode === 'shots' && o.shot) q.set('shot', o.shot);
    if (mode === 'shots' && o.from) q.set('from', 'photo');
    return `${path}?${q}`;
  };
  const photoUrl = (on: boolean) => modeUrl(on ? 'photo' : null);
  const [restore, setRestore] = useState<{ snapshot: ShotSnapshot } | null>(null);
  const openPhoto = () => { entryCam.current = stage.current?.camera() ?? null; setRestore(null); router.push(photoUrl(true), { scroll: false }); };
  const photoStats = usePhotoResults(p.id, photoOn);
  // 작품에 사용 (S4): 촬영 결과(S3) · 촬영한 사진(S5) 어디서든 같은 비교 화면을 연다. 적용하면 작품 화면(S0)에서 처음 적용한 사진을 고른다
  const [apply, setApply] = useState<{ as: ApplyAs; ids: string[] } | null>(null);
  const [shotsVersion, setShotsVersion] = useState(0); const [want, setWant] = useState<string | null>(null);
  const toWork = (mediaId: string | null) => { setApply(null); setWant(mediaId); const u = new URL(modeUrl(null), 'http://x'); if (mediaId) u.searchParams.set('section', 'photos'); router.push(`${u.pathname}${u.search}`, { scroll: false }); };
  // Media Lab 출발이면 쓴 뒤에도 결과 화면에 머문다 (C4: "표지로 썼어요" + 작품 보기). 작품 편집 출발은 그 작품 화면으로 (E1)
  const [appliedAs, setAppliedAs] = useState<{ as: ApplyAs; resultId: string } | null>(null); const [appliedMedia, setAppliedMedia] = useState<string | null>(null);
  const applied = (a: PhotoApplied) => {
    const rid = apply?.ids[0] ?? ''; setApply(null); setShotsVersion((n) => n + 1); photoStats.refresh(); router.refresh();
    if (mlOrigin && photoOpen) { setAppliedAs({ as: a.as, resultId: rid }); setAppliedMedia(a.firstMediaId); return; }
    toWork(a.firstMediaId);
  };
  const viewWork = () => { setWant(appliedMedia); router.push(`/studio/projects/${p.id}?tab=showcase&section=photos`, { scroll: false }); };
  // 미디어 랩에서 편집 / 편집기에 쓰기: 서버가 하고 (이미지 프로젝트를 만들거나 사진을 바꾼다), 끝나면 편집기로. 문장을 돌려주면 그 오류를 보인다
  const toMedia = async (resultId: string, requestId: string): Promise<string | null> => {
    const r = await createImageProject({ resultId, requestId });
    if ('ok' in r) { router.push(editorUrl(r.projectId)); return null; }
    return r.error ? t(r.error) : '';
  };
  const intoEditor = async (resultId: string): Promise<string | null> => {
    if (!via.editProject) return '';
    const r = await replaceProjectPhoto({ projectId: via.editProject, resultId });
    if ('ok' in r) { router.push(editorUrl(via.editProject)); return null; }
    return r.error ? t(r.error) : '';
  };
  const canOpenRevision = (rid: string) => ready.some((r) => r.id === rid && !!r.capabilities?.view3d);
  const openInShooting = (r: { id: string; snapshot: ShotSnapshot }, revisionId: string | null) => {
    entryCam.current = null; setRestore({ snapshot: r.snapshot }); setShown(revisionId ?? '');
    router.push(modeUrl('photo'), { scroll: false });
  };
  const goTab = (k: string) => {
    if (k === tab) return;
    const q = new URLSearchParams(sp); if (k === 'overview') q.delete('tab'); else q.set('tab', k);
    if (k !== 'feed') q.delete('filter');
    router.push(`${path}${q.size ? `?${q}` : ''}`, { scroll: false });
  };
  // 3D 미리보기는 Showcase를 처음 열 때 불러온다. 고른 탭은 (좁은 화면에서) 탭 줄 안으로 보이게
  const [seen, setSeen] = useState<ReadonlySet<TabKey>>(() => new Set([tab]));
  useEffect(() => setSeen((s) => (s.has(tab) ? s : new Set([...s, tab]))), [tab]);
  useEffect(() => { document.getElementById(`se-tab-${viewTab}`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [viewTab]);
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
  // ── 작업실 (work가 있으면): 저장 단추 없이 자동 저장. 칸의 처음 값은 화면을 연 때의 것으로 고정한다 (다시 읽어도 쓰던 칸이 바뀌지 않게).
  // 이 기기에 남은 저장 못 한 값(boot.restored)이 있으면 그 값으로 그리고 다시 저장한다
  const backupKey = `lefa:work-draft:${viewer.id}:${p.id}`;
  const [boot] = useState(() => {
    if (!work) return null;
    const restored = readBackup(backupKey, work.values);
    const v = { ...work.values, ...Object.fromEntries(Object.entries(restored?.changes ?? {}).map(([k, c]) => [k, c.to])) } as Record<string, unknown>;
    const permissions = Object.fromEntries(Object.entries(v).filter(([k]) => k.startsWith('permissions.')).map(([k, x]) => [k.slice(12), x])) as typeof p.permissions;
    const showcase = { ...p.showcase, ...Object.fromEntries(Object.entries(v).filter(([k, x]) => k.startsWith('showcase.') && x !== null).map(([k, x]) => [k.slice(9), x])) } as typeof p.showcase;
    return { restored,
      p: { ...p, title: v.title as string, description: v.description as string, category: v.category as string, tags: v.tags as string[], kind: v.kind as typeof p.kind, permissions, showcase },
      meta: { productionMethod: v.productionMethod as string | null, topics: v.topics as string[], designDiffNote: v.designDiffNote as string, designReference: v.designReference === true } };
  });
  const fv = boot?.p ?? p;
  const auto = useAutosave({ on: !!work, id: p.id, form, server: work?.values ?? null, savedAt: work?.savedAt ?? p.updatedAt, backupKey, restored: boot?.restored ?? null,
    onSaved: (applied) => {
      if (p.status === 'published' && applied.some((k) => k.startsWith('permissions.'))) toast({ title: t('Applied right away'), tone: 'success' });
      router.refresh();
    } });
  const [compare, setCompare] = useState(false); const [copying, setCopying] = useState(false); const [discarding, setDiscarding] = useState(false);
  useEffect(() => { if (auto.conflict) setCompare(true); }, [auto.conflict]);
  const reopen = () => setTimeout(() => location.reload(), 50);
  const saveCopy = async () => {
    setCopying(true);
    try {
      const r = await copyWork(p.id, Object.fromEntries(Object.entries(auto.mine()).map(([k, to]) => [k, { from: null, to }])));
      if (!('ok' in r)) toast({ title: t(r.error), tone: 'danger' });
      else { auto.forget(); setTimeout(() => location.assign(`/studio/projects/${r.id}`), 50); }
    } catch { toast({ title: t('Couldn’t save your changes'), tone: 'danger' }); } finally { setCopying(false); }
  };
  const [base, setBase] = useState<Record<string, string>>({});
  const [now, setNow] = useState<Record<string, string>>({});
  const [gen, setGen] = useState(0); // 버리기 · 저장 뒤 필드를 처음 값으로 다시 그린다
  useEffect(() => { const s = snapshotOf(form.current); setBase(s); setNow(s); }, [gen, p.updatedAt]);
  const touch = () => requestAnimationFrame(() => { setNow(snapshotOf(form.current)); auto.note(); });
  const fields = Object.keys(LABEL).filter((k) => base[k] !== undefined && now[k] !== base[k]);
  // 미리보기는 고르는 중인 방문자용 테두리 (저장 전에도)
  const previewEdges = isEdgeMode(now.edges) ? now.edges : fv.showcase.edges;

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
  // 작업실에서는 폼 칸이 저절로 저장되니 저장 막대 · 탭의 점은 링크만 본다
  const changed = work ? (linksChanged ? ['links'] : []) : linksChanged ? [...fields, 'links'] : fields;
  const unsaved = changed.length > 0 || auto.dirty.length > 0;

  // ── 저장 (WE01 · WE04 · WE06): 링크 줄 → 폼 칸 순서로. 실패하면 고치던 값을 그대로 두고 무엇이 왜 안 됐는지와 다시 해 보기를 보여 준다
  const [saving, startSave] = useTransition();
  const firstBadLink = () => document.querySelector<HTMLInputElement>(`#se-panel-links [aria-invalid="true"], #se-panel-links li[data-invalid] input[data-link-url]`);
  const badLinkRows = () => {
    if (!linksChanged || !linkRows.some((r) => rowError(r))) return false;
    setShowAll(true); setFail(null); goTab('links');
    requestAnimationFrame(() => firstBadLink()?.focus());
    return true;
  };
  /** 링크 줄 → 폼 칸을 저장한다. 다 됐으면 true (Media Lab으로 가기 전에도 쓴다) */
  const saveNow = async (): Promise<boolean> => {
    try {
      if (linksChanged) {
        // 저장하면서 다시 읽은 줄(서버가 정리한 이름 · 새 id)로 맞춘다 — 다시 읽기가 이 함수보다 먼저 끝날 수도, 나중에 끝날 수도 있다
        syncLinks.current = true;
        const r = await saveExternalLinks(p.id, linkRows.map(rowInput)).catch((e) => { syncLinks.current = false; throw e; });
        if (!r?.ok) {
          syncLinks.current = false;
          const row = r?.row != null ? linkRows[r.row] ?? null : null;
          setFail({ kind: 'links', error: r?.error ?? 'Couldn’t save your links.', row: row?.key ?? null, name: row ? row.label.trim() || row.url.trim() : '' });
          goTab('links'); return false;
        }
      }
      if (work) {
        if (!(await auto.flush())) return false;
      } else if (fields.length) {
        const r = await updateProject(p.id, undefined, new FormData(form.current!));
        if (!r?.ok) { setFail({ kind: 'fields', error: r?.error ?? 'Couldn’t save your changes.' }); return false; }
        setGen((g) => g + 1);
      }
      setFail(null); setShowAll(false); setTouched(new Set());
      if (!work || linksChanged) toast({ title: t('Changes saved'), tone: 'success' });
      return true;
    } catch { setFail({ kind: 'network' }); return false; } // 연결이 끊겼거나 서버 오류 — 아무것도 잃지 않는다
  };
  const saveAll = () => { if (!badLinkRows()) startSave(async () => { await saveNow(); }); };
  const retry = () => form.current?.requestSubmit();
  const discard = () => { setGen((g) => g + 1); setLinkRows(linkBase); setFail(null); setShowAll(false); setTouched(new Set()); };
  // 창을 닫거나 다른 화면으로 가기 전에 묻는다 (04-04)
  // 열어 둔 3D 장면 편집(화면 안)의 입력도 저장 안 한 것이다
  const guard = useUnsavedGuard(unsaved || saved.dirty, work ? async () => !saved.dirty && !linksChanged && (await auto.flush()) : undefined);

  // ── Media Lab 왕복 (Studio IA v2 S7 · FT-IA-C1 · C2 · C5): 가기 전에 이 탭의 고친 것을 저장하고(실패하면 가지 않는다), 돌아올 자리(탭 · 고른 자료 · 스크롤)를 이 탭에 남긴다.
  // 이 작품에 이어진 편집 작업이 있으면 이어서 할지 새로 할지 먼저 묻는다. 돌아오면(15분 안 · TBD) 그 자리를 되살린다 — 적용하지 않았으면 작품은 그대로다
  const [leaveFail, setLeaveFail] = useState<{ href: string; sel: string | null } | null>(null);
  const [asking, setAsking] = useState<{ href: string; sel: string | null; name: string; job: (typeof mediaJobByPhoto)[string] } | null>(null);
  const leaving = useRef(false); // 저장 · 이동 중에 다시 눌러도 한 번만
  const goMedia = (href: string, sel: string | null) => {
    if (leaving.current) return;
    leaving.current = true;
    try { sessionStorage.setItem(returnKey(p.id), JSON.stringify({ tab, sel, y: Math.round(scrollY), at: Date.now() })); } catch { /* 저장소가 막혀 있으면 돌아올 자리만 잃는다 */ }
    sendMediaEvent('media_entry_clicked', { entry: 'work_editor' });
    guard.markSaving();
    // 이동이 막히거나 끊겨 이 화면에 남으면 잠금을 풀어 다시 누를 수 있게 한다 (성공하면 이 화면은 이미 닫혔다)
    void router.pushed(href).catch(() => undefined).then(() => { leaving.current = false; guard.done(); });
  };
  const openMedia = (href: string, sel: string | null = null) => {
    if (leaving.current || saving) return;
    setLeaveFail(null); setAsking(null);
    if (!unsaved) { goMedia(href, sel); return; }
    if (badLinkRows()) { setLeaveFail({ href, sel }); return; }
    startSave(async () => { if (await saveNow()) goMedia(href, sel); else setLeaveFail({ href, sel }); });
  };
  const entry = (intent: EntryIntent, origin: 'showcase' | 'publish', mediaIds: string[] = []) => entryHref({ workId: p.id, intent, origin, mediaIds });
  // 고른 사진을 이미 담은 편집 작업이 있으면 (FT-IA-C2) 그 작업을 이어서 할지 묻는다 — 다른 사진의 작업은 묻지 않는다
  const editInMedia = (m: { id: string }, name: string) => {
    const href = entry(!draftCover || m.id === draftCover.id ? 'cover' : 'gallery', 'showcase', [m.id]);
    const job = mediaJobByPhoto[m.id]; // 줄에 보이는 몇 개가 아니라 이 작품의 작업 전체에서
    if (job) setAsking({ href, sel: m.id, name, job }); else openMedia(href, m.id);
  };
  // 돌아왔을 때: ?item=(적용한 결과)이 먼저, 아니면 남긴 고른 자료 · 스크롤. 한 번 쓰면 지운다
  const [pick, setPick] = useState<string | null>(null);
  // 같은 사진을 두 번 열어도 다시 고르도록 비웠다가 채운다 (CoverGallery는 pick이 바뀔 때만 읽는다)
  const openFeedPhoto = (id: string) => { setPick(null); setTimeout(() => setPick(id), 0); pickView('photos'); };
  // 사진 적용 뒤: 새 목록이 오면 처음 적용한 사진을 고른다 (S4 → S0)
  useEffect(() => { if (want && own.some((m) => m.id === want)) { setPick(want); setWant(null); } }, [want, own]);
  useEffect(() => {
    let back = null;
    try { const key = returnKey(p.id); back = readReturn(sessionStorage.getItem(key), Date.now()); sessionStorage.removeItem(key); } catch { /* 막힌 저장소 */ }
    const item = sp.get('item');
    if (item || back?.sel) setPick(item ?? back!.sel);
    if (back && back.tab !== tab && TABS.some(([k]) => k === back!.tab)) goTab(back.tab);
    if (back?.y) { const y = back.y; requestAnimationFrame(() => requestAnimationFrame(() => scrollTo({ top: y }))); }
  }, [p.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── 공개 (WE05): 권리 확인 칸과 공개 단추
  const [rightsOk, setRightsOk] = useState(!!p.rights);
  const [publishing, startPublish] = useTransition();
  const publish = (visibility?: 'public' | 'unlisted') => startPublish(async () => {
    // 저장하지 않고 게시하면 저장돼 있던 값(3D 보기 권한 등)으로 공개된다 — 화면에서 고른 것을 먼저 저장하고, 저장하지 못하면 게시하지 않는다
    if (changed.length && (badLinkRows() || !(await saveNow()))) return;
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
  const panel = (k: TabKey) => ({ role: 'tabpanel', id: `se-panel-${k}`, 'aria-labelledby': `se-tab-${k === 'showcase' ? section : k}`, hidden: tab !== k, className: 'lf-stack lf-se__panel' } as const);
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
    <div key={`${p.id}:${gen}`} className="lf-se" data-status={p.status} onInput={touch} onChange={touch}>
      <RefreshWhile active={busy} ms={3000} />
      <SpotlightTour open={touring} steps={tourSteps} label={t('Work editor tour')} onClose={() => { setTouring(false); void dismissHint('work_tour'); }} />
      <form id={FORM} ref={form} onSubmit={(e) => { e.preventDefault(); saveAll(); }} hidden />
      {guard.dialog}
      {/* 이미 이 작품에 편집 작업이 있으면 (FT-IA-C2): 이어서 할지 새로 할지 — 둘 다 이 탭을 저장한 뒤 간다 */}
      {photoOpen && sel && (
        <PhotoMode workId={p.id} workTitle={p.title} revisionId={sel.id} revisionNumber={sel.number} entryCamera={entryCam.current ?? sel.camera ?? null} hasCover={!!draftCover} edges={previewEdges}
          restore={restore ?? undefined} onOpenShots={() => router.push(modeUrl('shots', { from: true }), { scroll: false })}
          origin={via.origin} appliedAs={appliedAs} onViewWork={viewWork} {...(mediaV2 ? { onEditInMediaLab: toMedia } : {})} {...(mlOrigin && via.editProject ? { onUseInEditor: intoEditor } : {})}
          {...(sampleOfTags(p.tags) ? {} : { onUseAsCover: (id: string) => setApply({ as: 'cover', ids: [id] }), onAddToGallery: (id: string) => setApply({ as: 'gallery', ids: [id] }) })}
          onExit={() => { if (mlOrigin) { router.push(via.editProject ? editorUrl(via.editProject) : howUrl(p.id, sampleOfTags(p.tags))); return; } if (restore) setShown(''); setRestore(null); router.push(photoUrl(false), { scroll: false }); photoStats.refresh(); }} />
      )}
      {shotsOpen && (
        <PhotoShots workId={p.id} workTitle={p.title} currentNumber={ready.find((r) => r.isCurrent)?.number ?? sel?.number ?? null} shotId={shotId} version={shotsVersion} canOpenRevision={canOpenRevision}
          onBack={() => router.push(shotsFrom ? modeUrl('photo') : modeUrl(null), { scroll: false })}
          onOpenShot={(id) => router.push(modeUrl('shots', { shot: id, from: shotsFrom }), { scroll: false })}
          onUseAsCover={(id) => setApply({ as: 'cover', ids: [id] })} onAddToGallery={(ids) => setApply({ as: 'gallery', ids })}
          onOpenInShooting={openInShooting} onShoot={() => { setRestore(null); entryCam.current = null; router.push(modeUrl('photo'), { scroll: false }); }}
          onViewInWork={toWork} onWorkChanged={() => { photoStats.refresh(); router.refresh(); }} />
      )}
      {photoOn && <PhotoApplyDialog workId={p.id} open={!!apply} as={apply?.as ?? 'gallery'} resultIds={apply?.ids ?? []} onClose={() => setApply(null)} onApplied={applied} onViewInGallery={toWork} />}
      <Dialog open={!!asking} onOpenChange={(o) => { if (!o) setAsking(null); }} size="sm" title={t('{name} already has an edit job', { name: asking?.name ?? '' })}
        description={t('Continue where you left off, or start a new edit from the original photo. We save this tab before Media Lab opens.')}
        footer={<>
          <Button variant="secondary" disabled={saving} onClick={() => asking && openMedia(asking.href, asking.sel)}>{t('Start a new edit')}</Button>
          <Button variant="primary" loading={saving} onClick={() => asking && openMedia(`/studio/media/projects/${asking.job.id}/edit`, asking.sel)}>{t('Continue editing')}</Button>
        </>}>
        {asking && <div className="lf-row" style={{ gap: 12 }}><span className="lf-wjobs__thumb">{asking.job.cover ? <img src={asking.job.cover} alt="" /> : <Clapperboard size={16} aria-hidden />}</span>
          <span className="lf-wjobs__name"><b className="lf-clamp1">{asking.job.title}</b><span className="lf-caption">{t('Edited {ago}', { ago: agoText(t, asking.job.updatedAt) })}</span></span></div>}
      </Dialog>
      {work ? (
        <header className="lf-wk__head">
          <div className="lf-wk__crumb"><Breadcrumb items={[{ label: t('Works'), href: '/studio/projects' }, { label: title || t('Untitled work') }]} /></div>
          <div className="lf-wk__mhead"><Link href="/studio/projects" aria-label={t('Back to works')} className="lf-iconlink"><ArrowLeft size={20} /></Link><b className="lf-clamp1">{title || t('Untitled work')}</b>
            <IconButton variant="ghost" aria-label={t('Tour this page')} title={t('Tour this page')} icon={<CircleHelp size={18} />} onClick={() => setTouring(true)} />
            <Link href={published ? `/projects/${p.id}` : `/projects/${p.id}?preview=1`} aria-label={t('View as a visitor')} className="lf-iconlink"><Eye size={20} /></Link></div>
          <SaveStatus auto={auto} onCompare={() => setCompare(true)} />
          <div className="lf-wk__title"><h1 className="lf-clamp1">{title || t('Untitled work')}</h1><StatusTag status={p.status} />{published && !!publishInfo?.changes && <Tag color="warning" dot>{t.ctx('Editing', 'work status')}</Tag>}</div>
          <div className="lf-wk__actions">
            <IconButton variant="ghost" size="sm" aria-label={t('Tour this page')} title={t('Tour this page')} icon={<CircleHelp size={16} />} onClick={() => setTouring(true)} />
            <LinkButton href={published ? `/projects/${p.id}` : `/projects/${p.id}?preview=1`} icon={<Eye size={16} />}>{t('View as a visitor')}</LinkButton>
            <LinkButton href={`/studio/projects/${p.id}/publish`} variant="primary" icon={<Globe size={16} />}>{t('Check and publish')}</LinkButton>
          </div>
        </header>
      ) : <div className="lf-row lf-row--between lf-row--wrap lf-se__head">
        <Breadcrumb items={[{ label: t('Works'), href: '/studio/projects' }, { label: p.title }]} />
        {/* 휴대폰 (WEM01-03): ← 제목 · 상태 */}
        <div className="lf-se__mhead"><Link href="/studio/projects" aria-label={t('Back to works')} className="lf-iconlink"><ArrowLeft size={20} /></Link><b className="lf-clamp1">{p.title}</b></div>
        <div className="lf-row lf-se__headtools">
          <IconButton variant="ghost" size="sm" aria-label={t('Tour this page')} title={t('Tour this page')} icon={<CircleHelp size={16} />} onClick={() => setTouring(true)} />
          <StatusTag status={p.status} />{pending && <Tag color="warning" dot>{t.plural(pending.count, 'unpublished change')}</Tag>}
          <Tag color="neutral" dot={false} className="lf-hide-mobile">{published ? t(p.visibility === 'unlisted' ? 'Link-only' : 'Public') : t('Private')}</Tag>
          {storyOn && <LinkButton href={`/studio/projects/${p.id}/story`} size="sm" icon={<BookOpen size={16} />}>{t('Story')}</LinkButton>}
          <span className="lf-hide-mobile"><LinkButton href={`/projects/${p.id}`} size="sm" icon={<Eye size={16} />}>{t('Preview')}</LinkButton></span>
        </div>
      </div>}
      {approval && <ApprovalNotice projectId={p.id} approval={approval} />}
      {p.tags.includes('sample') && <Alert tone="info" title={t('This is a sample work')}>{t(p.status === 'draft' ? 'Look around, change anything, or delete it. It stays a private draft that only you can see, and it doesn’t count toward your getting-started steps.' : 'Look around, change anything, or delete it. It doesn’t count toward your getting-started steps.')}</Alert>}
      {created && <Alert tone="success" title={t('Work created')}>{t('Add photos or a 3D model. It stays a draft until you publish.')}</Alert>}
      {leaveFail && (
        <Alert tone="danger" title={t('Couldn’t save your changes')} data-testid="media-leave-failed">
          <span className="lf-stack" style={{ gap: 8 }}>
            <span>{t('We didn’t open Media Lab, so nothing is lost. Try again, or stay here.')}</span>
            <span className="lf-row" style={{ gap: 8 }}>
              <Button size="sm" variant="secondary" loading={saving} onClick={() => openMedia(leaveFail.href, leaveFail.sel)}>{t('Try again')}</Button>
              <Button size="sm" variant="ghost" onClick={() => setLeaveFail(null)}>{t('Stay here')}</Button>
            </span>
          </span>
        </Alert>
      )}
      {!leaveFail && (fail?.kind === 'fields' || fail?.kind === 'network') && (
        <Alert tone="danger" title={t('Couldn’t save your changes')}>
          <span className="lf-stack" style={{ gap: 8 }}>
            <span>{fail.kind === 'fields' ? t(fail.error) : t('Check your connection and try again. Your edits are still here.')}</span>
            <span className="lf-row" style={{ gap: 8 }}><Button size="sm" variant="secondary" onClick={retry} loading={saving}>{t('Try again')}</Button></span>
          </span>
        </Alert>
      )}
      {!work && pending && <UnpublishedChanges projectId={p.id} changes={pending} />}
      {auto.state === 'failed' && <SaveFailed auto={auto} onCopy={() => void saveCopy()} copying={copying} />}
      {work && <ConflictDialog open={compare} onClose={() => setCompare(false)} conflict={auto.conflict} copying={copying} onCopy={() => void saveCopy()}
        onMine={() => { setCompare(false); auto.keepMine(); }} onTheirs={() => { setCompare(false); auto.takeTheirs(); reopen(); }} />}

      <Tabs value={viewTab} defaultValue="overview" onValueChange={pickView} className="lf-se__tabs">
        {/* 스토리는 다른 화면으로 가는 탭: 화살표로 지나갈 때는 초점만 옮기고 Enter · 누르기로만 연다 */}
        <TabList aria-label={t('Work sections')} onKeyDownCapture={(e) => { arrowing.current = /^(Arrow|Home|End)/.test(e.key); }} onPointerDownCapture={() => { arrowing.current = false; }}>
          {(work ? WORK_TABS : VIEW_TABS.filter(([k]) => k !== 'journal' || storyOn)).map(([k, l]) => {
            // 사진 · 3D 모델은 같은 패널을 쓴다. 3D 표시 설정 · 변환 실패의 점은 3D 모델 탭에 붙는다
            const dot = k === 'photos' || k === 'story' ? undefined : attention[k === 'model' ? 'showcase' : k];
            return (
              <Tab key={k} value={k} id={`se-tab-${k}`} aria-controls={`se-panel-${k === 'photos' || k === 'model' ? 'showcase' : k}`}
                {...(k === 'story' ? { onClick: () => { if (!arrowing.current) pickView(k); } } : {})}>
                {work ? t.ctx(l, 'work tab') : t(l)}{dot && <span className="lf-se__tabdot" data-tone={dot}><span className="lf-visually-hidden"> · {t(dot === 'todo' ? 'Needs attention' : 'Unsaved changes')}</span></span>}
              </Tab>
            );
          })}
        </TabList>
      </Tabs>

      {/* ── Overview (WE01): 짧은 기본 정보 · 표지와 갤러리 | 갤러리 미리보기 · 공개 요약 */}
      <div {...panel('overview')}>
        {work && published && publishInfo?.contentPublishedAt && (
          <Alert tone="info" title={t('Visitors see the version published on {date}', { date: t.date(publishInfo.contentPublishedAt, { month: 'long', day: 'numeric' }) })}>{t('What you change here reaches visitors after you check and publish it.')}</Alert>
        )}
        <div className={work ? 'lf-se__grid lf-wk__grid' : 'lf-se__grid'}>
          <div className="lf-stack" style={{ gap: 16, minWidth: 0 }}>
            <section className="lf-panel lf-stack lf-se__card" aria-label={t('Basics')}>
              <div><h2 className="lf-h2">{t('Basics')}</h2><p className="lf-caption">{t('Shown on the work page and in the gallery.')}</p></div>
              <ProjectFields v={fv} form={FORM} onChange={touch} errors={{ title: auto.errors.title, description: auto.errors.description }} />
              {workMeta && <WorkMetaFields v={boot?.meta ?? workMeta} form={FORM} onChange={touch} />}
              <KindField initial={fv.kind} form={FORM} onChange={touch} ready={p.buildable} />
              {/* 사진 · 표지 · 순서는 사진·3D 탭으로 옮겼다 (Studio IA v2) — 여기는 표지만 보여 주고 그 탭으로 보낸다 */}
              {!work && <div className="lf-row lf-se__coverrow">
                <span className="lf-thumb lf-se__coverthumb">{draftCover ? <img src={draftCover.url} alt={t('Cover')} /> : <ImageIcon size={20} aria-hidden />}</span>
                <span className="lf-stack lf-grow" style={{ gap: 2, minWidth: 0 }}>
                  <span className="lf-se__label">{t('Cover')}</span>
                  {!draftCover && <span className="lf-se__covernone">{t('No cover yet')}</span>}
                  {(own.length > 0 || versions.length > 0) && <span className="lf-caption">{t('Showcase items · {n}', { n: own.length + (versions.length ? 1 : 0) })}</span>}
                </span>
                <Button size="sm" variant="secondary" onClick={() => goTab('showcase')}>{t(draftCover ? 'Change in Showcase' : 'Add in Showcase')}</Button>
              </div>}
            </section>
            {work && (own.length || versions.length
              ? <MediaCard photos={own} coverId={draftCover?.id ?? null} version={(ready.find((r) => r.isCurrent) ?? latest)?.number ?? null} viewable={!!p.current?.capabilities?.view3d} go={pickView} />
              : <StartCards go={pickView} />)}
            <BuildLogCard projectId={p.id} total={buildLog.total} rows={buildLog.rows} />
            <section className="lf-panel lf-stack lf-se__card" aria-label={t('Instructions')}><InstructionsVersions projectId={p.id} pdfs={pdfs} versions={versions} /></section>
            <LinksField projectId={p.id} links={links} />
          </div>
          <aside className="lf-stack lf-se__rail" style={{ gap: 16 }}>
            {work && composition && <WorkComposition photos={own.length} version={(ready.find((r) => r.isCurrent) ?? latest)?.number ?? null} info={composition} published={published} changes={publishInfo?.changes ?? 0} go={pickView} />}
            {galleryPreview}
            {!work && <section className="lf-panel lf-stack" aria-label={t('Publishing')} style={{ gap: 10 }}>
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
            </section>}
          </aside>
        </div>
      </div>

      {/* ── 사진·3D (Studio IA v2 · FT-IA-A1 ~ AM3 · WE02 · WE06): 고른 자료의 큰 미리보기 | 전시 자료 목록. 3D 모델을 고르면 3D 미리보기 · 버전 | 방문자용 3D 표시 */}
      <div {...panel('showcase')}>
        <CoverGallery projectId={p.id} media={own} coverId={draftCover?.id ?? null} changes={pending} importHref={`/studio/import/new?project=${p.id}`} pick={pick} onMediaLab={mediaV2 ? editInMedia : undefined} onMake={mediaV2 ? (m) => openMedia(`${entry(!draftCover || m.id === draftCover.id ? 'cover' : 'gallery', 'showcase', [m.id])}&choose=1`, m.id) : undefined}
          section={section} onSection={goSection} modelEditor={saved.editor}
          afterPhotos={<PostPhotos workId={p.id} active={tab === 'showcase' && section === 'photos'} />}
          modelNote={photoOn && photoStats.count > 0 ? t('Shots from the model: {n} · in the gallery: {m}', { n: photoStats.count, m: (photoStats.list?.results ?? []).filter((r) => r.usedIn.gallery || r.usedIn.cover).length }) : null}
          shelf={photoOn && sel?.capabilities?.view3d ? (photoStats.count === 0
            ? <p className="lf-sc__shelf lf-caption lf-row" style={{ gap: 8 }} data-testid="photo-hint"><Camera size={16} aria-hidden />{t(draftCover ? 'No photos yet. Your cover stays as it is; photos you take can join the gallery or replace the cover later.' : 'No photos yet. Turn the model to a good angle and press Shoot from this angle. You can use the photo as the cover.')}</p>
            : null
          ) : (photoOn && busy ? <p className="lf-sc__shelf lf-caption lf-row" style={{ gap: 6 }} data-testid="photo-hint"><Camera size={14} aria-hidden />{t('You can take photos of the model here once it’s ready.')}</p> : null)}
          model={sel ? { number: sel.number, status: 'ready', current: sel.isCurrent, next: latest && latest.id !== sel.id && latest.status !== 'ready' && latest.number > sel.number ? { number: latest.number, failed: latest.status === 'failed' } : null }
            : latest ? { number: latest.number, status: latest.status, current: latest.isCurrent } : null}
          addModel={versions.length === 0 ? <ModelUpload projectId={p.id} first button={own.length ? 'secondary' : 'primary'} /> : null}
          modelStage={sel?.capabilities?.view3d && seen.has('showcase') ? (
            <div className="lf-stack" style={{ gap: 12 }}>
              <ModelPreview key={sel.id} revisionId={sel.id} handle={stage} height={460} camera={sel.camera} controls speed={(now.rotateSpeed || fv.showcase.speed) as 'slow' | 'medium' | 'fast'}
                background={(now.background || fv.showcase.background) as 'studio_light' | 'studio_dark' | 'transparent'} poster={draftCover?.url ?? null} edges={previewEdges}>
                {/* 방문자용 테두리를 바로 보여 준다 (VE05) */}
                <span className="lf-mp__badge"><Eye size={14} aria-hidden />{t('Preview · Edges {level}', { level: t.ctx(EDGE_LABEL[previewEdges], 'edges') })}</span>
              </ModelPreview>
              <p className="lf-caption lf-row" style={{ gap: 6 }}><Info size={14} aria-hidden />{t('Drag to turn, scroll to zoom. Shooting a picture doesn’t change the model.')}</p>
              {/* 카메라 동작은 뷰어 바로 아래에: 촬영(주) · 기본 시점 · ⋯ (이 각도를 표지로 바로) — D31 */}
              <div className="lf-row lf-row--wrap lf-sc__camera" role="group" aria-label={t('Camera actions')}>
                {saved.button}
                {photoOn && <Button variant={saved.button ? 'secondary' : 'primary'} leadingIcon={<Camera size={16} />} onClick={openPhoto} data-testid="photo-open">{t(draftCover ? 'Take more photos' : 'Shoot from this angle')}</Button>}
                {photoOn && photoStats.count > 0 && <Button variant="ghost" leadingIcon={<Images size={16} />} onClick={() => router.push(modeUrl('shots'), { scroll: false })} data-testid="photo-shots-open">{t('Shots {n}', { n: photoStats.count })}</Button>}
                <Button variant="secondary" className="lf-sc__default" leadingIcon={<Maximize size={16} />} onClick={async () => {
                  const cam = stage.current?.camera(); if (!cam) return;
                  const r = await setDefaultView(sel.id, cam); toast({ title: r?.error ?? r?.message ?? t.ctx('Saved', 'toast'), tone: r?.error ? 'danger' : 'success' }); router.refresh();
                }}>{t('Use this angle as default view')}</Button>
                {(() => {
                  const quickCover = async () => {
                    const shot = stage.current?.snapshot(); if (!shot) return;
                    const r = await saveSnapshot(p.id, shot, true, { revisionId: sel.id }); toast({ title: r?.error ?? r?.message ?? t.ctx('Saved', 'toast'), tone: r?.error ? 'danger' : 'success' }); router.refresh();
                  };
                  return photoOn
                    ? <DropdownMenu aria-label={t('More for the 3D view')} width={260} trigger={<IconButton variant="ghost" icon={<MoreHorizontal size={16} />} aria-label={t('More for the 3D view')} data-testid="model-more" />}>
                        <MenuItem className="lf-sc__menuitem" icon={<Camera size={16} />} onClick={quickCover}>{t('Use this view as cover')}</MenuItem>
                      </DropdownMenu>
                    : <Button variant="primary" className="lf-sc__quickcover" leadingIcon={<Camera size={16} />} onClick={quickCover}>{t('Use this view as cover')}</Button>;
                })()}
              </div>
            </div>
          ) : (
            <div className="lf-panel lf-se__empty"><span className="lf-fw__icon" aria-hidden><Box size={18} /></span>
              <b>{busy ? t('Converting') : sel ? t('No 3D view for this file') : latest ? t('v{v} upload stopped', { v: latest.number }) : null}</b>
              <span className="lf-caption">{busy ? t('You can keep adding photos or switch tabs while it converts. We’ll show it here when it’s ready.') : sel ? t('Not available for this file') : latest?.failure && t(latest.failure.message)}</span></div>
          )}
          modelPanel={
            <section className="lf-panel lf-stack lf-se__card" aria-label={t('Model')}>
              <div className="lf-row lf-row--between">
                <div><h2 className="lf-h2"><Term k="conversion">{t('Model')}</Term></h2></div>
                <Link href={`/studio/projects/${p.id}/versions`} className="lf-row lf-caption" style={{ gap: 4, fontWeight: 500 }}>{t('Manage versions')} <ArrowRight size={14} /></Link>
              </div>
              {latest && (latest.status === 'uploaded' || latest.status === 'converting' || latest.status === 'failed') && (
                <div className="lf-se__conv">
                  <div className="lf-row lf-row--between"><b style={{ fontWeight: 500 }}>{latest.status === 'failed' ? t('v{v} upload stopped', { v: latest.number }) : t('Uploading v{v}', { v: latest.number })}</b>
                    {latest.status === 'failed' ? <Tag color="danger" dot>{t('Failed')}</Tag> : <Tag color="warning" dot>{t('Converting')}</Tag>}</div>
                  <ConversionSteps c={latest} />
                  {latest.status === 'failed' && <p className="lf-caption">{latest.failure && t(latest.failure.message)} <Link href={`/studio/projects/${p.id}/versions`} className="lf-link">{t('See what to do')}</Link></p>}
                </div>
              )}
              {sel && (
                <>
                  <div className="lf-sc__filerow">
                    <span className="lf-se__file"><FileBox size={16} /><span><b>{sel.fileName}</b><span className="lf-caption">{bytes(sel.fileBytes)}</span></span></span>
                    <span className="lf-sc__verwrap">
                      <Term k="version">{''}</Term><NativeSelect aria-label={t('Version')} value={sel.id} onChange={(e) => setShown(e.target.value)} className="lf-se__ver">
                        {ready.map((r) => <option key={r.id} value={r.id}>v{r.number}{r.isCurrent ? ` · ${t('current')}` : ''}{r.label ? ` — ${r.label}` : ''}</option>)}
                      </NativeSelect>
                      {sel.isCurrent ? <Tag color="success" dot>{published ? t('Published') : t('Ready')}</Tag> : <Tag color="neutral">{t('Not current')}</Tag>}
                    </span>
                  </div>
                  <p className="lf-caption">{sel.capabilities?.view3d ? t('Viewable in the browser') : t('Not available for this file')} · {matchLine(t, sel)}</p>
                  {/* 기능 표 · 단계 그림은 자세히 안에 (D31) — 접어 두어도 폼 칸은 그려 둔다 */}
                  <details className="lf-sc__more">
                    <summary><span>{t('More details')}</span><ChevronDown size={16} aria-hidden /></summary>
                    <div className="lf-stack" style={{ gap: 12, marginTop: 12 }}>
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
                    </div>
                  </details>
                </>
              )}
              {mediaV2 && sel?.capabilities?.view3d && mediaJobs.length === 0 && (
                <MediaSuggest key={sel.id} dismissKey={`model:${sel.id}`} testid="media-suggest-model" title={t('Your 3D model is ready')}
                  body={t(sel.capabilities.steps ? 'Preview the build video or make a cover photo. You can also skip this.' : 'Preview the turntable video or make a cover photo. You can also skip this.')}>
                  <Button variant="secondary" onClick={() => openMedia(`${entry('promo', 'showcase')}${sel.capabilities?.steps ? '' : `&template=${TURN_TEMPLATE}`}`)}>{t(sel.capabilities.steps ? 'Preview build video' : 'Preview turntable video')}</Button>
                  <Button variant="secondary" onClick={() => openMedia(entry('cover', 'showcase'))}>{t('Make a cover photo')}</Button>
                </MediaSuggest>
              )}
              {versions.length > 0 && <ModelUpload projectId={p.id} first={false} published={published} />}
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
              {sel?.capabilities?.view3d && saved.panel}
              <section className="lf-panel lf-stack" aria-label={t('3D display for visitors')} style={{ gap: 4 }}>
                <div><h2 className="lf-h2" style={{ fontSize: 16 }}>{t('3D display for visitors')}</h2><p className="lf-caption">{t(work ? 'This is how the 3D view looks on the work page.' : 'This is how the 3D view looks on the work page. It is saved with the Save bar.')}</p></div>
                <DisplayRows rows={[
                  { id: 'view', label: t('Default view'), value: sel?.camera ? t('Saved for v{v}', { v: sel.number }) : t('Automatic'),
                    body: sel?.capabilities?.view3d ? <>
                      <p className="lf-caption">{t('The angle visitors see when the 3D view opens.')} {t('Turn the model, then press Use this angle as default view under the viewer.')}</p>
                      {sel.camera ? <div><Button size="sm" variant="secondary" onClick={async () => {
                        const r = await setDefaultView(sel.id, null); toast({ title: r?.error ?? r?.message ?? t.ctx('Saved', 'toast'), tone: r?.error ? 'danger' : 'success' }); router.refresh(); stage.current?.reset();
                      }}>{t('Reset')}</Button></div> : <span className="lf-caption lf-row" style={{ gap: 6 }}>{t('Automatic — the whole model, from the front corner')}</span>}
                    </> : <span className="lf-caption">{t('Upload a 3D model to choose the angle.')}</span> },
                  { id: 'rotate', label: t('Auto-rotate'), value: (now.autoRotate ?? (p.showcase.autoRotate ? 'on' : 'off')) === 'off' ? t('Off') : t(({ slow: 'Slow', medium: 'Medium', fast: 'Fast' } as Record<string, string>)[now.rotateSpeed || p.showcase.speed] ?? 'Medium'),
                    body: <RotateFields autoRotate={fv.showcase.autoRotate} speed={fv.showcase.speed} form={FORM} onChange={touch} /> },
                  { id: 'edges', label: t('Edges for visitors'), value: t.ctx(EDGE_LABEL[previewEdges], 'edges'), body: <EdgesField initial={fv.showcase.edges} form={FORM} onChange={touch} /> },
                  { id: 'background', label: t('Background'), value: t(({ studio_light: 'Studio light', studio_dark: 'Studio dark', transparent: 'Transparent' } as Record<string, string>)[now.background || p.showcase.background] ?? 'Studio light'), body: <BackgroundField initial={fv.showcase.background} form={FORM} onChange={touch} /> },
                ]} />
              </section>
              <section className="lf-panel lf-stack" aria-label={t('Cover photo')} style={{ gap: 10 }}>
                <h2 className="lf-h2" style={{ fontSize: 16 }}>{t('Cover photo')}</h2>
                {draftCover ? <span className="lf-thumb" style={{ width: 128, height: 96 }}><img src={draftCover.url} alt="" /></span>
                  : <span className="lf-caption">{t('No cover yet.')} {t('Turn the model to a good angle and press Use this view as cover. It becomes the first picture visitors see.')}</span>}
                <div><Button size="sm" variant="ghost" onClick={() => goSection('photos')}>{t('Change the cover')}</Button></div>
              </section>
            </aside>
          } />
        {/* 이 작품의 편집 작업 (FT-IA-A6): Media Lab에서 돌아왔을 때만 (평소 사진 · 3D 탭에는 드러내지 않는다) — Media Lab v2가 켜져 있고 이어진 작업이 있을 때 — 최근 몇 개 · 모두 보기는 작품으로 거른 Media Lab 목록 */}
        {mediaV2 && mediaJobs.length > 0 && returned && (
          <section className="lf-panel lf-stack lf-wjobs" aria-labelledby="wjobs-title" data-testid="work-media-jobs">
            <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}>
              <div className="lf-stack" style={{ gap: 4, minWidth: 0 }}>
                <h2 id="wjobs-title" className="lf-h2">{t('Edit jobs for this work · {n}', { n: mediaJobs[0]?.total ?? mediaJobs.length })}</h2>
                <p className="lf-caption">{t('Bigger edits happen in Media Lab. Nothing reaches this work until you apply it.')}</p>
              </div>
              <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>
                <Button variant="secondary" leadingIcon={<Clapperboard size={16} />} onClick={() => openMedia(entry('promo', 'showcase'))}>{t('Make a promo')}</Button>
                <LinkButton href={`/studio/media?work=${p.id}`} variant="ghost" icon={<ArrowRight size={16} />}>{t('See all')}</LinkButton>
              </div>
            </div>
            <ul className="lf-wjobs__rows">
              {mediaJobs.map((j) => (
                <li key={j.id} className="lf-wjobs__row" data-current={j.id === returned || undefined}>
                  <span className="lf-wjobs__thumb">{j.cover ? <img src={j.cover} alt="" /> : <Clapperboard size={16} aria-hidden />}</span>
                  <span className="lf-wjobs__name"><b className="lf-clamp1">{j.title}</b><span className="lf-caption">{t('Edited {ago}', { ago: agoText(t, j.updatedAt) })}</span></span>
                  <Tag color={j.status === 'ready' ? 'success' : 'neutral'} dot>{t(j.status === 'ready' ? 'Ready' : 'Draft')}</Tag>
                  <Button variant="ghost" aria-label={t('Continue editing {title}', { title: j.title })} onClick={() => openMedia(`/studio/media/projects/${j.id}/edit`)}>{t.ctx('Continue', 'edit job')}</Button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {/* ── Log & posts (work-feed): 이 작품의 사진 · 제작 기록 · 게시물을 한 목록으로 (읽기 전용 — 줄을 열면 편집 화면). 저장할 칸이 없어 저장 막대도 없다 */}
      {storyOn && <div {...panel('journal')}><JournalTab workId={p.id} /></div>}
      <div {...panel('feed')}>
        <WorkFeed workId={p.id} active={tab === 'feed'} filter={feedFilter} onFilter={setFeedFilter} onOpenPhoto={openFeedPhoto} onAddPhotos={() => pickView('photos')} />
      </div>

      {/* ── Parts (D3 · PT01 ~ PT06): 부품 확인 · 내보내기 · 어림값 · Litor 버전 상태 | 누가 보는지 · 쇼케이스 / 조립 가능 */}
      <div {...panel('parts')}>
        <PartsEditor projectId={p.id} title={p.title} parts={parts} version={partsVersion} refused={refusedSync} prices={prices} hidden={p.permissions.viewParts !== 'everyone'} onShowcase={() => goTab('showcase')}
          who={<WhoSelect name="viewParts" value={fv.permissions.viewParts} label="Who can see the parts list" form={FORM} />} />
      </div>

      {/* ── Links (WE04): 어디서 더 구할 수 있는지 | 작품 페이지에서 보이는 모습 · 판매 상태 뜻 */}
      <div {...panel('links')}>
        <div className={draftLinks.length ? 'lf-se__grid' : undefined}>
          <div className="lf-stack" style={{ gap: 16, minWidth: 0 }}>
            <div className="lf-se__note"><Info size={18} aria-hidden /><div><b>{t('Where else can people get this?')}</b><p className="lf-caption">{t('Add your store, Rebrickable page or any page. Lefa doesn’t sell or take payment — visitors leave Lefa and go to your page.')}</p></div></div>
            {work && <p className="lf-caption lf-row" style={{ gap: 6 }}><Info size={14} aria-hidden />{t('Visitors see it as soon as you save.')}</p>}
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
              {work ? <p className="lf-caption">{t('You check the changes and the rights on the next screen, then publish.')}</p>
                : <RightsCheck rights={p.rights} published={!!p.publishedAt} form={FORM} onToggle={setRightsOk} />}
              <div className="lf-row lf-row--wrap lf-se__publishbar" data-published={published || undefined}>
                {work ? <>
                  {published && <ActionButton size="md" action={setProjectStatus.bind(null, p.id, 'draft')} confirm={{ title: t('Unpublish this work?'), description: t('Visitors can no longer open it. It goes back to a draft that only you can see. Copies people already saved can’t be taken back.'), confirmLabel: t('Unpublish'), tone: 'primary' }}>{t('Unpublish…')}</ActionButton>}
                  {published && !!publishInfo?.changes && <Button variant="ghost" onClick={() => setDiscarding(true)}>{t('Discard changes')}</Button>}
                  {published && mediaV2 && <Button variant="secondary" className="lf-se__promo" leadingIcon={<Clapperboard size={16} />} onClick={() => openMedia(entry('promo', 'publish'))}>{t('Make a promo')}</Button>}
                  <LinkButton href={`/studio/projects/${p.id}/publish`} variant="primary" icon={<Globe size={16} />}>{t('Check and publish')}</LinkButton>
                </> : published ? <>
                  <ActionButton size="md" action={setProjectStatus.bind(null, p.id, 'draft')} confirm={{ title: t('Unpublish this work?'), description: t('Visitors can no longer open it. It goes back to a draft that only you can see. Copies people already saved can’t be taken back.'), confirmLabel: t('Unpublish'), tone: 'primary' }}>{t('Unpublish…')}</ActionButton>
                  {mediaV2 && <Button variant="secondary" className="lf-se__promo" leadingIcon={<Clapperboard size={16} />} onClick={() => openMedia(entry('promo', 'publish'))}>{t('Make a promo')}</Button>}
                  {p.visibility === 'unlisted' && <Button variant="secondary" loading={publishing} onClick={() => publish('public')}>{t('Make public')}</Button>}
                </> : <>
                  {!hasBody ? <Button variant="secondary" onClick={() => goTab('showcase')}>{t('Go to Showcase')}</Button> : <LinkButton href={`/projects/${p.id}`}>{t('Preview')}</LinkButton>}
                  <Button variant="primary" loading={publishing} disabled={!rightsOk || !hasBody} onClick={() => publish()}>{t(p.visibility === 'unlisted' ? 'Publish as Link-only' : 'Publish as Public')}</Button>
                </>}
              </div>
            </section>
            {/* 게시 직전, 대표 사진이 비었을 때만 다시 제안 (IA v3.1) — 건너뛰어도 게시할 수 있다 */}
            {mediaV2 && !published && !draftCover && tab === 'publish' && (sel?.capabilities?.view3d || own.length > 0) && (
              <MediaSuggest testid="media-suggest-publish" title={t('No cover photo yet')} body={t('You can publish without one, or make one from your model or photos first.')}>
                <Button variant="secondary" onClick={() => openMedia(entry('cover', 'publish'))}>{t('Make a cover photo')}</Button>
              </MediaSuggest>
            )}
            {!published && !hasBody && (
              <Alert tone="warning" title={t('Add a cover photo or a 3D model first')}>{t('A work needs at least one of them before it can be published.')}</Alert>
            )}
            <section className="lf-panel lf-stack lf-se__card" aria-label={t('Visibility and permissions')}>
              <div><h2 className="lf-h2">{t('Rights & permissions')}</h2><p className="lf-caption">{t('By default, people can only view your work on Lefa. You choose everything else, one setting at a time.')}</p></div>
              <PermissionFields p={fv.permissions} form={FORM} />
            </section>
            <section className="lf-se__danger lf-se__danger--work" aria-label={t('Delete work')}>
              <div><div className="lf-se__rowtitle">{t('Delete this work')}</div><p className="lf-caption">{t('Deletes its versions, photos, pinned comments and feedback. Posts stay but lose the link.')}</p></div>
              <span className="lf-row lf-se__dangeractions" style={{ gap: 8 }}>
                {p.status !== 'archived' && <ActionButton icon={<Archive size={14} />} action={setProjectStatus.bind(null, p.id, 'archived')}>{t('Archive work')}</ActionButton>}
                <ActionButton variant="danger" icon={<Trash2 size={14} />} confirm={() => deleteAsk(p)} action={deleteProject.bind(null, p.id)}>{t('Delete')}</ActionButton>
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
      {work && <Dialog open={discarding} onOpenChange={setDiscarding} size="sm" title={t('Discard unpublished changes?')} description={t('Visitors keep seeing what they see now.')}
        footer={<><Button variant="ghost" onClick={() => setDiscarding(false)}>{t('Cancel')}</Button><Button variant="primary" onClick={async () => {
          const r = await discardProjectChanges(p.id); if (r?.error) { toast({ title: t(r.error), tone: 'danger' }); return; }
          auto.forget(); reopen();
        }}>{t('Discard changes')}</Button></>} />}
      {/* 휴대폰: 게시 확인은 늘 아래에 (링크 탭은 저장 막대가 있다) */}
      {work && tab !== 'links' && (
        <div className="lf-wk__bar"><LinkButton href={`/studio/projects/${p.id}/publish`} variant="primary" icon={<Globe size={16} />}>
          {published && publishInfo?.changes ? t('Check and publish · changes: {n}', { n: publishInfo.changes }) : t('Check and publish')}</LinkButton></div>
      )}
      {(changed.length > 0 || fail || (work ? tab === 'links' : PHONE_BAR.includes(tab))) && (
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
