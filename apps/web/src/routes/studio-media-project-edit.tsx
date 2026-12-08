// Media Lab v2 · 편집기 (D4 MLE01 데스크톱 · MLM03 휴대폰, /studio/media/projects/:id/edit). 화면 전체 — Studio 사이드바 · 머리 없이, 어두운 작업 테마 하나.
// 주인만 (남의 것 · 없는 것은 404), MEDIA_LAB_V2가 꺼져 있으면 404 (로더가). 장면 그래프는 useEditor — 되돌리기 · 자동 저장 · 충돌.
// 위: 제목 · 저장 상태 · 되돌리기 · 다시 하기 · Quick/Advanced · Export(내보내기 화면은 /export). 가운데: evaluate()로 그리는 미리보기 + 재생.
// 왼쪽: 아이콘 레일(Templates · Media · Scenes · Text · Audio · Effects — components/media/editor/Rail) + 서랍. 오른쪽: Scene · Camera · Model · Text · Audio 패널(EDITOR_PANELS). 아래: 타임라인.
// 위 막대: 이름 바꾸기(저장과 같은 revision 규칙 — flush 뒤 rename, rebase) · 비율 · Export(+ 메뉴: 영상 · 지금 프레임 스틸 → /export?kind=image&frame=).
// 이 편집기를 열면 프로젝트의 mode를 'advanced'로 기억한다 (다음에 개요에서 이 편집기가 먼저)
// 비율(Shape, ML-023): 위 막대에서 다른 비율을 고르면 미리보기는 그 비율로 다시 놓인 모습(reflowSnapshot — 내보내기와 같은 것)이고, 그때 옮긴 글자 · 얹은 것은
// 그 비율의 따로 둔 자리(Clip.boxes)가 된다 (update-clip-in). "Reset for this shape"로 지운다. 프로젝트 비율 자체는 바꾸지 않는다 (Quick Create가 바꾼다)
// 휴대폰(EDITOR_CONFIG.phoneMaxWidth 아래): 미리보기 · 장면 줄 · 고른 장면의 길이 · 배경 · 전환 · 아래 시트(Text · Audio · Templates · Media) — 타임라인 · 키프레임은 "컴퓨터에서" 안내
import { ArrowLeft, ChevronLeft, ChevronRight, CloudAlert, CloudCheck, CloudOff, Copy, Grid3x3, Link2, Loader2, Pause, Pencil, Play, Plus, Redo2, RotateCcw, Scan, SkipBack, SkipForward, SlidersHorizontal, Trash2, TriangleAlert, Undo2, Upload, X, Monitor, RectangleHorizontal } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent as RMouseEvent, type ReactNode } from 'react';
import { useLoaderData } from 'react-router';
import { Button, Dialog, IconButton, Tab, TabList, TabPanel, Tabs, Tooltip, useToast } from 'ultima-ds';
import { renameMediaProject, setMediaProjectMode } from '@/actions/media-projects';
import { saveMediaProjectAsCopy } from '@/actions/media-project-save';
import Link from '@/components/Link';
import { EditorPanel } from '@/components/media/editor/EditorPanel';
import { ExportMenu, RenameDialog } from '@/components/media/editor/ProjectBar';
import { projectStatusTag } from '@/components/media/ProjectStatus';
import { EditorRail, EffectsDrawer, MediaDrawer, TemplatesDrawer, type RailDrawer } from '@/components/media/editor/Rail';
import { ElementsDrawer } from '@/components/media/editor/ElementsDrawer';
import { QualityButton } from '@/components/media/editor/QualityButton';
import '@/styles/media-w1b.css';
import { SceneViewContext, type SceneView } from '@/components/media/editor/ScenePanel';
import { BrandContext } from '@/components/media/BrandApply';
import { ChangeTemplateDialog } from '@/components/media/quick/ChangeTemplate';
import { ExportPanelHost } from '@/components/media/export/ExportPanel';
import { PANEL_LABEL, PANEL_TABS, type EditorOp, type EditorPanelProps, type OpOutcome, type PanelTab } from '@/components/media/editor/panels';
import { Preview } from '@/components/media/editor/Preview';
import { clock, seconds } from '@/components/media/editor/time';
import { selectionActions, Timeline } from '@/components/media/editor/Timeline';
import { beatsByAsset } from '@/components/media/editor/BeatMarkers';
import { clipBeatFrames } from '@api/lib/media-scene/beats';
import { useEditor, type EditorStore, type SaveState } from '@/components/media/editor/useEditor';
import { apiClientLoader } from '@/lib/api';
import { sendMediaEvent, useMediaOpened } from '@/lib/events';
import { useT, type T } from '@/lib/i18n';
import { BACKGROUNDS } from '@/lib/media/labels';
import { studioTitle } from '@/lib/meta';
import { useRouter, useSearchParams } from '@/lib/navigation';
import { EDITOR_CONFIG } from '@api/lib/media-editor-config';
import { PROJECTS_MAX } from '@api/lib/media-project-config';
import { MEDIA_ASPECTS, SCENE_LIMITS, findTemplate, sortedScenes, type Bounds, type MediaAspect, type MediaTemplateSlug, type ModelInfo, type OpError, type ProjectSnapshot } from '@api/lib/media-scene';
import { hasAspectBox, reflowSnapshot } from '@api/lib/media-scene/reflow';
import type { load } from '@api/loaders/studio-media-project-edit';
import '@/styles/media-editor.css';
import '@/styles/media-quick.css';
import '@/styles/media-editor-scene.css';
import '@/styles/media-w2c.css';

export const clientLoader = apiClientLoader<typeof load>('studio-media-project-edit');
export { HydrateFallback } from '@/components/PageLoading';
// 화면 전체 경로라 Studio 틀의 오류 화면이 없다 — 404(남의 것 · 없는 것 · 꺼짐)를 여기서 그린다 (root까지 올라가면 앱 틀이 사라진다)
export { ErrorPage as ErrorBoundary } from '@/components/ErrorPage';
export const meta = () => studioTitle('Media editor');

type Data = Awaited<ReturnType<typeof clientLoader>>;

export default function MediaEditorRoute() {
  const d = useLoaderData<typeof clientLoader>();
  useMediaOpened(d.project.id); // 퍼널: 열기 · 다시 열기
  // 다른 프로젝트(복제본)로 가면 상태를 새로. 브랜드 프리셋은 Scene · Text 패널의 "Apply brand"가 읽는다
  return <BrandContext.Provider value={{ projectId: d.project.id, presets: d.brands }}><MediaEditor key={d.project.id} d={d} /></BrandContext.Provider>;
}

const REASON: Record<OpError, string> = {
  'not-found': 'That item is gone. It may have been undone.',
  locked: 'That item is locked.',
  overlap: 'That would overlap another clip on the same track.',
  'too-short': 'Scenes are at least {min} s long.',
  'too-long': 'Videos are at most {max} s long, with up to {scenes} scenes.',
  'out-of-range': 'That doesn’t fit there.',
  'clips-past-end': 'Some text or music would end up past the end of the video. Move or shorten it first.',
  'last-scene': 'A video needs at least one scene.',
};
const reasonText = (t: T, r: OpError) => t(REASON[r], { min: SCENE_LIMITS.minSceneSeconds, max: SCENE_LIMITS.maxTotalSeconds, scenes: SCENE_LIMITS.maxScenes });

function usePhone() {
  const q = `(max-width: ${EDITOR_CONFIG.phoneMaxWidth}px)`;
  const [phone, setPhone] = useState(() => typeof matchMedia !== 'undefined' && matchMedia(q).matches);
  useEffect(() => { const m = matchMedia(q); const f = () => setPhone(m.matches); f(); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, [q]);
  return phone;
}

/** 재생: 프레임은 정수, 시계로 맞춘다 (느린 기기에서도 길이가 같다). 끝에서 멈춘다 */
function usePlayback(total: number, fps: number) {
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  const fr = useRef(frame); fr.current = frame;
  useEffect(() => { if (frame > total - 1) setFrame(Math.max(0, total - 1)); }, [total, frame]);
  useEffect(() => {
    if (!playing) return;
    const from = fr.current >= total - 1 ? 0 : fr.current; const t0 = performance.now(); let raf = 0;
    const tick = (now: number) => {
      const f = from + Math.floor(((now - t0) / 1000) * fps);
      if (f >= total - 1) { setFrame(total - 1); setPlaying(false); return; }
      setFrame(f); raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, total, fps]);
  const seek = useCallback((f: number) => { setPlaying(false); setFrame(Math.max(0, Math.min(total - 1, Math.round(f)))); }, [total]);
  return { frame, playing, toggle: () => setPlaying((p) => !p), seek };
}

function MediaEditor({ d }: { d: Data }) {
  const t = useT(); const router = useRouter(); const { toast } = useToast();
  const p = d.project;
  const ed = useEditor({ projectId: p.id, snapshot: d.snapshot, revision: d.revision, copySuffix: t(' (copy)'), onCopied: (id) => { toast({ title: t('Your changes were saved as a copy'), tone: 'success' }); router.push(`/studio/media/projects/${id}/edit`); } });
  const s = ed.snapshot;
  const play = usePlayback(s.durationFrames, s.fps);
  useEffect(() => { if (play.playing) sendMediaEvent('preview_played', { project: p.id }); }, [play.playing, p.id]); // 퍼널: 미리보기 재생
  const phone = usePhone();
  const [safeAll, setSafe] = useState(true); const [grid, setGrid] = useState(false);
  /** 안전영역을 끈 장면 (보기 설정 — 저장하지 않는다) */
  const [safeOff, setSafeOff] = useState<ReadonlySet<string>>(new Set());
  const [tab, setTab] = useState<PanelTab>('scene');
  const [drawer, setDrawer] = useState<RailDrawer>('scenes');
  const [title, setTitle] = useState(p.title); const [renaming, setRenaming] = useState(false);
  const [switchTo, setSwitchTo] = useState<MediaTemplateSlug | null>(null);
  const [bounds, setBounds] = useState<Bounds | null>(null);
  // 불러온 모델 정보 — 디렉터 템플릿으로 바꿀 때 디테일을 고른다
  const [modelInfo, setModelInfo] = useState<ModelInfo | null>(null);
  const onModel = (b: Bounds | null, i?: ModelInfo | null) => { setBounds(b); setModelInfo(i ?? null); };
  const modelAssetId = s.assets.find((a) => a.kind === 'model')?.id ?? null;
  const scenes = sortedScenes(s.scenes);
  const report = useCallback((r: OpOutcome) => { if (!r.ok) toast({ title: reasonText(t, r.reason), tone: 'info' }); }, [t, toast]);
  /** 패널 · 레일의 편집: 거절되면 편집기가 이유를 알린다 (EditorPanelProps 계약) */
  // 보며 고치는 비율 (보기 설정 — 저장하지 않는다). 프로젝트 비율이 아니면 자리 고치기는 그 비율의 따로 둔 자리로
  const [view, setView] = useState<MediaAspect>(s.aspect);
  const other = view !== s.aspect;
  const shown = useMemo(() => reflowSnapshot(s, view), [s, view]);
  const { dispatch: rawDispatch } = ed;
  const dispatch = useCallback((op: EditorOp) => (op.type === 'update-clip' && op.patch.box && view !== ed.snapshot.aspect
    ? rawDispatch({ ...op, type: 'update-clip-in', aspect: view }) : rawDispatch(op)), [rawDispatch, view, ed.snapshot.aspect]);
  const panelDispatch = useCallback((op: EditorOp) => { const r = dispatch(op); report(r); return r; }, [dispatch, report]);
  const selClip = ed.selection?.kind === 'clip' ? s.tracks.flatMap((x) => x.clips).find((c) => c.id === (ed.selection as { id: string }).id) ?? null : null;
  const sceneOf = ed.selection?.kind === 'scene' ? ed.selection.id : ed.selection?.kind === 'animation' ? ed.selection.sceneId : null;
  const current = scenes.find((x) => x.id === sceneOf) ?? scenes.find((x) => play.frame >= x.startFrame && play.frame < x.startFrame + x.durationFrames) ?? scenes[0]!;
  const exportHref = `/studio/media/projects/${p.id}/export${other ? `?aspect=${encodeURIComponent(view)}` : ''}`;
  const safe = safeAll && !safeOff.has(current.id);
  const sceneView: SceneView = {
    safeZoneOn: safeAll, safeZone: (id) => safeAll && !safeOff.has(id),
    setSafeZone: (id, on) => setSafeOff((x) => { const n = new Set(x); if (on) n.delete(id); else n.add(id); return n; }),
  };
  const sceneLabel = t('Scene {n} · {name}', { n: scenes.indexOf(current) + 1, name: t(current.name) });

  // 이 편집기로 열었다 — 다음에 프로젝트를 열면 Advanced가 먼저 (revision을 올리지 않는다)
  useEffect(() => { if (p.mode !== 'advanced') void setMediaProjectMode(p.id, 'advanced'); }, [p.id, p.mode]);

  // 타임라인에서 글자 · 음악 클립이나 모델 애니메이션을 고르면 그 Inspector 탭으로
  useEffect(() => {
    const sel = ed.selection;
    if (sel?.kind === 'animation') setTab('model');
    else if (sel?.kind === 'clip') { const type = s.tracks.find((x) => x.id === sel.trackId)?.type; if (type === 'text' || type === 'audio') setTab(type); else if (type === 'overlay') setDrawer('elements'); }
  }, [ed.selection]); // eslint-disable-line react-hooks/exhaustive-deps

  // 고른 장면이 바뀌면 재생 헤드를 그 장면으로 (이미 그 안이면 그대로)
  const lastSel = useRef(sceneOf);
  useEffect(() => {
    if (sceneOf === lastSel.current) return; lastSel.current = sceneOf;
    const sc = scenes.find((x) => x.id === sceneOf);
    if (sc && (play.frame < sc.startFrame || play.frame >= sc.startFrame + sc.durationFrames)) play.seek(sc.startFrame);
  }, [sceneOf]); // eslint-disable-line react-hooks/exhaustive-deps

  // 키보드: ⌘Z · ⇧⌘Z/⌘Y · Space · ←/→ (Shift = 1초) · Home/End · S · Delete · ⌘D. 글자를 쓰는 중이거나 대화상자가 열려 있으면 하지 않는다
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return;
      const mod = e.metaKey || e.ctrlKey; const k = e.key.toLowerCase();
      if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) ed.redo(); else ed.undo(); return; }
      if (mod && k === 'y') { e.preventDefault(); ed.redo(); return; }
      const act = selectionActions({ snapshot: s, selection: ed.selection, frame: play.frame, dispatch: ed.dispatch, select: ed.select, report });
      if (mod && k === 'd') { e.preventDefault(); act.duplicate(); return; }
      if (mod || e.altKey) return;
      if (k === ' ' && !el?.closest('button, a, [role="option"], [role="tab"]')) { e.preventDefault(); play.toggle(); }
      else if (k === 'arrowleft' || k === 'arrowright') {
        if (el?.closest('[role="option"], [role="tab"], [role="slider"], input')) return;
        e.preventDefault(); play.seek(play.frame + (k === 'arrowright' ? 1 : -1) * (e.shiftKey ? s.fps : EDITOR_CONFIG.nudgeFrames));
      } else if (k === 'home') { e.preventDefault(); play.seek(0); }
      else if (k === 'end') { e.preventDefault(); play.seek(s.durationFrames - 1); }
      else if (k === 's' && !phone) { e.preventDefault(); act.split(); }
      else if (k === 'delete' || k === 'backspace') { e.preventDefault(); act.remove(); }
    };
    addEventListener('keydown', onKey); return () => removeEventListener('keydown', onKey);
  }, [ed, s, play, report, phone]);

  // 내보내기 전에 저장 (내보내기 화면은 서버에 저장된 것을 읽는다)
  const exportTo = async (href: string) => {
    if (!ed.dirty || (await ed.flush())) router.push(href);
    else toast({ title: t('Save your changes first. Exporting uses the saved project.'), tone: 'info' });
  };
  const goExport = (e: RMouseEvent) => { if (!ed.dirty) return; e.preventDefault(); void exportTo(exportHref); };
  const frameHref = `${exportHref}${other ? '&' : '?'}kind=image&frame=${play.frame}`;
  // D5 내보내기 패널 (임시 자리 — 편집기 셸이 들어오면 셸의 위 막대가 대신한다): ?export=1이면 편집기 위에 연다, 닫으면 export · job을 주소에서 뺀다
  const search = useSearchParams();
  const [exportOpen, setExportOpen] = useState(search.get('export') === '1');
  const closeExport = () => { setExportOpen(false); const u = new URL(location.href); u.searchParams.delete('export'); u.searchParams.delete('job'); history.replaceState(history.state, '', u); };
  const exportPanel = <ExportPanelHost projectId={p.id} open={exportOpen} onClose={closeExport} />;

  // 이름 바꾸기: 저장을 끝낸 뒤 그 revision으로 → 돌아온 revision으로 기준을 옮긴다 (다음 자동 저장이 충돌하지 않는다)
  const rename = async (name: string) => {
    if (!(await ed.flush())) { toast({ title: t('Save your changes first, then rename.'), tone: 'info' }); return false; }
    const r = await renameMediaProject(p.id, name, ed.revisionNow());
    if ('error' in r) { toast({ title: t(r.error), tone: 'danger' }); return false; }
    ed.rebase(r.revision); setTitle(name);
    return true;
  };

  // 템플릿 바꾸기 (레일 Templates): Quick Create와 같은 확인 — 내용은 남기고 장면 · 카메라 · 전환 · 배경만. 되돌리기 한 단계
  const switchTemplate = (next: ProjectSnapshot) => {
    ed.dispatch({ type: 'replace', snapshot: next }); setSwitchTo(null);
    const first = sortedScenes(next.scenes)[0]; if (first) { ed.select({ kind: 'scene', id: first.id }); play.seek(0); }
    toast({ title: t('Switched to {name}', { name: t(findTemplate(next.templateSlug ?? '')?.name ?? '') }), tone: 'success', action: { label: t('Undo'), onClick: () => ed.undo() } });
  };
  const copyFirst = async (next: ProjectSnapshot) => {
    await ed.flush();
    const r = await saveMediaProjectAsCopy(p.id, ed.snapshot);
    if (!r.ok) { toast({ title: r.error ? t(r.error, { n: PROJECTS_MAX }) : t('The copy wasn’t made. Try again.'), tone: 'danger' }); return; }
    toast({ title: t('Copy saved. You can find it in Media.'), tone: 'success' });
    switchTemplate(next);
  };

  const panelProps: Omit<EditorPanelProps, 'compact'> = {
    snapshot: s, dispatch: panelDispatch, selection: ed.selection, select: ed.select, frame: play.frame, seek: play.seek,
    project: { id: p.id, title, aspect: p.aspect, model: p.model, assets: p.assets }, modelBounds: bounds, aspect: view,
  };
  const preview = (vh?: number) => <Preview snapshot={shown} frame={play.frame} project={p} modelAssetId={modelAssetId} safeZone={safe} grid={grid} onModel={onModel} {...(vh ? { maxHeightVh: vh } : { edit: { selection: ed.selection, select: ed.select, dispatch } })} playing={play.playing} />;
  const shapeNote = other && (
    <div className="lf-mw2c-shape" data-testid="shape-note">
      <span>{t('You’re looking at the {aspect} version. Text and elements you move here change only in {aspect}.', { aspect: view })}</span>
      <span className="lf-row" style={{ gap: 4 }}>
        {selClip && hasAspectBox(selClip, view) && <Button size="sm" variant="secondary" leadingIcon={<RotateCcw size={14} />} data-testid="shape-reset"
          onClick={() => report(rawDispatch({ type: 'set-aspect-box', clipId: selClip.id, aspect: view, box: null }))}>{t('Reset for this shape')}</Button>}
        <Button size="sm" variant="ghost" onClick={() => setView(s.aspect)}>{t('Back to {aspect}', { aspect: s.aspect })}</Button>
      </span>
    </div>
  );
  const transport = (
    <div className="lf-mle-transport">
      <span className="lf-mle-transport__time"><b>{clock(play.frame, s.fps)}</b> / {clock(s.durationFrames, s.fps)} · {t('frame {n}', { n: play.frame })}</span>
      <div className="lf-row" style={{ gap: 4 }}>
        <IconButton variant="ghost" aria-label={t('Previous scene')} icon={<SkipBack size={18} />} onClick={() => { const i = scenes.indexOf(current); const sc = play.frame > current.startFrame ? current : scenes[Math.max(0, i - 1)]!; play.seek(sc.startFrame); }} />
        <IconButton variant="secondary" aria-label={play.playing ? t('Pause') : t('Play')} aria-keyshortcuts="Space" icon={play.playing ? <Pause size={18} /> : <Play size={18} />} onClick={play.toggle} data-testid="editor-play" />
        <IconButton variant="ghost" aria-label={t('Next scene')} icon={<SkipForward size={18} />} onClick={() => { const n = scenes[scenes.indexOf(current) + 1]; play.seek(n ? n.startFrame : s.durationFrames - 1); }} />
      </div>
      <input type="range" className="lf-mle-scrub" min={0} max={Math.max(0, s.durationFrames - 1)} step={1} value={play.frame} aria-label={t('Playhead')}
        aria-valuetext={t('{time}, frame {n}', { time: clock(play.frame, s.fps), n: play.frame })} onChange={(e) => play.seek(Number(e.currentTarget.value))} data-testid="editor-scrub" />
    </div>
  );
  const banners = <Banners ed={ed} t={t} />;
  const conflict = (
    <Dialog open={!!ed.conflict} onOpenChange={() => undefined} dismissible={false} title={t('This project changed somewhere else')}
      description={t('You and another tab both edited “{title}”. Nothing was overwritten.', { title })}
      footer={<>
        <Button variant="secondary" onClick={ed.useLatest}>{t('Use the latest')}</Button>
        <Button variant="primary" onClick={async () => { const r = await ed.keepCopy(); if (r !== true) toast({ title: r ? t(r, { n: PROJECTS_MAX }) : t('Couldn’t make the copy. Try again.'), tone: 'danger' }); }}>{t('Keep mine as a copy')}</Button>
      </>}>
      <p className="lf-caption" style={{ margin: 0 }}>{t('“Use the latest” shows the saved version and drops your changes here. “Keep mine as a copy” puts your changes in a new project and leaves this one as it is.')}</p>
    </Dialog>
  );
  const dialogs = <>
    {conflict}
    <ChangeTemplateDialog snapshot={s} target={switchTo} changes={ed.changes} hasBuildSteps={!!p.model?.steps} model={modelInfo} onCancel={() => setSwitchTo(null)} onSwitch={switchTemplate} onCopyFirst={copyFirst} />
    {renaming && <RenameDialog title={title} onClose={() => setRenaming(false)} onSave={rename} />}
  </>;
  const elements = <ElementsDrawer snapshot={s} project={panelProps.project} dispatch={panelDispatch} select={ed.select} selection={ed.selection} sceneId={current.id} aspect={view} />;
  const media = (compact?: boolean) => <MediaDrawer snapshot={s} project={panelProps.project} sceneId={current.id} sceneLabel={sceneLabel} dispatch={panelDispatch} flush={ed.flush} {...(compact ? { compact } : {})} />;

  if (phone) return (
    <div className="lf-mle lf-mle--phone" data-theme="dark">
      <header className="lf-mle-top">
        <Link href={`/studio/media/projects/${p.id}`} className="lf-mle-back" aria-label={t('Back to the project')}><ChevronLeft size={22} aria-hidden /></Link>
        <div className="lf-stack" style={{ gap: 0, minWidth: 0, flex: 1 }}>
          <h1 className="lf-mle-top__title">{t('Editor')}</h1>
          <SaveBadge state={ed.state} t={t} />
        </div>
        <IconButton variant="ghost" aria-label={t('Undo')} icon={<Undo2 size={20} />} onClick={ed.undo} disabled={!ed.canUndo} />
        <IconButton variant="ghost" aria-label={t('Redo')} icon={<Redo2 size={20} />} onClick={ed.redo} disabled={!ed.canRedo} />
      </header>
      {banners}
      <main className="lf-mle-phone">
        <div className="lf-mle-card">{preview(45)}{transport}</div>
        <ol className="lf-mle-strip" aria-label={t('Scenes')}>
          {scenes.map((sc, i) => (
            <li key={sc.id}><button type="button" className="lf-mle-strip__item" aria-pressed={sc.id === current.id} onClick={() => ed.select({ kind: 'scene', id: sc.id })} data-testid="phone-scene">
              <span className="lf-mle-strip__swatch" style={{ background: BACKGROUNDS[sc.environment.background].swatch }} aria-hidden />
              <span className="lf-clamp1">{i + 1}. {t(sc.name)}</span>
            </button></li>
          ))}
          <li><button type="button" className="lf-mle-strip__item lf-mle-strip__add" onClick={() => selectionActions({ snapshot: s, selection: { kind: 'scene', id: current.id }, frame: play.frame, dispatch: ed.dispatch, select: ed.select, report }).add()}>
            <Plus size={18} aria-hidden />{t('Add scene')}</button></li>
        </ol>
        <section className="lf-mle-card lf-stack" aria-labelledby="ph-scene">
          <h2 id="ph-scene" className="lf-mle-h2">{sceneLabel}</h2>
          <EditorPanel tab="scene" {...panelProps} compact />
          <div className="lf-mle-phone__acts">
            <IconButton variant="secondary" aria-label={t('Move earlier')} icon={<ChevronLeft size={18} />} disabled={scenes.indexOf(current) === 0} onClick={() => report(ed.dispatch({ type: 'move-scene', sceneId: current.id, toIndex: scenes.indexOf(current) - 1 }))} />
            <IconButton variant="secondary" aria-label={t('Move later')} icon={<ChevronRight size={18} />} disabled={scenes.indexOf(current) === scenes.length - 1} onClick={() => report(ed.dispatch({ type: 'move-scene', sceneId: current.id, toIndex: scenes.indexOf(current) + 1 }))} />
            <IconButton variant="secondary" aria-label={t('Duplicate scene')} icon={<Copy size={18} />} onClick={() => report(ed.dispatch({ type: 'duplicate-scene', sceneId: current.id }))} />
            <IconButton variant="secondary" aria-label={t('Delete scene')} icon={<Trash2 size={18} />} onClick={() => report(ed.dispatch({ type: 'remove-scene', sceneId: current.id }))} />
            <PhoneSheet t={t} panel={panelProps} extra={{
              templates: (close) => <TemplatesDrawer snapshot={s} compact hasBuildSteps={!!p.model?.steps} onPick={(slug) => { close(); setSwitchTo(slug); }} />,
              media: () => media(true),
              elements: () => elements,
            }} />
          </div>
        </section>
        <div className="lf-mle-card lf-mle-note" role="note">
          <Monitor size={18} aria-hidden />
          <div className="lf-stack" style={{ gap: 4 }}>
            <b>{t('Timeline and keyframes need a bigger screen')}</b>
            <span className="lf-caption">{t('You can reorder scenes, change lengths and text here. Open the project on a computer for the full editor.')}</span>
            {/* MLST "Feature not on phones": 컴퓨터에서 열 주소를 복사한다 (공유가 아니다 — 주인만 열린다) */}
            <div><Button size="sm" variant="secondary" leadingIcon={<Link2 size={14} />} data-testid="copy-editor-link"
              onClick={() => { void navigator.clipboard?.writeText(`${location.origin}/studio/media/projects/${p.id}/edit`).then(() => toast({ title: t('Link copied'), tone: 'success' }), () => toast({ title: t('Couldn’t copy the link. Open Media on your computer instead.'), tone: 'info' })); }}>
              {t('Copy a link to open on my computer')}</Button></div>
          </div>
        </div>
      </main>
      <div className="lf-mle-phone__bar">
        <Link href={exportHref} onClick={goExport} className="ult-button" data-variant="primary" data-size="lg" data-full data-export-trigger><span className="ult-button__icon" aria-hidden><Upload size={18} /></span><span className="ult-button__label">{t('Export')}</span></Link>
      </div>
      {dialogs}
      {exportPanel}
    </div>
  );

  return (
    <SceneViewContext.Provider value={sceneView}>
    <div className="lf-mle" data-theme="dark">
      <header className="lf-mle-top">
        <Link href={`/studio/media/projects/${p.id}`} className="lf-mle-back" aria-label={t('Back to the project')}><ArrowLeft size={18} aria-hidden /></Link>
        <nav aria-label={t('Breadcrumb')} className="lf-mle-crumbs"><Link href="/studio/media">{t('Media Lab')}</Link><span aria-hidden>/</span></nav>
        <h1 className="lf-mle-top__title lf-clamp1">{title}</h1>
        <Tooltip content={t('Rename')}><IconButton size="sm" variant="ghost" aria-label={t('Rename')} icon={<Pencil size={14} />} onClick={() => setRenaming(true)} /></Tooltip>
        <span className="lf-mw1d-state" data-testid="project-state">{projectStatusTag(t, d.state)}</span>
        <div className="lf-mle-top__mid">
          <SaveBadge state={ed.state} t={t} />
          <Tooltip content={t('Undo')}><IconButton size="sm" variant="ghost" aria-label={t('Undo')} aria-keyshortcuts="Control+Z Meta+Z" icon={<Undo2 size={16} />} onClick={ed.undo} disabled={!ed.canUndo} /></Tooltip>
          <Tooltip content={t('Redo')}><IconButton size="sm" variant="ghost" aria-label={t('Redo')} aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z" icon={<Redo2 size={16} />} onClick={ed.redo} disabled={!ed.canRedo} /></Tooltip>
        </div>
        <div className="lf-mle-top__end">
          <label className="lf-mle-scn-aspect lf-mw2c-aspect" title={t('Shape to preview')}><RectangleHorizontal size={16} aria-hidden />
            <select value={view} onChange={(e) => setView(e.currentTarget.value as MediaAspect)} aria-label={t('Shape to preview')} data-testid="editor-aspect">
              {MEDIA_ASPECTS.map((a) => <option key={a} value={a}>{a === s.aspect ? t('{aspect} (project)', { aspect: a }) : a}</option>)}
            </select>
          </label>
          <nav className="lf-mle-mode" aria-label={t('Editor mode')}>
            <Link href={`/studio/media/projects/${p.id}/quick`}>{t('Quick')}</Link>
            <span aria-current="page">{t('Advanced')}</span>
          </nav>
          <span className="lf-mle-scn-export">
            <Link href={exportHref} onClick={goExport} className="ult-button" data-variant="primary" data-size="sm" data-export-trigger><span className="ult-button__icon" aria-hidden><Upload size={16} /></span><span className="ult-button__label">{t('Export')}</span></Link>
            <ExportMenu onVideo={() => void exportTo(exportHref)} onFrame={() => void exportTo(frameHref)} frameLabel={t('{time}, frame {n}', { time: clock(play.frame, s.fps), n: play.frame })} />
          </span>
        </div>
      </header>
      {banners}
      <div className="lf-mle-main lf-mle-scn-main">
        <EditorRail drawer={drawer} onDrawer={setDrawer} onTab={setTab} />
        {drawer === 'templates' && <aside className="lf-mle-side" aria-label={t('Templates')}><TemplatesDrawer snapshot={s} hasBuildSteps={!!p.model?.steps} onPick={setSwitchTo} /></aside>}
        {drawer === 'media' && <aside className="lf-mle-side" aria-label={t('Media')}>{media()}</aside>}
        {drawer === 'elements' && <aside className="lf-mle-side" aria-label={t('Elements')}>{elements}</aside>}
        {drawer === 'effects' && <aside className="lf-mle-side" aria-label={t('Effects')}><EffectsDrawer snapshot={s} dispatch={panelDispatch} /></aside>}
        {drawer === 'scenes' && <aside className="lf-mle-side" aria-labelledby="ed-scenes">
          <h2 id="ed-scenes" className="lf-mle-h2">{t('Scenes')}</h2>
          <ol className="lf-mle-scenes">
            {scenes.map((sc, i) => (
              <li key={sc.id}>
                <button type="button" className="lf-mle-scene" aria-pressed={sc.id === current.id} onClick={() => ed.select({ kind: 'scene', id: sc.id })} data-testid="side-scene">
                  <span className="lf-mle-scene__thumb" style={{ background: BACKGROUNDS[sc.environment.background].swatch }} aria-hidden />
                  <span className="lf-stack" style={{ gap: 2, minWidth: 0 }}>
                    <b className="lf-clamp1">{i + 1}. {t(sc.name)}</b>
                    <span className="lf-caption">{clock(sc.durationFrames, s.fps)} · {sc.kind === 'model' ? t('3D') : s.assets.find((a) => a.id === sc.assetRefs[0])?.kind === 'video' ? t('Video') : t('Photo')}</span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
          <Button size="sm" variant="secondary" leadingIcon={<Plus size={14} />} onClick={() => report(ed.dispatch({ type: 'add-scene', after: current.id }))}>{t('Add scene')}</Button>
        </aside>}
        <main className="lf-mle-center">
          <div className="lf-mle-tools">
            <span className="lf-caption">{sceneLabel}</span>
            <div className="lf-row" style={{ gap: 4 }}>
              <Button size="sm" variant={grid ? 'soft' : 'ghost'} aria-pressed={grid} leadingIcon={<Grid3x3 size={14} />} onClick={() => setGrid((g) => !g)}>{t('Grid')}</Button>
              <Button size="sm" variant={safeAll ? 'soft' : 'ghost'} aria-pressed={safeAll} leadingIcon={<Scan size={14} />} onClick={() => setSafe((v) => !v)}>{t('Safe zone')}</Button>
              <QualityButton snapshot={s} aspect={view} bounds={bounds} dispatch={ed.dispatch} select={ed.select} seek={play.seek} report={report} />
            </div>
          </div>
          {shapeNote}
          {preview()}
          {transport}
        </main>
        <aside className="lf-mle-inspector" aria-labelledby="ed-insp">
          <div className="lf-stack" style={{ gap: 2 }}>
            <h2 id="ed-insp" className="lf-mle-h2">{sceneLabel}</h2>
            <span className="lf-caption">{clock(current.startFrame, s.fps)} – {clock(current.startFrame + current.durationFrames, s.fps)} · {t('{n} s', { n: seconds(current.durationFrames, s.fps) })}</span>
          </div>
          <Tabs value={tab} defaultValue="scene" onValueChange={(v) => setTab(v as PanelTab)}>
            <TabList aria-label={t('Settings')}>{PANEL_TABS.map((k) => <Tab key={k} value={k}>{t(PANEL_LABEL[k])}</Tab>)}</TabList>
            {PANEL_TABS.map((k) => <TabPanel key={k} value={k}><EditorPanel tab={k} {...panelProps} compact={false} /></TabPanel>)}
          </Tabs>
        </aside>
      </div>
      <Timeline snapshot={s} frame={play.frame} seek={play.seek} selection={ed.selection} select={ed.select} dispatch={ed.dispatch} report={report} modelBounds={bounds} beatMarks={clipBeatFrames(s, beatsByAsset(p.assets))} />
      {dialogs}
      {exportPanel}
    </div>
    </SceneViewContext.Provider>
  );
}

const SAVE: Record<SaveState, { label: string; icon: ReactNode; tone?: 'danger' | 'warning' }> = {
  saved: { label: 'Saved', icon: <CloudCheck size={16} /> },
  unsaved: { label: 'Unsaved changes', icon: <CloudCheck size={16} /> },
  saving: { label: 'Saving…', icon: <Loader2 size={16} className="lf-spin" /> },
  offline: { label: 'Offline · kept in this tab', icon: <CloudOff size={16} />, tone: 'warning' },
  failed: { label: 'Couldn’t save', icon: <CloudAlert size={16} />, tone: 'danger' },
  conflict: { label: 'Not saved · edit conflict', icon: <TriangleAlert size={16} />, tone: 'warning' },
};
function SaveBadge({ state, t }: { state: SaveState; t: T }) {
  const v = SAVE[state];
  return <span className="lf-mle-save" role="status" data-tone={v.tone} data-state={state} data-testid="save-state"><span aria-hidden>{v.icon}</span>{t(v.label)}</span>;
}

/** MLST "Autosave failed" · 지난번에 저장하지 못한 편집 되살리기 */
function Banners({ ed, t }: { ed: EditorStore; t: T }) {
  return <>
    {ed.restore && (
      <div className="lf-mle-banner" role="alert">
        <TriangleAlert size={16} aria-hidden /><span>{t('Some changes from your last visit weren’t saved.')}</span>
        <Button size="sm" variant="secondary" onClick={ed.restoreDraft}>{t('Restore them')}</Button>
        <Button size="sm" variant="ghost" onClick={ed.dropDraft}>{t('Discard')}</Button>
      </div>
    )}
    {(ed.state === 'failed' || ed.state === 'offline') && (
      <div className="lf-mle-banner" role="alert" data-testid="save-banner">
        <TriangleAlert size={16} aria-hidden /><span>{ed.error ? t(ed.error) : t('Couldn’t save. We’ll keep trying. Your changes are kept in this tab.')}</span>
        <Button size="sm" variant="ghost" onClick={ed.retryNow}>{t('Try now')}</Button>
      </div>
    )}
  </>;
}

/** 휴대폰: 패널과 레일 항목을 아래 시트로 (Text · Audio · Camera · Model · Templates · Media). Esc · 바깥 누르기로 닫는다, 닫으면 연 버튼으로 초점을 돌린다 */
/** 휴대폰에서 고치는 것: 장면(위 카드) · 글자 · 음악 · 템플릿 · 장면에 넣을 사진 · 카메라 · 모델 애니메이션 (MLM03 — 타임라인은 컴퓨터에서) */
const PHONE_TABS: PanelTab[] = ['text', 'audio', 'camera', 'model'];
type PhoneExtra = 'templates' | 'media' | 'elements';
const PHONE_EXTRA: [PhoneExtra, string][] = [['templates', 'Templates'], ['media', 'Media'], ['elements', 'Elements']];
function PhoneSheet({ t, panel, extra }: { t: T; panel: Omit<EditorPanelProps, 'compact'>; extra: Record<PhoneExtra, (close: () => void) => ReactNode> }) {
  const [open, setOpen] = useState(false); const [tab, setTab] = useState<PanelTab | PhoneExtra>('text');
  const opener = useRef<HTMLButtonElement>(null); const sheet = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    sheet.current?.querySelector<HTMLElement>('button, [href], select, input')?.focus();
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); setOpen(false); } };
    addEventListener('keydown', k); return () => { removeEventListener('keydown', k); opener.current?.focus(); };
  }, [open]);
  const close = () => setOpen(false);
  return <>
    <Button ref={opener} variant="secondary" leadingIcon={<SlidersHorizontal size={16} />} onClick={() => setOpen(true)} aria-haspopup="dialog">{t('More settings')}</Button>
    {open && (
      <div className="lf-mle-sheet" onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
        <div className="lf-mle-sheet__panel" role="dialog" aria-modal="true" aria-labelledby="ph-sheet" ref={sheet}>
          <div className="lf-row lf-row--between"><h2 id="ph-sheet" className="lf-mle-h2">{t('Settings')}</h2>
            <IconButton variant="ghost" aria-label={t('Close')} icon={<X size={20} />} onClick={close} /></div>
          <Tabs value={tab} defaultValue="text" onValueChange={(v) => setTab(v as PanelTab | PhoneExtra)}>
            <TabList aria-label={t('Settings')} className="lf-mle-scn-sheet-tabs">
              {PHONE_TABS.map((k) => <Tab key={k} value={k}>{t(PANEL_LABEL[k])}</Tab>)}
              {PHONE_EXTRA.map(([k, label]) => <Tab key={k} value={k}>{t(label)}</Tab>)}
            </TabList>
            {PHONE_TABS.map((k) => <TabPanel key={k} value={k}><EditorPanel tab={k} {...panel} compact /></TabPanel>)}
            {PHONE_EXTRA.map(([k]) => <TabPanel key={k} value={k}>{extra[k](close)}</TabPanel>)}
          </Tabs>
        </div>
      </div>
    )}
  </>;
}
