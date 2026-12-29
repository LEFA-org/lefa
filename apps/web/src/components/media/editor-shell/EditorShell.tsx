// Media Lab v2 편집기 껍데기 (D5 ED00 · ED01 · ED05 · EDM01): 한 화면, 늘 어두운 편집기 테마(data-theme="dark" — 사이트가 밝은 테마여도 바뀌지 않는다), 두 모드.
// 위 막대 56 · 왼쪽 320 · 가운데(미리보기) · 오른쪽 360. Template: 미리보기 + 비율 · 안전영역 + 장면 줄. Fine-tune: 미리보기(뷰포트 도구) + 재생 줄 + 타임라인.
// 왼쪽 · 오른쪽 · 가운데 아래는 자리(slots.tsx) — 다음 단계가 내용만 바꾼다. 휴대폰(SHELL_CONFIG.phoneMaxWidth 아래): 미리보기 위, Template은 아래 탭 줄
import { CircleHelp, Info, Activity, Ellipsis, ChevronLeft, ChevronRight, Copy, Grid3x3, Link2, LayoutTemplate, Monitor, MessageSquareText, Palette, Music, Pause, Play, RectangleHorizontal, RotateCcw, Scan, SkipBack, SkipForward, SlidersHorizontal, Trash2, TriangleAlert, Plus, Redo2, Type, Undo2, WandSparkles, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useBlocker } from 'react-router';
import { Button, Dialog, IconButton, SegmentedControl, Tab, TabList, TabPanel, Tabs, useToast } from 'ultima-ds';
import { ExportPanelHost } from '@/components/media/export/ExportPanel';
import { EditorPanel } from '@/components/media/editor/EditorPanel';
import { ElementsDrawer } from '@/components/media/editor/ElementsDrawer';
import { PANEL_LABEL, type EditorPanelProps, type PanelTab } from '@/components/media/editor/panels';
import { Preview } from '@/components/media/editor/Preview';
import { RenameDialog } from '@/components/media/editor/ProjectBar';
import { QualityButton } from '@/components/media/editor/QualityButton';
import { MediaDrawer, TemplatesDrawer } from '@/components/media/editor/Rail';
import { SceneViewContext, type SceneView } from '@/components/media/editor/ScenePanel';
import { clock } from '@/components/media/editor/time';
import { matchShortcut, isTypingTarget } from '@/components/media/editor/shortcuts';
import { selectionActions, useTimelineActions, zoomBy } from '@/components/media/editor/timeline-actions';
import { QuickPreview } from '@/components/media/quick/QuickPreview';
import { CameraDock, CameraLook, CameraNote, CameraPhoneBar, CameraStage } from '@/components/media/quick/CameraView';
import type { T } from '@/lib/i18n';
import { BACKGROUNDS } from '@/lib/media/labels';
import { releaseThumbModels } from '@/lib/media/thumbs';
import { EDITOR_CONFIG } from '@api/lib/media-editor-config';
import { setAspect } from '@api/lib/media-quick';
import { applyQualityFix } from '@api/lib/media-scene/quality';
import { stagedOrder } from '@api/lib/media-recommend';
import { buildStepsOf } from '@api/lib/media-scene/template-state';
import { PROJECTS_MAX } from '@api/lib/media-project-config';
import { CAMERA_DOCK_CONFIG } from '@api/lib/media-direction-config';
import { IMAGE_TEXT_PANEL } from '@api/lib/media-text-style-config';
import { MEDIA_ASPECTS, aspectRatio, cameraCutState, cameraEndsScene, cameraPoseAt, sortedScenes, dockHasChips, dockSpacePx, editPoseAt, type DockLayout, type MediaAspect } from '@api/lib/media-scene';
import { hasAspectBox } from '@api/lib/media-scene/reflow';
import { reflowSnapshot } from '@api/lib/media-scene/reflow';
import { PhotoTools, photoDimsFrom } from './photo-edit';
import { ImageLayers } from './image-parts';
import { ImageTextPanel } from './image-text-panel';
import { FineTuneTimeline, Inspector, MakeItYours, SceneList, SceneStrip, TemplateGallery } from './slots';
import { AsmChunks } from './asm-chunks';
import { CameraEnds } from './camera-ends';
import { MakeItSheet } from './makeit';
import { MORE_SHEETS } from './makeit-v3';
import { MovedNote } from './moved-note';
import { makeV3 } from './tplv3';
import { isPhotoProject, photoGroupIcon, photoTabName } from './photo-parts';
import { SlideNav } from './photo-p3-parts';
import { MediaTour } from './MediaTour';
import { ASPECTS, TemplatePhone, type TemplateSheet } from './template-parts';
import { ModeSwitch, SaveAction, SaveBadge, saveLine, saveTime, TopBar } from './TopBar';
import { ShellContext, useShell, type Shell, type ShellData } from './useShell';
import { undoRemovedText } from './undo-removed';
import { SelectionToolbar } from '../editor/SelectionToolbar';
import { textName } from '../editor/TextPanel';
import { OPEN_SETTINGS_EVENT } from '../editor/text-part-bus';
import '@/styles/media-editor.css';
import '@/styles/media-quick.css';
import '@/styles/media-editor-scene.css';
import '@/styles/media-w1b.css';
import '@/styles/media-w2c.css';
import '@/styles/media-d5-shell.css';
import '@/styles/media-image.css';
import '@/styles/media-save.css';
import { sceneName } from '@/lib/media/scene-name';
import { useSearchParams } from 'react-router';
import { PointsEditor } from '@/components/media/viewpoints/PointsEditor';

export function EditorShell({ d }: { d: ShellData }) {
  const sh = useShell(d);
  const { s, ed, play, mode, phone, report } = sh;
  // 관람 포인트 편집기: 카드뉴스 작업은 늘, 다른 작업은 ?points=1
  const [query, setQuery] = useSearchParams();
  const cardNews = s.viewpointFormat === 'card-news';
  const pointsView = cardNews || query.get('points') === '1';
  const setPoints = (on: boolean) => setQuery((prev) => { const q = new URLSearchParams(prev); q.delete('tour'); if (on) q.set('points', '1'); else q.delete('points'); return q; }, { replace: true, preventScrollReset: true });
  const [touring, setTouring] = useState<'auto' | 'replay' | null>(null);
  useEffect(() => { if (d.tour && !sh.image) setTouring('auto'); }, []); // eslint-disable-line react-hooks/exhaustive-deps — 처음 연 사람에게 한 번만 저절로 (로더의 tour)

  // 편집기는 늘 어두운 테마다 (D5 ED00 — "라이트 없음"). 위에서 뜨는 대화상자 · 토스트 · 폰 시트(body로 뜬다)도 같이 어둡게.
  useEffect(() => {
    const html = document.documentElement; const was = html.getAttribute('data-theme');
    html.setAttribute('data-theme', 'dark');
    return () => { if (was === null) html.removeAttribute('data-theme'); else html.setAttribute('data-theme', was); };
  }, []);
  // 썸네일(갤러리 카드 · 장면 띠)의 화면 밖 모델 뷰어는 편집기를 떠날 때 닫는다 — WebGL 컨텍스트가 쌓이지 않게. 그린 그림(캐시)은 남는다
  useEffect(() => () => { void releaseThumbModels(); }, []);

  // 키보드: 정의는 editor/shortcuts의 표 하나 (도움말 시트도 그 표). ⌘Z · ⇧⌘Z/⌘Y · Space · ←/→ (Shift = 1초) · Home/End는 두 모드 모두,
  // Fine-tune에서만 S(나누기) · Q/W(앞/뒤 자르기) · Delete · ⇧Delete(리플 삭제) · ⌘D · ⌘C/⌘V · M(마커) · N(스냅) · +/-(확대) · ?(도움말). 글자를 쓰는 중이거나 대화상자가 열려 있으면 하지 않는다
  const fine = mode === 'fine' && !phone;
  const acts = useTimelineActions({ snapshot: s, selection: ed.selection, frame: play.frame, dispatch: ed.dispatch, select: ed.select, report, seek: play.seek, undo: ed.undo, ui: sh.tl });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (isTypingTarget(el)) return;
      const id = matchShortcut(e); if (!id) return;
      const k = e.key.toLowerCase();
      if (sh.image && (id === 'play' || id === 'frame-step' || id === 'second-step' || id === 'jump')) return; // 이미지에는 재생 · 프레임 이동이 없다
      switch (id) {
        case 'undo': e.preventDefault(); ed.undo(); return;
        case 'redo': e.preventDefault(); ed.redo(); return;
        case 'play': if (!el?.closest('button, a, [role="option"], [role="tab"], [role="radio"]')) { e.preventDefault(); play.toggle(); } return;
        case 'frame-step': case 'second-step':
          if (el?.closest('[role="option"], [role="tab"], [role="slider"], [role="radio"], [role="radiogroup"], input')) return;
          e.preventDefault(); play.seek(play.frame + (k === 'arrowright' ? 1 : -1) * (e.shiftKey ? s.fps : EDITOR_CONFIG.nudgeFrames)); return;
        case 'jump': e.preventDefault(); play.seek(k === 'home' ? 0 : s.durationFrames - 1); return;
      }
      if (!fine && !(mode === 'fine' && id === 'duplicate')) return;
      switch (id) {
        case 'duplicate': e.preventDefault(); acts.duplicate(); return;
        case 'split': e.preventDefault(); acts.split(); return;
        case 'cut-before': e.preventDefault(); acts.cut('before'); return;
        case 'cut-after': e.preventDefault(); acts.cut('after'); return;
        case 'delete': e.preventDefault(); acts.remove(); return;
        case 'ripple': e.preventDefault(); if (acts.selClip) acts.ripple(); else acts.remove(); return;
        case 'copy': if (acts.selClip && !window.getSelection()?.toString()) { e.preventDefault(); acts.copy(); } return;
        case 'paste': if (sh.tl.copiedRef.current) { e.preventDefault(); acts.paste(); } return;
        case 'marker': e.preventDefault(); acts.addMarker(); return;
        case 'snap': e.preventDefault(); sh.tl.setSnap((v) => !v); return;
        case 'zoom-in': e.preventDefault(); zoomBy(sh.setPps, 1.5); return;
        case 'zoom-out': e.preventDefault(); zoomBy(sh.setPps, 1 / 1.5); return;
        case 'help': e.preventDefault(); sh.tl.setHelpOpen(true); return;
      }
    };
    addEventListener('keydown', onKey); return () => removeEventListener('keydown', onKey);
  }, [ed, s, play, report, phone, mode, fine, acts, sh]);

  // 이미지: 글자 패널이 열려 있을 때 어디서든 Esc = 이미지 전체로 (패널 안 · 캔버스의 글자 위에서는 그쪽이 먼저 받는다). 대화상자가 열려 있으면 그 Esc가 먼저
  useEffect(() => {
    if (!sh.image || !sh.selText) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      e.preventDefault(); sh.selectText(null);
    };
    addEventListener('keydown', onEsc); return () => removeEventListener('keydown', onEsc);
  }, [sh.image, !!sh.selText]); // eslint-disable-line react-hooks/exhaustive-deps

  const sceneView: SceneView = {
    safeZoneOn: sh.safeAll, safeZone: (id) => sh.safeAll && !sh.safeOff.has(id),
    setSafeZone: (id, on) => sh.setSafeOff((x) => { const n = new Set(x); if (on) n.delete(id); else n.add(id); return n; }),
  };

  return (
    <ShellContext.Provider value={sh}>
      <SceneViewContext.Provider value={sceneView}>
        <div className={`lf-mle lf-ed5${phone ? ' lf-mle--phone' : ''}`} data-theme="dark" data-mode={mode} data-phone={phone || undefined} data-image={sh.image || undefined}
          {...(phone && sh.selText ? { 'data-text-sheet': '', style: { ['--mit-sheet-max' as string]: `${IMAGE_TEXT_PANEL.sheetMaxHeightVh}vh` } } : {})}>
          {/* 모델을 기다리는 템플릿 바꾸기 안내 — 늘 있는 라이브 영역 하나 (카드는 라디오라 그 안의 상태 글이 읽히지 않을 수 있다. 카드의 보이는 글은 aria-hidden) */}
          <span className="lf-visually-hidden" role="status" aria-live="polite" data-testid="tpl-pending-status">{sh.pendingTemplate ? sh.t('Your model is still loading. This template applies as soon as it’s ready.') : ''}</span>
          {pointsView ? <><Banners sh={sh} /><PointsEditor sh={sh} tour={query.get('tour') === '1'} onDone={() => setPoints(false)} /></> : <>
          <TopBar sh={sh} onTour={() => setTouring('replay')} onPoints={() => { play.pause(); setPoints(true); }} />
          {phone && !sh.camEdit && !sh.image && <div className="lf-ed5-modebar"><ModeSwitch sh={sh} fullWidth /></div>}
          <Banners sh={sh} />
          {phone ? <PhoneBody sh={sh} onTour={() => setTouring('replay')} /> : (
            <div className="lf-ed5-body">
              {sh.image ? <ImageLayers sh={sh} /> : mode === 'template' ? <TemplateGallery sh={sh} /> : <SceneList sh={sh} />}
              <main className="lf-ed5-center" aria-label={sh.t('Preview')}>
                <ShellPreview sh={sh} />
                {mode === 'template' && !sh.image && <SceneStrip sh={sh} />}
                {mode === 'template' && !sh.image && <CameraEnds sh={sh} />}
              </main>
              {mode === 'template' ? (sh.selText ? <ImageTextPanel /> : <MakeItYours sh={sh} />) : <Inspector sh={sh} />}
              {/* 타임라인은 가운데 칸 아래에 보이지만 키보드 순서는 Inspector 뒤 (예전 편집기와 같은 순서) */}
              {mode === 'fine' && <div className="lf-ed5-tl"><FineTuneTimeline sh={sh} /></div>}
            </div>
          )}
          </>}
          <Dialogs sh={sh} />
          <LeaveGuard sh={sh} />
          <AsmChunks />
          <MediaTour sh={sh} open={touring !== null} auto={touring === 'auto'} onClose={() => setTouring(null)} />
        </div>
      </SceneViewContext.Provider>
    </ShellContext.Provider>
  );
}

/**
 * 저장 안 한 것이 있을 때 다른 화면으로 가면: 먼저 저장해 보고, 되면 그대로 간다. 안 되면 버리고 나가기 · 계속 편집 · 다시 저장하고 나가기를 묻는다 (IA v3.1 7절 · 시안 11 ②, M08).
 * 창 닫기 · 새로 고침은 useEditor의 beforeunload가 묻는다
 */
function LeaveGuard({ sh }: { sh: Shell }) {
  const { ed, t } = sh;
  const blocker = useBlocker(({ currentLocation, nextLocation }) => ed.dirtyNow() && currentLocation.pathname !== nextLocation.pathname);
  const [ask, setAsk] = useState(false); const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (blocker.state !== 'blocked') { setAsk(false); return; }
    void ed.flush().then((ok) => (ok ? blocker.proceed() : setAsk(true)));
  }, [blocker.state]); // eslint-disable-line react-hooks/exhaustive-deps
  const retry = async () => {
    setBusy(true);
    try { if (await ed.retrySave()) blocker.proceed?.(); } finally { setBusy(false); }
  };
  return (
    <Dialog open={ask && blocker.state === 'blocked'} onOpenChange={(open) => { if (!open) blocker.reset?.(); }} size="md" className="lf-leave" closeLabel={t('Close')}
      title={t('You have changes that aren’t saved')}
      description={ed.savedAt ? t('What you changed after {time} isn’t saved yet. If you leave now, it’s gone.', { time: saveTime(t, ed.savedAt) }) : t('Your latest changes aren’t saved yet. If you leave now, they’re gone.')}
      footer={<>
        <Button variant="danger" className="lf-leave__drop" onClick={() => { ed.discard(); blocker.proceed?.(); }}>{t('Discard and leave')}</Button>
        <Button variant="secondary" onClick={() => blocker.reset?.()}>{t('Keep editing')}</Button>
        <Button variant="primary" loading={busy} onClick={() => void retry()}>{t('Save again and leave')}</Button>
      </>}>
      {null}
    </Dialog>
  );
}

/** 카메라 편집 중인 컷 (모델이 준비된 3D 컷) — 도크 · 안내 줄이 읽는다. 재생 중 프레임마다 다시 구하지 않게 한 번만 */
function useDockCut(sh: Shell) {
  const { s, camEdit, modelInfo } = sh; const bounds = modelInfo?.bounds ?? null;
  return useMemo(() => (camEdit && bounds ? cameraCutState(s, camEdit.sceneId, bounds) : null), [s, camEdit?.sceneId, bounds]); // eslint-disable-line react-hooks/exhaustive-deps
}

/**
 * 가운데 미리보기 하나 — 두 모드가 같은 재생 헤드 · 같은 장면 그래프 · 같은 안전영역 설정을 쓴다 (모두 evaluate() + viewer.showSceneFrame(sceneFrameView)).
 * Template: 합성 캔버스(바닥 그림자 — QuickPreview) + 재생 줄 끝에 비율 · 안전영역. Fine-tune: 뷰포트 도구가 붙은 미리보기(Preview edit) + 격자 · 안전영역 · 점검 · 보는 비율 + 재생 줄
 */
export function ShellPreview({ sh, compact }: { sh: Shell; compact?: boolean }) {
  const { t, s, play, mode, files, title, onModel } = sh;
  const { toast } = useToast();
  const dockCut = useDockCut(sh);
  const dockChips = !!dockCut && dockHasChips(s, dockCut);
  if (mode === 'template') {
    // 안전영역은 9:16에서만 (ED26: 다른 비율은 단추가 꺼지고 말풍선이 "The safe zone is for 9:16 videos.") — 오버레이 · 경고 · 단추가 모두 이 한 판단을 따른다
    const vertical = s.aspect === '9:16'; const zoneOn = sh.safeAll && vertical;
    const why = vertical ? undefined : sh.image ? t('The safe zone is for 9:16 images.') : t('The safe zone is for 9:16 videos.');
    const extra = !compact && (
      <>
      {s.templateSlug === 'photo-carousel' && <SlideNav />}
      <span className="lf-ed5-under">
        <SegmentedControl<MediaAspect> aria-label={t('Aspect ratio')} size="md" value={s.aspect} onValueChange={(a) => sh.edit((x) => setAspect(x, a))} options={ASPECTS.map((a) => ({ value: a, label: a }))} />
        <span title={why}>
          <Button size="md" variant={zoneOn ? 'soft' : 'ghost'} aria-pressed={zoneOn} disabled={!vertical} title={why} leadingIcon={<Scan size={16} />} onClick={() => sh.setSafe((v) => !v)} data-testid="safe-zone-button">{t('Safe zone')}</Button>
        </span>
      </span>
      </>
    );
    // 폰 (EDM11): 미리보기 오른쪽 위 모서리의 44px 단추
    // 왼쪽 위에는 되돌리기 · 다시 하기
    const corner = compact && (
      <>
        <PhoneHistory sh={sh} />
        <span className="lf-mq-preview__corner" title={why}>
          <IconButton aria-label={t('Safe zone')} variant="secondary" size="lg" aria-pressed={zoneOn} disabled={!vertical} icon={<Scan size={20} />} onClick={() => sh.setSafe((v) => !v)} data-testid="safe-zone-button" />
        </span>
      </>
    );
    // 카메라 (D10): 시점 편집 중이면 그 시점의 자세 · 편집 도구, 아니면 칩 · 끌어서 편집 시작 (폰은 Edit camera에서만 끈다)
    const camBounds = sh.modelInfo?.bounds ?? null;
    const apply = (op: Parameters<typeof sh.edit>[0], key?: string) => sh.edit(op, key);
    // 조립 템플릿의 후크 · 등장: 끌기는 둘러보기만 (저장은 아래 패널의 단추) — 도크 없음
    const atScene = sortedScenes(s.scenes).find((x) => play.frame >= x.startFrame && play.frame < x.startFrame + x.durationFrames);
    const lookScene = !sh.camEdit && !play.playing && camBounds && atScene && cameraEndsScene(s, atScene) ? atScene : null;
    const cameraLayer = lookScene && camBounds ? <CameraLook aspect={aspectRatio(s.aspect)} onLook={(pose) => sh.setLook({ sceneId: lookScene.id, frame: play.frame, pose })}
      pose={() => sh.look?.pose ?? cameraPoseAt(s, lookScene, play.frame - lookScene.startFrame, camBounds)} />
      : <CameraStage s={s} bounds={camBounds} frame={play.frame} playing={play.playing} target={sh.camEdit} apply={apply} onEdit={sh.openCamera} onGesture={sh.camTip.on ? sh.camTip.dismiss : undefined} {...(compact ? { phone: true } : {})} />;
    // 카메라 도크 (D15 옵션 C): 데스크톱은 영상 바로 아래 (폰은 영상 밑 시트 — PhoneBody). 자리는 편집을 여는 순간부터 닫을 때까지 같다
    const dock = !compact && sh.camEdit && camBounds ? (layout: DockLayout) => <CameraDock s={s} facts={sh.facts} bounds={camBounds} target={sh.camEdit!} tip={sh.camTip} apply={apply} layout={layout}
      onSide={(side) => sh.openCamera({ sceneId: sh.camEdit!.sceneId, side })} onDone={() => sh.openCamera(null)} onFineTune={sh.cameraInFineTune} /> : undefined;
    // 폰: 안내 · 경고 · 잠금 줄은 영상 아래쪽에 겹쳐 뜬다 (시트는 컨트롤만 — 영상을 더 크게)
    const phoneNote = compact && sh.camEdit && dockCut ? <CameraNote st={dockCut} tip={sh.camTip} apply={apply} phone /> : null;
    // 편집 중 고정 자세는 멈춰 있고 재생 헤드가 그 시점 프레임일 때만 (재생 · 다른 컷 · 다른 프레임은 evaluate 그대로)
    const pose = editPoseAt(s, sh.camEdit, camBounds, play.frame, play.playing);
    const editPose = pose && sh.camEdit ? { sceneId: sh.camEdit.sceneId, pose } : sh.look;
    return (
      <div className="lf-ed5-preview" data-mode="template" data-camera-edit={sh.camEdit ? sh.camEdit.side : undefined}>
        <QuickPreview snapshot={s} files={files} title={title} safeZone={zoneOn && !sh.camEdit} grid={false} {...(sh.image ? { still: true } : {})} onModel={onModel} onModelFailed={sh.onModelFailed} {...(compact ? { compact } : {})}
          frame={play.frame} playing={play.playing} onSeek={play.seek} onPlaying={play.setPlaying} extra={extra} corner={sh.camEdit ? undefined : corner} credit={sh.p.model?.credit ?? null}
          onMoveUp={(fix) => sh.edit((x) => applyQualityFix(x, fix, { aspect: x.aspect, bounds: sh.bounds }))}
          cameraLayer={cameraLayer} cameraPose={editPose} dock={dock} dockPx={dock ? (layout: DockLayout) => dockSpacePx(dockChips, layout) : undefined} overlay={phoneNote}
          // 카메라 시점 편집 중에는 글자 층을 끈다 (미리보기 어디를 끌어도 카메라) — 편집하지 않을 때는 글자 위는 글자, 빈 곳은 카메라
          // 글자 고르기 · 옮기기 · 지우기 (슬라이스 TM) — 같은 되돌리기 이력. 지우면 "Text removed · Undo"
          {...(sh.camEdit ? {} : { textEdit: { apply: sh.ed.apply, onEditClosing: () => sh.setClosingAsk(true), ...(sh.image ? { selected: sh.pickedText, onSelect: sh.selectText } : {}), onRemoved: ({ off, before, after }) => toast({ title: t('Text removed'), ...(off ? { description: t('Turn it on again in Words.') } : {}), tone: 'success',
            // 지운 뒤 다른 편집이 있었으면 이력 한 단계 되돌리기가 그 편집을 지운다 — 그때는 지운 글자만 다시 넣는다
            action: { label: t('Undo'), onClick: () => undoRemovedText(sh.ed, before, after, () => toast({ title: t('Couldn’t bring that text back. Use Undo at the top.'), tone: 'info' })) } }) } })} />
        <PhotoTools sh={sh} />
      </div>
    );
  }
  return <>
    <FinePreview sh={sh} compact={compact} />
    <PhotoTools sh={sh} />
  </>;
}

function FinePreview({ sh, compact }: { sh: Shell; compact?: boolean }) {
  const { t, s, p, play, ed, view, setView, grid, setGrid, safeAll, setSafe, safeOff, current, sceneLabel, selClip, rawDispatch, report, dispatch, bounds, onModel, scenes } = sh;
  const other = view !== s.aspect;
  const own = !!selClip && hasAspectBox(selClip, view); // 고른 글자 · 요소가 이 비율에서 따로 둔 자리를 가졌나
  const shown = useShownSnapshot(sh);
  const modelAssetId = s.assets.find((a) => a.kind === 'model')?.id ?? null;
  const safe = safeAll && !safeOff.has(current.id);
  const transport = (
    <div className="lf-mle-transport">
      <span className="lf-mle-transport__time"><b>{clock(play.frame, s.fps)}</b> / {clock(s.durationFrames, s.fps)} · {t('frame {n}', { n: play.frame })}</span>
      <div className="lf-row" style={{ gap: 4 }}>
        <IconButton variant="ghost" aria-label={t('Previous scene')} icon={<SkipBack size={18} />} onClick={() => { const i = scenes.indexOf(current); const sc = play.frame > current.startFrame ? current : scenes[Math.max(0, i - 1)]!; play.seek(sc.startFrame); }} />
        <IconButton variant="secondary" size="lg" aria-label={play.playing ? t('Pause') : t('Play')} aria-keyshortcuts="Space" icon={play.playing ? <Pause size={18} /> : <Play size={18} />} onClick={play.toggle} data-testid="editor-play" />
        <IconButton variant="ghost" aria-label={t('Next scene')} icon={<SkipForward size={18} />} onClick={() => { const n = scenes[scenes.indexOf(current) + 1]; play.seek(n ? n.startFrame : s.durationFrames - 1); }} />
      </div>
      <input type="range" className="lf-mle-scrub" min={0} max={Math.max(0, s.durationFrames - 1)} step={1} value={play.frame} aria-label={t('Playhead')}
        aria-valuetext={t('{time}, frame {n}', { time: clock(play.frame, s.fps), n: play.frame })} onChange={(e) => play.seek(Number(e.currentTarget.value))} data-testid="editor-scrub" />
    </div>
  );
  const preview = <Preview snapshot={shown} frame={play.frame} project={p} modelAssetId={modelAssetId} safeZone={safe} grid={grid} onModel={onModel} onModelFailed={sh.onModelFailed}
    {...(compact ? { maxHeightVh: 45, direct: { selection: ed.selection, select: ed.select, dispatch, report } } : { edit: { selection: ed.selection, select: ed.select, dispatch, report } })} playing={play.playing} />;
  if (compact) return <div className="lf-mle-card"><div className="lf-ed5-finehist">{preview}<PhoneHistory sh={sh} /></div>{transport}</div>;
  return (
    <div className="lf-ed5-preview" data-mode="fine">
      <div className="lf-mle-tools">
        <span className="lf-caption">{sceneLabel}</span>
        <div className="lf-row" style={{ gap: 4 }}>
          <label className="lf-mle-scn-aspect lf-mw2c-aspect" title={t('Shape to preview')}><RectangleHorizontal size={16} aria-hidden />
            <select value={view} onChange={(e) => setView(e.currentTarget.value as MediaAspect)} aria-label={t('Shape to preview')} data-testid="editor-aspect">
              {MEDIA_ASPECTS.map((a) => <option key={a} value={a}>{a === s.aspect ? t('{aspect} (project)', { aspect: a }) : a}</option>)}
            </select>
          </label>
          <Button size="sm" variant={grid ? 'soft' : 'ghost'} aria-pressed={grid} leadingIcon={<Grid3x3 size={14} />} onClick={() => setGrid((g) => !g)}>{t('Grid')}</Button>
          <Button size="sm" variant={safeAll ? 'soft' : 'ghost'} aria-pressed={safeAll} leadingIcon={<Scan size={14} />} onClick={() => setSafe((v) => !v)}>{t('Safe zone')}</Button>
          <QualityButton snapshot={s} aspect={view} bounds={bounds} photos={photoDimsFrom(sh.files)} dispatch={ed.dispatch} select={ed.select} seek={play.seek} report={report} />
        </div>
      </div>
      {other && (
        <div className="lf-mw2c-shape" data-testid="shape-note">
          <span>{t('You’re looking at the {aspect} version. Text and elements you move here change only in {aspect}.', { aspect: view })}</span>
          <span className="lf-row" style={{ gap: 4 }}>
            {/* 따로 둔 자리가 없을 때도 자리를 지킨다 (숨김): 끌어서 처음 따로 둔 자리가 생길 때 안내 줄이 두 줄로 바뀌어 미리보기가 줄어들던 것을 막는다 */}
            <Button size="sm" variant="secondary" leadingIcon={<RotateCcw size={14} />} data-testid="shape-reset" disabled={!own} aria-hidden={own ? undefined : true} tabIndex={own ? undefined : -1} style={own ? undefined : { visibility: 'hidden' }}
              onClick={() => { if (selClip) report(rawDispatch({ type: 'set-aspect-box', clipId: selClip.id, aspect: view, box: null })); }}>{t('Reset for this shape')}</Button>
            <Button size="sm" variant="ghost" onClick={() => setView(s.aspect)}>{t('Back to {aspect}', { aspect: s.aspect })}</Button>
          </span>
        </div>
      )}
      {preview}
      {transport}
    </div>
  );
}

/** 폰: 되돌리기 · 다시 하기는 미리보기 왼쪽 위 (머리글에는 뒤로 · 이름 · 내보내기만) */
function PhoneHistory({ sh }: { sh: Shell }) {
  const { t, ed } = sh;
  return (
    <span className="lf-ed5-history">
      <IconButton variant="secondary" size="lg" aria-label={t('Undo')} aria-keyshortcuts="Control+Z Meta+Z" icon={<Undo2 size={20} />} onClick={ed.undo} disabled={!ed.canUndo} />
      <IconButton variant="secondary" size="lg" aria-label={t('Redo')} aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z" icon={<Redo2 size={20} />} onClick={ed.redo} disabled={!ed.canRedo} />
    </span>
  );
}

/** Fine-tune에서 다른 비율을 보면 그 비율로 다시 놓인 모습 (내보내기와 같은 reflowSnapshot) */
function useShownSnapshot(sh: Shell) {
  const { s, view } = sh;
  const memo = useRef<{ s: typeof s; view: MediaAspect; out: typeof s } | null>(null);
  if (!memo.current || memo.current.s !== s || memo.current.view !== view) memo.current = { s, view, out: reflowSnapshot(s, view) };
  return memo.current.out;
}

/** MLST "Autosave failed" · 지난번에 저장하지 못한 편집 되살리기. 저장 상태 · "다시 저장"은 위 막대에 있고, 띠는 휴대폰(자리가 좁다)과 다시 해도 안 되는 까닭이 있을 때 */
function Banners({ sh }: { sh: Shell }) {
  const { ed, t, phone } = sh;
  const failed = ed.state === 'failed' || ed.state === 'offline';
  return <>
    {/* 실제 단계가 없는 모델의 조립 · 분해 영상 (IA v3.1 · PRD R04): 임의의 순서를 실제 설계처럼 보이게 하지 않는다 */}
    {!sh.image && stagedOrder(sh.s, buildStepsOf(sh.p.model)) && (
      <div className="lf-mle-banner" role="note" data-testid="staged-order">
        <Info size={16} aria-hidden /><span><b>{t('Staged order')}</b> · {t('This file has no build steps, so the order in this video is staged for looks. It isn’t how the model was built.')}</span>
      </div>
    )}
    {ed.restore && (
      <div className="lf-mle-banner" role="alert">
        <TriangleAlert size={16} aria-hidden /><span>{t('Some changes from your last visit weren’t saved.')}</span>
        <Button size="sm" variant="secondary" onClick={ed.restoreDraft}>{t('Restore them')}</Button>
        <Button size="sm" variant="ghost" onClick={ed.dropDraft}>{t('Discard')}</Button>
      </div>
    )}
    {((failed && (phone || ed.error)) || (phone && ed.state === 'conflict')) && (
      <div className="lf-mle-banner lf-mle-banner--save" role="alert" data-testid="save-banner">
        <TriangleAlert size={16} aria-hidden /><span>{ed.error ? t(ed.error) : saveLine(t, ed.state, ed.savedAt)}</span>
        {phone ? <SaveAction sh={sh} /> : null}
      </div>
    )}
  </>;
}

/** 대화상자들: 충돌 · 템플릿 바꾸기 · 이름 바꾸기 · 스타일 확인 · 내보내기 패널 */
function Dialogs({ sh }: { sh: Shell }) {
  const { t, ed, p, s, title } = sh;
  const { toast } = useToast();
  // 닫으면 고치던 것을 계속 볼 수 있다 — 저장은 멈춘 채로, 위 막대의 "사본으로 저장"이 남는다
  const [closed, setClosed] = useState(false);
  useEffect(() => { if (!ed.conflict) setClosed(false); }, [ed.conflict]);
  return <>
    <Dialog open={!!ed.conflict && !closed} onOpenChange={(open) => { if (!open) setClosed(true); }} dismissible={false} title={t('This project changed somewhere else')}
      description={t('You and another tab both edited “{title}”. Nothing was overwritten.', { title })}
      footer={<>
        <Button variant="secondary" onClick={ed.useLatest}>{t('Use the latest')}</Button>
        <Button variant="primary" onClick={async () => { const r = await ed.keepCopy(); if (r !== true) toast({ title: r ? t(r, { n: PROJECTS_MAX }) : t('Couldn’t make the copy. Try again.'), tone: 'danger' }); }}>{t('Keep mine as a copy')}</Button>
      </>}>
      <p className="lf-caption" style={{ margin: 0 }}>{t('“Use the latest” shows the saved version and drops your changes here. “Keep mine as a copy” puts your changes in a new project and leaves this one as it is.')}</p>
    </Dialog>
    {sh.renaming && <RenameDialog title={title} onClose={() => sh.setRenaming(false)} onSave={sh.rename} />}
    {sh.style.dialog}
    <ExportPanelHost projectId={p.id} open={sh.exportOpen} onClose={sh.closeExport} />
  </>;
}

/* ── 휴대폰 */
/** 바닥 시트가 닫히는 것을 기다리는 시간 */
const SHEET_CLOSE_MS = 60;

/** Template 아래 탭 줄 (EDM01 — 3단계가 시트를 새로 그린다): 지금은 예전 Quick 휴대폰 시트를 연다 */
const PHONE_TABS: [TemplateSheet, string, ReactNode][] = [
  ['template', 'Template', <LayoutTemplate key="i" size={24} aria-hidden />], ['text', 'Words', <MessageSquareText key="i" size={24} aria-hidden />],
  ['style', 'Look', <Palette key="i" size={24} aria-hidden />], ['music', 'Sound', <Music key="i" size={24} aria-hidden />], ['format', 'Format', <RectangleHorizontal key="i" size={24} aria-hidden />],
];

/** 템플릿 개편 S2(makeV3) 폰 탭: Template · Look · Motion · Audio · More (F1m~F10m) */
const PHONE_TABS_V3: [TemplateSheet, string, ReactNode][] = [
  ['template', 'Template', <LayoutTemplate key="i" size={24} aria-hidden />], ['style', 'Look', <Palette key="i" size={24} aria-hidden />], ['motion', 'Motion', <Activity key="i" size={24} aria-hidden />],
  ['music', 'Audio', <Music key="i" size={24} aria-hidden />], ['more', 'More', <Ellipsis key="i" size={24} aria-hidden />],
];

function PhoneBody({ sh, onTour }: { sh: Shell; onTour: () => void }) {
  const { t, mode } = sh;
  const [sheet, setSheet] = useState<TemplateSheet | null>(null);
  // 시트 안의 "둘러보기 다시 보기": 시트를 닫고, 그 시트를 연 탭에 포커스를 둔 다음 시작한다 (둘러보기를 닫으면 그 탭으로 돌아온다)
  const replayTour = () => {
    const tab = sheet === 'format' && !makeV3(sh) ? 'format' : 'more';
    setSheet(null);
    window.setTimeout(() => { document.querySelector<HTMLElement>(`[data-testid="phone-tab-${tab}"], [data-tab="${tab}"]`)?.focus(); onTour(); }, SHEET_CLOSE_MS);
  };
  // 카메라 시점 편집 (CAMM02 · CAMM03): 시트를 닫고 "Edit camera" 모드 — 위에 미리보기(도구 · 거리 눈금), 아래에 편집 칸. Done이면 연 시트(Format)로 돌아간다
  const camFrom = useRef<TemplateSheet | null>(null);
  useEffect(() => { if (sh.camEdit && sheet) { camFrom.current = sheet; setSheet(null); } }, [sh.camEdit]); // eslint-disable-line react-hooks/exhaustive-deps
  // 덩어리 나누기 화면(조립 패널의 단추)도 같다: 열린 시트(Motion)를 닫아 두었다가 화면을 닫으면 돌려 놓는다 — 시트의 Dialog가 위에 남아 눌림을 가로채지 않게
  const chunksFrom = useRef<TemplateSheet | null>(null);
  useEffect(() => {
    if (sh.chunks) { if (sheet) { chunksFrom.current = sheet; setSheet(null); } }
    else if (chunksFrom.current) { setSheet(chunksFrom.current); chunksFrom.current = null; }
  }, [sh.chunks]); // eslint-disable-line react-hooks/exhaustive-deps
  const closeCamera = () => { sh.openCamera(null); if (camFrom.current) { setSheet(camFrom.current); camFrom.current = null; } };
  // 미리보기에서 끝 글의 "고치기" (템플릿 통합 C): Words 시트를 연다 — 칸이 포커스한다
  useEffect(() => { if (sh.closingAsk) setSheet('text'); }, [sh.closingAsk]);
  if (mode === 'template') {
    // Words · Look · Sound · Format 탭은 makeit.tsx의 바닥 시트 (길이 · Details는 Format 안). Template 시트는 갤러리 쪽(TemplatePhone)
    const v3 = makeV3(sh);
    const miSheet = v3 ? sheet : sheet === 'text' || sheet === 'style' || sheet === 'music' || sheet === 'format' || sheet === 'photos' || sheet === 'photolist' ? sheet : null;
    const cam = sh.camEdit; const camBounds = sh.modelInfo?.bounds ?? null;
    return <>
      <main className={`lf-mq-phone lf-ed5-phone${cam ? ' lf-mcv-phone' : ''}`} style={cam ? { ['--cdock-preview-min' as string]: `${CAMERA_DOCK_CONFIG.phone.previewMinPx}px` } : undefined}>
        {cam ? <CameraPhoneBar onClose={closeCamera} onUndo={sh.ed.undo} canUndo={sh.ed.canUndo} onRedo={sh.ed.redo} canRedo={sh.ed.canRedo} save={<SaveBadge state={sh.ed.state} savedAt={sh.ed.savedAt} t={t} short />} /> : null}
        <ShellPreview sh={sh} compact />
        {!cam && !sh.image && <CameraEnds sh={sh} compact />}
        {cam && camBounds ? (
          <CameraDock s={sh.s} facts={sh.facts} bounds={camBounds} target={cam} tip={sh.camTip} apply={(op, key) => sh.edit(op, key)} phone
            onSide={(side) => sh.openCamera({ sceneId: cam.sceneId, side })} onDone={closeCamera} onFineTune={sh.cameraInFineTune} />
        ) : sh.image ? null : v3 ? <MovedNote /> : <TemplatePhone sheet={sheet && !miSheet ? sheet : null} setSheet={setSheet} />}
      </main>
      {!sh.camEdit && <nav className="lf-ed5-tabbar" aria-label={t('Editor sections')}>
        {/* 사진 템플릿(실물 창작자 P1)은 탭이 여섯 개: Template 다음에 첫 묶음 이름의 탭 (Timelapse · Before & After) — 3D 카메라가 없어 Details는 없다 */}
        {v3 ? PHONE_TABS_V3.map(([k, label, icon]) => (
          <button key={k} type="button" className="lf-ed5-tabbar__item" aria-haspopup="dialog" data-active={(sheet ? (MORE_SHEETS.has(sheet) ? 'more' : sheet) === k : undefined) || undefined} data-testid={`phone-tab-${k}`} onClick={() => setSheet(k)}>{icon}<span>{t(label)}</span></button>
        )) : (sh.image ? PHONE_TABS.filter(([k]) => k !== 'template' && k !== 'music') : isPhotoProject(sh.s) ? [PHONE_TABS[0]!, ['photos', photoTabName(sh.s), <span key="i" aria-hidden style={{ display: 'contents' }}>{photoGroupIcon(sh.s, 24)}</span>] as [TemplateSheet, string, ReactNode], ...PHONE_TABS.slice(1).filter(([k]) => !(k === 'music' && sh.s.templateSlug === 'photo-carousel'))] : PHONE_TABS).map(([k, label, icon]) => (
          <button key={k} type="button" className="lf-ed5-tabbar__item" aria-haspopup="dialog" data-tab={k} onClick={() => setSheet(k)}>{sh.image && k === 'style' ? <WandSparkles size={24} aria-hidden /> : sh.image && k === 'text' ? <Type size={24} aria-hidden /> : icon}<span>{label === 'Focus' ? t.ctx('Focus', 'tab') : sh.image && k === 'style' ? t('Retouch') : t(label)}</span></button>
        ))}
      </nav>}
      {sh.image && sh.selText ? <ImageTextPanel sheet /> : <MakeItSheet sheet={miSheet} setSheet={(v) => setSheet((v as TemplateSheet | null) ?? null)} {...(sh.image ? {} : { onTour: replayTour })} />}
    </>;
  }
  return <FinePhone sh={sh} onTour={onTour} />;
}

/** Fine-tune 휴대폰 (예전 편집기 MLM03 그대로 — EDM04는 3단계): 미리보기 · 장면 줄 · 고른 장면 · 더 많은 설정 시트 · "컴퓨터에서" 안내 */
function FinePhone({ sh, onTour }: { sh: Shell; onTour: () => void }) {
  const { t, s, p, ed, scenes, current, sceneLabel, report, panelProps, panelDispatch, play, setSwitchTo } = sh;
  const { toast } = useToast();
  return (
    <main className="lf-mle-phone">
      <ShellPreview sh={sh} compact />
      <ol className="lf-mle-strip" aria-label={t('Scenes')}>
        {scenes.map((sc, i) => (
          <li key={sc.id}><button type="button" className="lf-mle-strip__item" aria-pressed={sc.id === current.id} onClick={() => ed.select({ kind: 'scene', id: sc.id })} data-testid="phone-scene">
            <span className="lf-mle-strip__swatch" style={{ background: BACKGROUNDS[sc.environment.background].swatch }} aria-hidden />
            <span className="lf-clamp1">{i + 1}. {sceneName(t, sc)}</span>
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
            templates: (close) => <TemplatesDrawer snapshot={s} compact hasBuildSteps={!!p.model?.steps} v3={!!sh.d.templatesV3} asm={!!sh.d.assemblyV1} onPick={(slug) => { close(); setSwitchTo(slug); }} />,
            media: () => <MediaDrawer snapshot={s} project={panelProps.project} sceneId={current.id} sceneLabel={sceneLabel} dispatch={panelDispatch} flush={ed.flush} compact />,
            elements: () => <ElementsDrawer snapshot={s} project={panelProps.project} dispatch={panelDispatch} select={ed.select} selection={ed.selection} sceneId={current.id} aspect={sh.view} />,
          }} />
        </div>
      </section>
      {/* 고른 것의 아래 툴바 (슬라이스 B — FT-BM01~BM03): 글자 · 요소 · 장면 */}
      <PhoneSelectionBar sh={sh} />
      <div className="lf-mle-card lf-mle-note" role="note">
        <Monitor size={18} aria-hidden />
        <div className="lf-stack" style={{ gap: 4 }}>
          <b>{t('Timeline and keyframes need a bigger screen')}</b>
          <span className="lf-caption">{t('You can reorder scenes, change lengths and text here. Open the project on a computer for the full editor.')}</span>
          {/* MLST "Feature not on phones": 컴퓨터에서 열 주소를 복사한다 (공유가 아니다 — 주인만 열린다) */}
          <div><Button size="sm" variant="secondary" leadingIcon={<Link2 size={14} />} data-testid="copy-editor-link"
            onClick={() => { void navigator.clipboard?.writeText(`${location.origin}/studio/media/projects/${p.id}/edit?mode=fine`).then(() => toast({ title: t('Link copied'), tone: 'success' }), () => toast({ title: t('Couldn’t copy the link. Open Media on your computer instead.'), tone: 'info' })); }}>
            {t('Copy a link to open on my computer')}</Button></div>
          {/* 머리글에서 뺀 둘러보기 다시 보기 — Template 모드는 더 보기 · 형식 시트, Fine-tune은 여기 */}
          {!sh.image && <div><Button size="sm" variant="ghost" leadingIcon={<CircleHelp size={14} />} data-testid="tour-replay" aria-haspopup="dialog" onClick={onTour}>{t('Replay the tour')}</Button></div>}
        </div>
      </div>
    </main>
  );
}

/** 폰의 선택 띠 + 툴바: 고른 클립(글자 · 요소)이나 장면의 일을 아래에 붙여 둔다. 선택 띠의 Done은 장면으로 돌아간다 */
function PhoneSelectionBar({ sh }: { sh: Shell }) {
  const { t, s, ed, play, report, current, bounds } = sh;
  const sel = ed.selection; if (!sel || (sel.kind !== 'clip' && sel.kind !== 'scene')) return null;
  const tr = sel.kind === 'clip' ? s.tracks.find((x) => x.id === sel.trackId) : null; const c = tr?.clips.find((x) => x.id === sel.id) ?? null;
  if (sel.kind === 'clip' && (!c || !tr || (tr.type !== 'text' && tr.type !== 'overlay'))) return null;
  const name = sel.kind === 'scene' ? sceneName(t, current) : c!.text ? textName(t, s, c!, bounds) : t(tr!.name || 'Element');
  const type = sel.kind === 'scene' ? t('Scene') : tr!.type === 'text' ? t('Text clip') : t('Element');
  return (
    <div className="lf-mle-seltb" data-variant="dock" data-testid="phone-selection-bar">
      <div className="lf-mle-seltb__strip">
        <span className="lf-stack" style={{ gap: 0, minWidth: 0 }}><b className="lf-clamp1">{name}</b><span className="lf-caption">{type}</span></span>
        {sel.kind === 'clip' && <button type="button" onClick={() => ed.select({ kind: 'scene', id: current.id })} data-testid="phone-selection-done">{t('Done')}</button>}
      </div>
      <SelectionToolbar snapshot={s} frame={play.frame} edit={{ selection: sel, select: ed.select, dispatch: ed.dispatch, report }} variant="dock" name={name} />
    </div>
  );
}

/** 휴대폰: 패널과 레일 항목을 아래 시트로 (Text · Audio · Camera · Model · Templates · Media · Elements). Esc · 바깥 누르기로 닫는다, 닫으면 연 버튼으로 초점을 돌린다 */
const SHEET_TABS: PanelTab[] = ['text', 'audio', 'camera', 'model'];
type PhoneExtra = 'templates' | 'media' | 'elements';
const PHONE_EXTRA: [PhoneExtra, string][] = [['templates', 'Templates'], ['media', 'Media'], ['elements', 'Elements']];
function PhoneSheet({ t, panel, extra }: { t: T; panel: Omit<EditorPanelProps, 'compact'>; extra: Record<PhoneExtra, (close: () => void) => ReactNode> }) {
  const [open, setOpen] = useState(false); const [tab, setTab] = useState<PanelTab | PhoneExtra>('text');
  const opener = useRef<HTMLButtonElement>(null); const sheet = useRef<HTMLDivElement>(null);
  // 아래 툴바의 Edit · Style · Animation이 Text 탭을 연다 (text-part-bus)
  useEffect(() => { const on = () => { setTab('text'); setOpen(true); }; addEventListener(OPEN_SETTINGS_EVENT, on); return () => removeEventListener(OPEN_SETTINGS_EVENT, on); }, []);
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
              {SHEET_TABS.map((k) => <Tab key={k} value={k}>{t(PANEL_LABEL[k])}</Tab>)}
              {PHONE_EXTRA.map(([k, label]) => <Tab key={k} value={k}>{t(label)}</Tab>)}
            </TabList>
            {SHEET_TABS.map((k) => <TabPanel key={k} value={k}><EditorPanel tab={k} {...panel} compact /></TabPanel>)}
            {PHONE_EXTRA.map(([k]) => <TabPanel key={k} value={k}>{extra[k](close)}</TabPanel>)}
          </Tabs>
        </div>
      </div>
    )}
  </>;
}
