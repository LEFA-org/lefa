// Media Lab v2 · 편집기 (D4 MLE01 데스크톱 · MLM03 휴대폰, /studio/media/projects/:id/edit). 화면 전체 — Studio 사이드바 · 머리 없이, 어두운 작업 테마 하나.
// 주인만 (남의 것 · 없는 것은 404), MEDIA_LAB_V2가 꺼져 있으면 404 (로더가). 장면 그래프는 useEditor — 되돌리기 · 자동 저장 · 충돌.
// 위: 제목 · 저장 상태 · 되돌리기 · 다시 하기 · Quick/Advanced · Export(내보내기 화면은 /export). 가운데: evaluate()로 그리는 미리보기 + 재생.
// 왼쪽: 장면 목록. 오른쪽: Scene · Camera · Model · Text · Audio 패널(EDITOR_PANELS — 아직 비어 있다). 아래: 타임라인.
// 휴대폰(EDITOR_CONFIG.phoneMaxWidth 아래): 미리보기 · 장면 줄 · 고른 장면의 길이 · 배경 · 전환 · 아래 시트(패널) — 타임라인 · 키프레임은 "컴퓨터에서" 안내
import { ArrowLeft, ChevronLeft, ChevronRight, CloudAlert, CloudCheck, CloudOff, Copy, Grid3x3, Loader2, Pause, Play, Plus, Redo2, Scan, SkipBack, SkipForward, SlidersHorizontal, Trash2, TriangleAlert, Undo2, Upload, X, Monitor } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type MouseEvent as RMouseEvent, type ReactNode } from 'react';
import { useLoaderData } from 'react-router';
import { Button, Dialog, IconButton, Tab, TabList, TabPanel, Tabs, Tag, Tooltip, useToast } from 'ultima-ds';
import Link from '@/components/Link';
import { EditorPanel } from '@/components/media/editor/EditorPanel';
import { PANEL_LABEL, PANEL_TABS, type EditorPanelProps, type OpOutcome, type PanelTab } from '@/components/media/editor/panels';
import { Preview } from '@/components/media/editor/Preview';
import { SceneBasics } from '@/components/media/editor/SceneBasics';
import { clock, seconds } from '@/components/media/editor/time';
import { selectionActions, Timeline } from '@/components/media/editor/Timeline';
import { useEditor, type EditorStore, type SaveState } from '@/components/media/editor/useEditor';
import { apiClientLoader } from '@/lib/api';
import { useT, type T } from '@/lib/i18n';
import { BACKGROUNDS } from '@/lib/media/labels';
import { studioTitle } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import { EDITOR_CONFIG } from '@api/lib/media-editor-config';
import { SCENE_LIMITS, sortedScenes, type Bounds, type OpError } from '@api/lib/media-scene';
import type { load } from '@api/loaders/studio-media-project-edit';
import '@/styles/media-editor.css';

export const clientLoader = apiClientLoader<typeof load>('studio-media-project-edit');
export { HydrateFallback } from '@/components/PageLoading';
// 화면 전체 경로라 Studio 틀의 오류 화면이 없다 — 404(남의 것 · 없는 것 · 꺼짐)를 여기서 그린다 (root까지 올라가면 앱 틀이 사라진다)
export { ErrorPage as ErrorBoundary } from '@/components/ErrorPage';
export const meta = () => studioTitle('Media editor');

type Data = Awaited<ReturnType<typeof clientLoader>>;

export default function MediaEditorRoute() {
  const d = useLoaderData<typeof clientLoader>();
  // 다른 프로젝트(복제본)로 가면 상태를 새로
  return <MediaEditor key={d.project.id} d={d} />;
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
  const ed = useEditor({ projectId: p.id, snapshot: d.snapshot, revision: d.revision, onCopied: (id) => { toast({ title: t('Your changes were saved as a copy'), tone: 'success' }); router.push(`/studio/media/projects/${id}/edit`); } });
  const s = ed.snapshot;
  const play = usePlayback(s.durationFrames, s.fps);
  const phone = usePhone();
  const [safe, setSafe] = useState(true); const [grid, setGrid] = useState(false);
  const [tab, setTab] = useState<PanelTab>('scene');
  const [bounds, setBounds] = useState<Bounds | null>(null);
  const modelAssetId = s.assets.find((a) => a.kind === 'model')?.id ?? null;
  const scenes = sortedScenes(s.scenes);
  const report = useCallback((r: OpOutcome) => { if (!r.ok) toast({ title: reasonText(t, r.reason), tone: 'info' }); }, [t, toast]);
  const sceneOf = ed.selection?.kind === 'scene' ? ed.selection.id : ed.selection?.kind === 'animation' ? ed.selection.sceneId : null;
  const current = scenes.find((x) => x.id === sceneOf) ?? scenes.find((x) => play.frame >= x.startFrame && play.frame < x.startFrame + x.durationFrames) ?? scenes[0]!;
  const exportHref = `/studio/media/projects/${p.id}/export`;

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
  const goExport = async (e: RMouseEvent) => {
    if (!ed.dirty) return;
    e.preventDefault();
    if (await ed.flush()) router.push(exportHref);
    else toast({ title: t('Save your changes first. Exporting uses the saved project.'), tone: 'info' });
  };

  const panelProps: Omit<EditorPanelProps, 'compact'> = {
    snapshot: s, dispatch: ed.dispatch, selection: ed.selection, select: ed.select, frame: play.frame, seek: play.seek,
    project: { id: p.id, title: p.title, aspect: p.aspect, model: p.model, assets: p.assets }, modelBounds: bounds,
  };
  const preview = (vh?: number) => <Preview snapshot={s} frame={play.frame} project={p} modelAssetId={modelAssetId} safeZone={safe} grid={grid} onModel={setBounds} {...(vh ? { maxHeightVh: vh } : { edit: { selection: ed.selection, select: ed.select, dispatch: ed.dispatch } })} playing={play.playing} />;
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
      description={t('You and another tab both edited “{title}”. Nothing was overwritten.', { title: p.title })}
      footer={<>
        <Button variant="secondary" onClick={ed.useLatest}>{t('Use the latest')}</Button>
        <Button variant="primary" onClick={async () => { if (!(await ed.keepCopy())) toast({ title: t('Couldn’t make the copy. Try again.'), tone: 'danger' }); }}>{t('Keep mine as a copy')}</Button>
      </>}>
      <p className="lf-caption" style={{ margin: 0 }}>{t('“Use the latest” shows the saved version and drops your changes here. “Keep mine as a copy” puts your changes in a new project and leaves this one as it is.')}</p>
    </Dialog>
  );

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
              <span className="lf-clamp1">{i + 1}. {sc.name}</span>
            </button></li>
          ))}
          <li><button type="button" className="lf-mle-strip__item lf-mle-strip__add" onClick={() => selectionActions({ snapshot: s, selection: { kind: 'scene', id: current.id }, frame: play.frame, dispatch: ed.dispatch, select: ed.select, report }).add()}>
            <Plus size={18} aria-hidden />{t('Add scene')}</button></li>
        </ol>
        <section className="lf-mle-card lf-stack" aria-labelledby="ph-scene">
          <h2 id="ph-scene" className="lf-mle-h2">{t('Scene {n} · {name}', { n: scenes.indexOf(current) + 1, name: current.name })}</h2>
          <SceneBasics snapshot={s} sceneId={current.id} dispatch={ed.dispatch} report={report} />
          <div className="lf-mle-phone__acts">
            <IconButton variant="secondary" aria-label={t('Move earlier')} icon={<ChevronLeft size={18} />} disabled={scenes.indexOf(current) === 0} onClick={() => report(ed.dispatch({ type: 'move-scene', sceneId: current.id, toIndex: scenes.indexOf(current) - 1 }))} />
            <IconButton variant="secondary" aria-label={t('Move later')} icon={<ChevronRight size={18} />} disabled={scenes.indexOf(current) === scenes.length - 1} onClick={() => report(ed.dispatch({ type: 'move-scene', sceneId: current.id, toIndex: scenes.indexOf(current) + 1 }))} />
            <IconButton variant="secondary" aria-label={t('Duplicate scene')} icon={<Copy size={18} />} onClick={() => report(ed.dispatch({ type: 'duplicate-scene', sceneId: current.id }))} />
            <IconButton variant="secondary" aria-label={t('Delete scene')} icon={<Trash2 size={18} />} onClick={() => report(ed.dispatch({ type: 'remove-scene', sceneId: current.id }))} />
            <PhoneSheet t={t} panel={panelProps} />
          </div>
        </section>
        <div className="lf-mle-card lf-mle-note" role="note">
          <Monitor size={18} aria-hidden />
          <div className="lf-stack" style={{ gap: 4 }}>
            <b>{t('Timeline and keyframes need a bigger screen')}</b>
            <span className="lf-caption">{t('You can reorder scenes, change lengths and text here. Open the project on a computer for the full editor.')}</span>
          </div>
        </div>
      </main>
      <div className="lf-mle-phone__bar">
        <Link href={exportHref} onClick={goExport} className="ult-button" data-variant="primary" data-size="lg" data-full><span className="ult-button__icon" aria-hidden><Upload size={18} /></span><span className="ult-button__label">{t('Export')}</span></Link>
      </div>
      {conflict}
    </div>
  );

  return (
    <div className="lf-mle" data-theme="dark">
      <header className="lf-mle-top">
        <Link href={`/studio/media/projects/${p.id}`} className="lf-mle-back" aria-label={t('Back to the project')}><ArrowLeft size={18} aria-hidden /></Link>
        <nav aria-label={t('Breadcrumb')} className="lf-mle-crumbs"><Link href="/studio/media">{t('Media Lab')}</Link><span aria-hidden>/</span></nav>
        <h1 className="lf-mle-top__title lf-clamp1">{p.title}</h1>
        <div className="lf-mle-top__mid">
          <SaveBadge state={ed.state} t={t} />
          <Tooltip content={t('Undo')}><IconButton size="sm" variant="ghost" aria-label={t('Undo')} aria-keyshortcuts="Control+Z Meta+Z" icon={<Undo2 size={16} />} onClick={ed.undo} disabled={!ed.canUndo} /></Tooltip>
          <Tooltip content={t('Redo')}><IconButton size="sm" variant="ghost" aria-label={t('Redo')} aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z" icon={<Redo2 size={16} />} onClick={ed.redo} disabled={!ed.canRedo} /></Tooltip>
        </div>
        <div className="lf-mle-top__end">
          <Tag color="neutral">{s.aspect}</Tag>
          <nav className="lf-mle-mode" aria-label={t('Editor mode')}>
            <Link href={`/studio/media/projects/${p.id}/quick`}>{t('Quick')}</Link>
            <span aria-current="page">{t('Advanced')}</span>
          </nav>
          <Link href={exportHref} onClick={goExport} className="ult-button" data-variant="primary" data-size="sm"><span className="ult-button__icon" aria-hidden><Upload size={16} /></span><span className="ult-button__label">{t('Export')}</span></Link>
        </div>
      </header>
      {banners}
      <div className="lf-mle-main">
        <aside className="lf-mle-side" aria-labelledby="ed-scenes">
          <h2 id="ed-scenes" className="lf-mle-h2">{t('Scenes')}</h2>
          <ol className="lf-mle-scenes">
            {scenes.map((sc, i) => (
              <li key={sc.id}>
                <button type="button" className="lf-mle-scene" aria-pressed={sc.id === current.id} onClick={() => ed.select({ kind: 'scene', id: sc.id })} data-testid="side-scene">
                  <span className="lf-mle-scene__thumb" style={{ background: BACKGROUNDS[sc.environment.background].swatch }} aria-hidden />
                  <span className="lf-stack" style={{ gap: 2, minWidth: 0 }}>
                    <b className="lf-clamp1">{i + 1}. {sc.name}</b>
                    <span className="lf-caption">{clock(sc.durationFrames, s.fps)} · {sc.kind === 'model' ? t('3D') : t('Photo')}</span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
          <Button size="sm" variant="secondary" leadingIcon={<Plus size={14} />} onClick={() => report(ed.dispatch({ type: 'add-scene', after: current.id }))}>{t('Add scene')}</Button>
        </aside>
        <main className="lf-mle-center">
          <div className="lf-mle-tools">
            <span className="lf-caption">{t('Scene {n} · {name}', { n: scenes.indexOf(current) + 1, name: current.name })}</span>
            <div className="lf-row" style={{ gap: 4 }}>
              <Button size="sm" variant={grid ? 'soft' : 'ghost'} aria-pressed={grid} leadingIcon={<Grid3x3 size={14} />} onClick={() => setGrid((g) => !g)}>{t('Grid')}</Button>
              <Button size="sm" variant={safe ? 'soft' : 'ghost'} aria-pressed={safe} leadingIcon={<Scan size={14} />} onClick={() => setSafe((v) => !v)}>{t('Safe zone')}</Button>
            </div>
          </div>
          {preview()}
          {transport}
        </main>
        <aside className="lf-mle-inspector" aria-labelledby="ed-insp">
          <div className="lf-stack" style={{ gap: 2 }}>
            <h2 id="ed-insp" className="lf-mle-h2">{t('Scene {n} · {name}', { n: scenes.indexOf(current) + 1, name: current.name })}</h2>
            <span className="lf-caption">{clock(current.startFrame, s.fps)} – {clock(current.startFrame + current.durationFrames, s.fps)} · {t('{n} s', { n: seconds(current.durationFrames, s.fps) })}</span>
          </div>
          <Tabs value={tab} defaultValue="scene" onValueChange={(v) => setTab(v as PanelTab)}>
            <TabList aria-label={t('Settings')}>{PANEL_TABS.map((k) => <Tab key={k} value={k}>{t(PANEL_LABEL[k])}</Tab>)}</TabList>
            {PANEL_TABS.map((k) => <TabPanel key={k} value={k}><EditorPanel tab={k} {...panelProps} compact={false} /></TabPanel>)}
          </Tabs>
        </aside>
      </div>
      <Timeline snapshot={s} frame={play.frame} seek={play.seek} selection={ed.selection} select={ed.select} dispatch={ed.dispatch} report={report} />
      {conflict}
    </div>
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

/** 휴대폰: 패널을 아래 시트로 (Scene · Text · Audio …). Esc · 바깥 누르기로 닫는다, 닫으면 연 버튼으로 초점을 돌린다 */
/** 휴대폰에서 고치는 것: 장면(위 카드) · 글자 · 음악 (MLM03 — 카메라 · 모델 애니메이션은 컴퓨터에서) */
const PHONE_TABS: PanelTab[] = ['text', 'audio'];
function PhoneSheet({ t, panel }: { t: T; panel: Omit<EditorPanelProps, 'compact'> }) {
  const [open, setOpen] = useState(false); const [tab, setTab] = useState<PanelTab>('text');
  const opener = useRef<HTMLButtonElement>(null); const sheet = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    sheet.current?.querySelector<HTMLElement>('button, [href], select, input')?.focus();
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); setOpen(false); } };
    addEventListener('keydown', k); return () => { removeEventListener('keydown', k); opener.current?.focus(); };
  }, [open]);
  return <>
    <Button ref={opener} variant="secondary" leadingIcon={<SlidersHorizontal size={16} />} onClick={() => setOpen(true)} aria-haspopup="dialog">{t('More settings')}</Button>
    {open && (
      <div className="lf-mle-sheet" onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
        <div className="lf-mle-sheet__panel" role="dialog" aria-modal="true" aria-labelledby="ph-sheet" ref={sheet}>
          <div className="lf-row lf-row--between"><h2 id="ph-sheet" className="lf-mle-h2">{t('Settings')}</h2>
            <IconButton variant="ghost" aria-label={t('Close')} icon={<X size={20} />} onClick={() => setOpen(false)} /></div>
          <Tabs value={tab} defaultValue="text" onValueChange={(v) => setTab(v as PanelTab)}>
            <TabList aria-label={t('Settings')}>{PHONE_TABS.map((k) => <Tab key={k} value={k}>{t(PANEL_LABEL[k])}</Tab>)}</TabList>
            {PHONE_TABS.map((k) => <TabPanel key={k} value={k}><EditorPanel tab={k} {...panel} compact /></TabPanel>)}
          </Tabs>
        </div>
      </div>
    )}
  </>;
}
