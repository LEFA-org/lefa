// Media Lab v2 편집기 타임라인 (MLE01 아래): 눈금 · 재생 헤드 · 줄(Scenes · Model · 글자 · 음원 트랙 · Effects).
// 장면: 고르기 · 끌어서 순서 바꾸기 · 오른쪽 끝을 끌어 길이 바꾸기 · 재생 헤드에서 나누기 · 복제 · 지우기 · 더하기. 저장된 트랙의 클립: 고르기 · 옮기기 · 앞뒤 자르기 · 나누기 · 지우기.
// 슬라이스 A: 줄 머리의 잠금 · 숨김(음원은 음소거) · 클립 ⋯ 메뉴/우클릭(복사 · 붙여넣기 · 복제 · 앞/뒤 자르기 · 잠금 · 리플 삭제) · 눈금자의 마커(깃발) · 단축키 시트. 동작은 timeline-actions, 키 정의는 shortcuts
// 모든 변경은 dispatch(op) — 끄는 동안은 같은 coalesceKey로 되돌리기 한 단계. 키보드: 재생 헤드는 슬라이더, 고른 것은 Alt+←/→(옮기기) · Alt+Shift+←/→(길이)
// Model 줄(MLE03): 애니메이션 막대 옮기기 · 앞뒤 다이아몬드로 시작 · 끝. Camera 줄(MLE02): 3D 장면마다 카메라 막대 + 키프레임 다이아몬드(끌어 옮기기 · 누르면 그 프레임으로)
import { ArrowLeftToLine, ArrowRightToLine, ClipboardPaste, Copy, Ellipsis, Eye, EyeOff, Flag, Keyboard, Lock, LockOpen, MousePointer2, Plus, Scissors, Trash2, Volume2, VolumeX, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useRef, useState, type Dispatch, type KeyboardEvent, type PointerEvent as RPointerEvent, type SetStateAction } from 'react';
import { DropdownMenu, IconButton, MenuItem, MenuSeparator, Switch, Tooltip } from 'ultima-ds';
import { EDITOR_CONFIG } from '@api/lib/media-editor-config';
import { WAVEFORM_CONFIG } from '@api/lib/media-ft-audio-config';
import type { ProjectAsset } from '@api/lib/media-projects';
import {
  editableCameraKeyframes, moveAnimation, moveCameraKeyframe, removeCameraKeyframe, sortedScenes, trimAnimation,
  type Bounds, type MotionResult, type ProjectSnapshot, type Scene, type Track,
} from '@api/lib/media-scene';
import { beatSnapFrames } from '@api/lib/media-scene/beats';
import { markersOf } from '@api/lib/media-scene/timeline-ops';
import { useT } from '@/lib/i18n';
import { sceneName } from '@/lib/media/scene-name';
import { MarkerList } from './MarkerList';
import { MusicShape } from './MusicShape';
import { MusicStatus, MusicWave } from './MusicWave';
import { TransitionLane } from './TransitionLane';
import { cameraLabel, clockTenths } from './motion-ui';
import type { EditorOp, EditorSelection, OpOutcome } from './panels';
import { ShortcutSheet, ariaShortcut, shortcutHint, useMac } from './shortcuts';
import { clock } from './time';
import { TRACK_LABEL, hasTrackFlags, trackName, useTimelineActions, zoomBy, type TimelineUi } from './timeline-actions';
import '@/styles/media-editor-camera.css';
import '@/styles/media-w3e.css';
import '@/styles/media-ft-timeline.css';

// 장면 나누기 · 고른 것 동작은 timeline-actions로 옮겼다 (편집기 껍데기의 키보드와 같이 쓴다)
export { selectionActions, splitSceneAt } from './timeline-actions';

type Props = {
  snapshot: ProjectSnapshot; frame: number; seek: (f: number) => void;
  selection: EditorSelection; select: (s: EditorSelection) => void;
  dispatch: (op: EditorOp) => OpOutcome;
  /** 거절된 편집의 이유를 알린다 */
  report: (r: OpOutcome) => void;
  /** 모델 상자 (불러온 뒤) — 프리셋 카메라의 키프레임을 끌 때 그 자리에서 굳힌다. 없으면 기본 상자 (evaluate와 같다) */
  modelBounds?: Bounds | null;
  /** 음원 클립마다 비트가 놓인 프로젝트 프레임 (ML-109 — media-scene/beats clipBeatFrames). Audio 줄에 표시 · "Snap to beats" */
  beatMarks?: Record<string, number[]>;
  /** 프로젝트 파일 (음악 줄의 파형이 읽는 주소 · 이름) */
  assets?: Pick<ProjectAsset, 'id' | 'url' | 'name' | 'durationS'>[];
  /** 확대 (픽셀 / 초)를 편집기 껍데기가 가질 때 — 없으면 타임라인이 가진다 */
  zoomState?: { pps: number; setPps: Dispatch<SetStateAction<number>> };
  /** 스냅 · 복사해 둔 클립 · 도움말 · 마커 목록 — 편집기 껍데기가 하나만 두고 키보드와 같이 쓴다 */
  tl: TimelineUi;
  /** 되돌리기 한 단계 (붙여넣기 토스트의 Undo) */
  undo: () => void;
};

type Drag = {
  kind: 'scene-move' | 'scene-end' | 'clip-move' | 'clip-start' | 'clip-end' | 'seek' | 'anim-move' | 'anim-start' | 'anim-end' | 'cam-key' | 'marker';
  id: string; x0: number; f0: number; key: string; moved: boolean;
  /** Model · Camera 줄: 그 장면 · 키프레임 순번 · 끌기 시작 때의 스냅샷 (새 값은 늘 여기서 계산 — 끄는 동안 쌓이지 않는다) · 마지막으로 놓은 장면 로컬 프레임. 마커: index = 지금 마커의 자리 (옮기면 순서가 바뀔 수 있어 따라간다) */
  sceneId?: string; index?: number; from?: ProjectSnapshot; last?: number;
};

/** 눈금자(24px) 아래로 줄이 34px씩 — 클립 메뉴 단추를 고른 클립 줄 위에 얹을 때 */
const RULER_H = 24; const LANE_H = 34;
/** 줄 하나의 높이: 음악 줄은 파형이 보이게 높다 */
const laneHeight = (tr: Pick<Track, 'type'>) => (tr.type === 'audio' ? WAVEFORM_CONFIG.laneHeight : LANE_H);

export function Timeline({ snapshot: s, frame, seek, selection, select, dispatch, report, modelBounds = null, beatMarks = {}, assets = [], zoomState, tl, undo }: Props) {
  const t = useT(); const mac = useMac();
  const [ownPps, setOwnPps] = useState<number>(EDITOR_CONFIG.zoom.initial); // 픽셀 / 초
  // 편집기 껍데기가 확대를 가지면 그것으로 (모드를 바꿔도 남는다)
  const pps = zoomState?.pps ?? ownPps; const setPps = zoomState?.setPps ?? setOwnPps;
  const { snap, setSnap, beatSnap, setBeatSnap } = tl;
  const beats = beatSnapFrames(beatMarks);
  const lanes = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const fpx = pps / s.fps; // 픽셀 / 프레임
  const scenes = sortedScenes(s.scenes);
  const total = s.durationFrames;
  /** 줄 번호(0 = Scenes · 1 = Model · 2 = Camera · 3부터 트랙)의 위쪽 · 높이 — 음악 줄이 높아도 잠금 말풍선 · ⋯ 메뉴가 줄에 붙는다 */
  const laneBox = (lane: number) => { const hs = [LANE_H, LANE_H, LANE_H, ...s.tracks.map(laneHeight), LANE_H]; return { top: RULER_H + hs.slice(0, lane).reduce((a, b) => a + b, 0), h: hs[lane] ?? LANE_H }; };
  const x = (f: number) => f * fpx;
  const act = useTimelineActions({ snapshot: s, selection, frame, dispatch, select, report, seek, undo, ui: tl });
  const { selScene, selClip, selTrack, selAnim, split, duplicate, remove, add } = act;
  const markers = markersOf(s);
  const [menuOpen, setMenuOpen] = useState(false);
  /** 잠긴 클립을 끌려고 했다 — 이유를 잠깐 알린다 (보이는 말풍선 + 읽어 주는 상태 글) */
  const [lockHint, setLockHint] = useState<{ id: string; lane: number; left: number; text: string } | null>(null);
  useEffect(() => {
    if (!lockHint) return;
    const id = setTimeout(() => setLockHint(null), EDITOR_CONFIG.timeline.lockHintMs);
    return () => clearTimeout(id);
  }, [lockHint]);

  // 붙기: 장면 경계 · 재생 헤드 · 클립 끝 · 마커 (8px 안)
  const snapTo = (f: number, skip?: string, skipMarker?: number) => {
    if (!snap) return f;
    const pts = [0, total, frame, ...scenes.map((sc) => sc.startFrame), ...s.tracks.flatMap((tr) => tr.clips.filter((c) => c.id !== skip).flatMap((c) => [c.startFrame, c.startFrame + c.durationFrames])), ...markers.filter((_, i) => i !== skipMarker).map((m) => m.frame), ...(beatSnap ? Object.entries(beatMarks).filter(([k]) => k !== skip).flatMap(([, v]) => v) : [])]; // 끄는 음악 클립 자신의 비트는 빼고
    let best = f; let bd = 8 / fpx;
    for (const p of pts) { const d = Math.abs(p - f); if (d < bd) { bd = d; best = p; } }
    return best;
  };
  // 장면 끝은 비트에만 붙는다 (장면 경계에 붙이면 끄는 동안 제 끝에 붙어 버린다)
  const snapEndToBeat = (f: number) => {
    if (!snap || !beatSnap) return f;
    let best = f; let bd = 8 / fpx;
    for (const p of beats) { const d = Math.abs(p - f); if (d < bd) { bd = d; best = p; } }
    return best;
  };
  const frameAt = (clientX: number) => {
    const el = lanes.current!; const r = el.getBoundingClientRect();
    return Math.max(0, Math.min(total - 1, Math.round((clientX - r.left + el.scrollLeft) / fpx)));
  };

  const start = (e: RPointerEvent, d: Omit<Drag, 'x0' | 'key' | 'moved'>) => {
    if (e.button !== 0) return;
    e.stopPropagation(); (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { ...d, x0: e.clientX, key: `${d.kind}:${d.id}:${Date.now()}`, moved: false };
    if (d.kind === 'seek') seek(frameAt(e.clientX));
  };
  /** Model · Camera 줄의 편집 하나 (장면의 animationTracks · cameraTrack을 통째로) */
  const putScene = (sceneId: string, r: MotionResult<unknown>, coalesceKey?: string): boolean => {
    if (!r.ok) { report(r); return false; }
    const patch = Array.isArray(r.value) ? { animationTracks: r.value as Scene['animationTracks'] } : { cameraTrack: r.value as Scene['cameraTrack'] };
    const out = dispatch({ type: 'update-scene', sceneId, patch, ...(coalesceKey ? { coalesceKey } : {}) });
    if (!out.ok) report(out);
    return out.ok;
  };
  const move = (e: RPointerEvent) => {
    const d = drag.current; if (!d) return;
    if (d.kind === 'seek') { seek(frameAt(e.clientX)); return; }
    const df = Math.round((e.clientX - d.x0) / fpx);
    if (!d.moved && Math.abs(e.clientX - d.x0) < 4) return;
    d.moved = true;
    const k = { coalesceKey: d.key };
    if (d.kind === 'scene-end') { const at = s.scenes.find((x) => x.id === d.id)?.startFrame ?? 0; dispatch({ type: 'set-scene-duration', sceneId: d.id, durationFrames: Math.max(1, snapEndToBeat(at + d.f0 + df) - at), ...k }); }
    else if (d.kind === 'clip-move') dispatch({ type: 'move-clip', clipId: d.id, startFrame: snapTo(d.f0 + df, d.id), ...k });
    else if (d.kind === 'clip-start') dispatch({ type: 'trim-clip', clipId: d.id, edge: 'start', frame: snapTo(d.f0 + df, d.id), ...k });
    else if (d.kind === 'clip-end') dispatch({ type: 'trim-clip', clipId: d.id, edge: 'end', frame: snapTo(d.f0 + df, d.id), ...k });
    else if (d.kind === 'marker') {
      // 끄는 동안 한 되돌리기 단계. 다른 마커를 지나면 순서가 바뀌니 새 자리를 따라간다 (같은 프레임으로는 못 간다)
      const to = Math.max(0, Math.min(total - 1, snapTo(d.f0 + df, undefined, d.index)));
      const r = dispatch({ type: 'move-marker', index: d.index!, frame: to, ...k });
      if (r.ok) d.index = markersOf(r.snapshot).findIndex((m) => m.frame === to);
    }
    else if (d.from && d.sceneId) {
      const sc = d.from.scenes.find((x) => x.id === d.sceneId); if (!sc) return;
      // 붙기는 전역 프레임으로, 편집은 장면 로컬로
      const to = snapTo(sc.startFrame + d.f0 + df, d.id) - sc.startFrame;
      if (to === d.last) return;
      d.last = to;
      if (d.kind === 'anim-move') putScene(sc.id, moveAnimation(d.from, sc.id, d.id, to), d.key);
      else if (d.kind === 'anim-start') putScene(sc.id, trimAnimation(d.from, sc.id, d.id, 'start', to), d.key);
      else if (d.kind === 'anim-end') putScene(sc.id, trimAnimation(d.from, sc.id, d.id, 'end', to), d.key);
      else if (d.kind === 'cam-key') putScene(sc.id, moveCameraKeyframe(d.from, sc.id, d.index!, to, modelBounds), d.key);
    }
  };
  const end = (e: RPointerEvent) => {
    const d = drag.current; drag.current = null; if (!d) return;
    if (d.kind === 'scene-move' && d.moved) {
      // 끌어 놓은 자리: 장면 가운데들 중 손이 지난 수
      const at = frameAt(e.clientX);
      const others = scenes.filter((sc) => sc.id !== d.id);
      const to = others.filter((sc) => sc.startFrame + sc.durationFrames / 2 < at).length;
      const r = dispatch({ type: 'move-scene', sceneId: d.id, toIndex: to }); if (!r.ok) report(r);
    }
    // 마커: 누르기만 하면 그 프레임으로
    if (d.kind === 'marker' && !d.moved) seek(d.f0);
    // 키프레임: 누르기만 하면 그 프레임으로, 끌었으면 놓인 자리로 (미리보기가 그 자세를 보인다)
    if (d.kind === 'cam-key' && d.from && d.sceneId) {
      const sc = d.from.scenes.find((x) => x.id === d.sceneId)!;
      const placed = d.moved && d.last !== undefined ? moveCameraKeyframe(d.from, sc.id, d.index!, d.last, modelBounds) : null;
      seek(sc.startFrame + (placed?.ok ? placed.frame! : d.f0));
    }
  };

  const zoom = (k: number) => zoomBy(setPps, k);

  // 고른 것 옮기기 · 길이 (키보드)
  const keyOnItem = (e: KeyboardEvent, kind: 'scene' | 'clip' | 'animation' | 'camera-key' | 'marker', id: string, sc?: Scene, index?: number) => {
    if (!e.altKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    e.preventDefault();
    const dir = e.key === 'ArrowRight' ? 1 : -1; const step = s.fps;
    let r: OpOutcome | null = null;
    if (kind === 'marker' && index !== undefined) {
      // 마커는 한 프레임씩 (Shift = 1초), 재생 헤드도 따라간다
      const m = markers[index]; if (!m) return;
      const to = Math.max(0, Math.min(total - 1, m.frame + dir * (e.shiftKey ? step : 1)));
      const out = dispatch({ type: 'move-marker', index, frame: to }); if (!out.ok) report(out); else seek(to);
      return;
    }
    if (kind === 'camera-key' && sc && index !== undefined) {
      // 키프레임은 한 프레임씩 (Shift = 1초), 재생 헤드도 따라간다
      const k = editableCameraKeyframes(s, sc, modelBounds)[index]!;
      const m = moveCameraKeyframe(s, sc.id, index, k.frame + dir * (e.shiftKey ? step : 1), modelBounds);
      if (m.ok && m.frame !== k.frame && putScene(sc.id, m)) seek(sc.startFrame + m.frame!);
      return;
    }
    if (kind === 'animation' && sc) {
      const a = sc.animationTracks.find((x) => x.id === id)!;
      putScene(sc.id, e.shiftKey ? trimAnimation(s, sc.id, id, 'end', a.startFrame + a.durationFrames + dir * step) : moveAnimation(s, sc.id, id, a.startFrame + dir * step));
      return;
    }
    if (kind === 'scene') {
      const sc = s.scenes.find((x2) => x2.id === id)!;
      r = e.shiftKey ? dispatch({ type: 'set-scene-duration', sceneId: id, durationFrames: sc.durationFrames + dir * step })
        : dispatch({ type: 'move-scene', sceneId: id, toIndex: scenes.indexOf(sc) + dir });
    } else {
      const c = s.tracks.flatMap((tr) => tr.clips).find((x2) => x2.id === id)!;
      r = e.shiftKey ? dispatch({ type: 'trim-clip', clipId: id, edge: 'end', frame: c.startFrame + c.durationFrames + dir * step })
        : dispatch({ type: 'move-clip', clipId: id, startFrame: c.startFrame + dir * step });
    }
    if (r && !r.ok) report(r);
  };
  /** 메뉴 키 · Shift+F10: 고른 클립의 메뉴 */
  const menuKey = (e: KeyboardEvent) => { if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { e.preventDefault(); setMenuOpen(true); return true; } return false; };

  const ticks: number[] = []; const every = pps >= 96 ? 1 : pps >= 36 ? 2 : pps >= 18 ? 5 : 10;
  for (let sec = 0; sec * s.fps <= total; sec += every) ticks.push(sec);
  const width = x(total) + 40;
  const animations = scenes.flatMap((sc) => sc.animationTracks.map((a) => ({ a, sc })));
  const isSel = (kind: 'scene' | 'clip' | 'animation', id: string) => selection?.kind === kind && selection.id === id;
  const seconds = (f: number) => t('{n} s', { n: (f / s.fps).toFixed(1) });
  const markerName = (m: { name?: string }, i: number) => m.name ?? t('Marker {n}', { n: i + 1 });

  // ⋯ 메뉴 단추가 얹힐 자리: 고른 클립(줄 번호 = 장면 · 모델 · 카메라 줄 다음)이나 고른 장면의 오른쪽 끝
  const menuAt = selClip && selTrack
    ? { lane: 3 + s.tracks.indexOf(selTrack), from: selClip.startFrame, to: selClip.startFrame + selClip.durationFrames }
    : selScene ? { lane: 0, from: selScene.startFrame, to: selScene.startFrame + selScene.durationFrames } : null;
  // 고른 클립이 사라지면(지움 · 되돌리기) 열려 있던 메뉴도 닫는다
  const hasMenu = !!menuAt;
  useEffect(() => { if (!hasMenu) setMenuOpen(false); }, [hasMenu]);
  // 끌기가 레인 밖에서 끝나거나 끄는 요소가 사라져도 끝난다 (포인터 캡처를 잃어도 drag가 남지 않게)
  useEffect(() => {
    const stop = () => { drag.current = null; };
    addEventListener('pointerup', stop); addEventListener('pointercancel', stop);
    return () => { removeEventListener('pointerup', stop); removeEventListener('pointercancel', stop); };
  }, []);
  const clipLocked = !!selClip && (!!selTrack?.locked || selClip.locked);

  return (
    <section className="lf-mle-tl" aria-label={t('Timeline')}>
      <div className="lf-mle-tl__bar">
        <div className="lf-row" style={{ gap: 2 }}>
          <Tooltip content={t('Select')}><IconButton size="sm" variant="ghost" selected aria-label={t('Select')} icon={<MousePointer2 size={16} />} /></Tooltip>
          <Tooltip content={t('Split at playhead (S)')}><IconButton size="sm" variant="ghost" aria-label={t('Split at playhead')} aria-keyshortcuts={ariaShortcut('split', mac)} icon={<Scissors size={16} />} onClick={split} /></Tooltip>
          <Tooltip content={selClip ? t('Duplicate clip') : t('Duplicate scene')}><IconButton size="sm" variant="ghost" aria-label={selClip ? t('Duplicate clip') : t('Duplicate scene')} aria-keyshortcuts={ariaShortcut('duplicate', mac)} icon={<Copy size={16} />} onClick={duplicate} disabled={!selScene && (!selClip || clipLocked)} data-testid="tl-duplicate" /></Tooltip>
          <Tooltip content={t('Delete')}><IconButton size="sm" variant="ghost" aria-label={t('Delete selected')} aria-keyshortcuts="Delete" icon={<Trash2 size={16} />} onClick={remove} disabled={!selScene && !selClip && !selAnim} /></Tooltip>
          <Tooltip content={t('Add scene')}><IconButton size="sm" variant="ghost" aria-label={t('Add scene')} icon={<Plus size={16} />} onClick={add} /></Tooltip>
          <Tooltip content={t('Add marker at playhead (M)')}><IconButton size="sm" variant="ghost" aria-label={t('Add marker')} aria-keyshortcuts={ariaShortcut('marker', mac)} icon={<Flag size={16} />} onClick={act.addMarker} data-testid="tl-add-marker" /></Tooltip>
          <span className="lf-caption lf-mle-tl__hint">{t('Split at playhead · S')}</span>
        </div>
        <div className="lf-row" style={{ gap: 8 }}>
          <Switch checked={snap} onChange={(e) => setSnap(e.currentTarget.checked)} label={t('Snap')} aria-keyshortcuts={ariaShortcut('snap', mac)} />
          {beats.length > 0 && <Switch checked={beatSnap} disabled={!snap} onChange={(e) => setBeatSnap(e.currentTarget.checked)} label={t('Snap to beats')} data-testid="tl-beat-snap" />}
          <MarkerList snapshot={s} frame={frame} seek={seek} dispatch={dispatch} report={report} open={tl.markersOpen} onOpenChange={tl.setMarkersOpen} />
          <IconButton size="sm" variant="ghost" aria-label={t('Zoom out')} icon={<ZoomOut size={16} />} onClick={() => zoom(1 / 1.5)} disabled={pps <= EDITOR_CONFIG.zoom.min} />
          <span className="lf-caption" aria-live="polite" style={{ minWidth: 40, textAlign: 'center' }}>{Math.round((pps / EDITOR_CONFIG.zoom.initial) * 100)}%</span>
          <IconButton size="sm" variant="ghost" aria-label={t('Zoom in')} icon={<ZoomIn size={16} />} onClick={() => zoom(1.5)} disabled={pps >= EDITOR_CONFIG.zoom.max} />
          <Tooltip content={t('Keyboard shortcuts (?)')}><IconButton size="sm" variant="ghost" aria-label={t('Keyboard shortcuts')} aria-keyshortcuts="?" icon={<Keyboard size={16} />} onClick={() => tl.setHelpOpen(true)} data-testid="tl-keys" /></Tooltip>
        </div>
      </div>
      <div className="lf-mle-tl__body" style={{ gridTemplateColumns: `${EDITOR_CONFIG.timeline.headWidth}px minmax(0, 1fr)` }}>
        <div className="lf-mle-tl__heads">
          <span className="lf-mle-tl__head lf-mle-tl__head--ruler" aria-hidden>{t('Tracks')}</span>
          <span className="lf-mle-tl__head" aria-hidden>{t('Scenes')}</span>
          <span className="lf-mle-tl__head" aria-hidden>{t('Model')}</span>
          <span className="lf-mle-tl__head" aria-hidden>{t('Camera')}</span>
          {s.tracks.map((tr) => {
            const name = trackName(t, tr); const music = tr.type === 'audio';
            return (
              <div key={tr.id} className="lf-mle-tl__head lf-mle-tl__head--track" data-testid="tl-track-head" data-track={tr.id} data-type={tr.type} style={{ height: laneHeight(tr) }}>
                <span className="lf-clamp1 lf-mle-tl__headname" aria-hidden>{name}</span>
                {hasTrackFlags(tr) && <>
                  <Tooltip content={tr.locked ? t('Locked. Click to unlock the track.') : t('Lock track · stops moves and edits')}>
                    <button type="button" className="lf-mle-tl__tbtn" aria-pressed={tr.locked} aria-label={t('Lock {name}', { name })} data-testid="track-lock" data-on={tr.locked || undefined}
                      onClick={() => act.setTrack(tr.id, { locked: !tr.locked })}>{tr.locked ? <Lock size={16} aria-hidden /> : <LockOpen size={16} aria-hidden />}</button>
                  </Tooltip>
                  <Tooltip content={music ? (tr.hidden ? t('Muted. Not in the preview or the export. Click to unmute.') : t('Mute track · leaves it out of the preview and the export'))
                    : (tr.hidden ? t('Hidden. Not in the preview or the export. Click to show.') : t('Hide track · leaves it out of the preview and the export'))}>
                    <button type="button" className="lf-mle-tl__tbtn" aria-pressed={tr.hidden} aria-label={music ? t('Mute {name}', { name }) : t('Hide {name}', { name })} data-testid="track-hide" data-on={tr.hidden || undefined}
                      onClick={() => act.setTrack(tr.id, { hidden: !tr.hidden })}>
                      {music ? (tr.hidden ? <VolumeX size={16} aria-hidden /> : <Volume2 size={16} aria-hidden />) : (tr.hidden ? <EyeOff size={16} aria-hidden /> : <Eye size={16} aria-hidden />)}
                    </button>
                  </Tooltip>
                </>}
              </div>
            );
          })}
          <span className="lf-mle-tl__head" aria-hidden>{t('Effects')}</span>
        </div>
        <div className="lf-mle-tl__lanes" ref={lanes} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
          <div style={{ width, position: 'relative' }}>
            <div className="lf-mle-tl__ruler" onPointerDown={(e) => start(e, { kind: 'seek', id: '', f0: 0 })}>
              {ticks.map((sec) => <span key={sec} style={{ left: x(sec * s.fps) }}>{clock(sec * s.fps, s.fps)}</span>)}
              {markers.map((m, i) => (
                <Tooltip key={i} content={`${markerName(m, i)} · ${clockTenths(m.frame, s.fps)}`}>
                  <button type="button" className="lf-ftl-flag" data-testid="tl-marker" data-frame={m.frame} style={{ left: x(m.frame) }} aria-current={m.frame === frame ? 'true' : undefined}
                    aria-label={t('Marker {name}, {time}', { name: markerName(m, i), time: clockTenths(m.frame, s.fps) })} aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight Delete"
                    onPointerDown={(e) => start(e, { kind: 'marker', id: `marker-${m.frame}`, f0: m.frame, index: i })}
                    onKeyDown={(e) => {
                      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); e.stopPropagation(); dispatch({ type: 'remove-marker', index: i }); return; }
                      keyOnItem(e, 'marker', `marker-${m.frame}`, undefined, i);
                    }}><Flag size={12} aria-hidden /></button>
                </Tooltip>
              ))}
            </div>
            <div className="lf-mle-tl__lane" role="listbox" aria-label={t('Scenes')} aria-orientation="horizontal">
              {scenes.map((sc, i) => (
                <div key={sc.id} role="option" aria-selected={isSel('scene', sc.id)} tabIndex={isSel('scene', sc.id) || (!selScene && i === 0) ? 0 : -1}
                  aria-label={t('Scene {n}: {name}, {len}', { n: i + 1, name: sceneName(t, sc), len: seconds(sc.durationFrames) })} aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight Alt+Shift+ArrowLeft Alt+Shift+ArrowRight"
                  className="lf-mle-tl__clip lf-mle-tl__clip--scene" data-testid="tl-scene" data-scene={sc.id} style={{ left: x(sc.startFrame), width: x(sc.durationFrames) }}
                  onPointerDown={(e) => { select({ kind: 'scene', id: sc.id }); start(e, { kind: 'scene-move', id: sc.id, f0: sc.startFrame }); }}
                  onContextMenu={(e) => { e.preventDefault(); select({ kind: 'scene', id: sc.id }); setMenuOpen(true); }}
                  onKeyDown={(e) => { if (menuKey(e)) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select({ kind: 'scene', id: sc.id }); } else keyOnItem(e, 'scene', sc.id); }}
                  onFocus={() => select({ kind: 'scene', id: sc.id })}>
                  <span className="lf-clamp1">{sceneName(t, sc)}</span>
                  <span className="lf-mle-tl__grip lf-mle-tl__grip--end" aria-hidden onPointerDown={(e) => { select({ kind: 'scene', id: sc.id }); start(e, { kind: 'scene-end', id: sc.id, f0: sc.durationFrames }); }} />
                </div>
              ))}
            </div>
            <div className="lf-mle-tl__lane" data-testid="tl-model" {...(animations.length ? { role: 'listbox', 'aria-label': t('Model animation'), 'aria-orientation': 'horizontal' as const } : {})}>
              {animations.map(({ a, sc }, j) => {
                const pick = () => select({ kind: 'animation', id: a.id, sceneId: sc.id });
                const grab = (e: RPointerEvent, kind: Drag['kind'], f0: number) => { pick(); if (!a.locked) start(e, { kind, id: a.id, f0, sceneId: sc.id, from: s }); };
                return (
                  <div key={a.id} role="option" aria-selected={isSel('animation', a.id)} tabIndex={isSel('animation', a.id) || (j === 0 && !animations.some((o) => isSel('animation', o.a.id))) ? 0 : -1}
                    aria-label={t('{name}, {from} to {to}', { name: t(a.name), from: clockTenths(sc.startFrame + a.startFrame, s.fps), to: clockTenths(sc.startFrame + a.startFrame + a.durationFrames, s.fps) })}
                    aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight Alt+Shift+ArrowLeft Alt+Shift+ArrowRight" data-testid="tl-animation"
                    className="lf-mle-tl__clip lf-mle-tl__clip--anim lf-mle-cam-anim" style={{ left: x(sc.startFrame + a.startFrame), width: x(a.durationFrames), overflow: 'visible' }}
                    onPointerDown={(e) => grab(e, 'anim-move', a.startFrame)} onFocus={pick}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } else keyOnItem(e, 'animation', a.id, sc); }}>
                    <span className="lf-clamp1">{t(a.name)}</span>
                    {!a.locked && <>
                      <span className="lf-mle-cam-key" aria-hidden style={{ left: 0 }} onPointerDown={(e) => grab(e, 'anim-start', a.startFrame)} />
                      <span className="lf-mle-cam-key" aria-hidden style={{ left: '100%' }} onPointerDown={(e) => grab(e, 'anim-end', a.startFrame + a.durationFrames)} />
                    </>}
                  </div>
                );
              })}
            </div>
            <div className="lf-mle-tl__lane" data-testid="tl-camera">
              {scenes.filter((sc) => sc.kind === 'model').map((sc) => {
                const keys = editableCameraKeyframes(s, sc, modelBounds);
                const label = cameraLabel(t, sc.cameraTrack);
                return (
                  <div key={sc.id} className="lf-mle-cam-bar" role="group" aria-label={t('Camera for scene {n}: {name}', { n: scenes.indexOf(sc) + 1, name: label })}
                    style={{ left: x(sc.startFrame), width: x(sc.durationFrames) }} onPointerDown={(e) => { if (e.button === 0) select({ kind: 'scene', id: sc.id }); }}>
                    <span className="lf-clamp1" style={{ paddingLeft: 6 }}>{label}</span>
                    {keys.map((k, i) => {
                      const time = clockTenths(sc.startFrame + k.frame, s.fps);
                      return (
                        <button key={i} type="button" className="lf-mle-cam-key" data-testid="tl-camera-key" style={{ left: x(k.frame) }} aria-current={sc.startFrame + k.frame === frame ? 'true' : undefined}
                          aria-label={t('Camera keyframe {i} of {count}, {time}', { i: i + 1, count: keys.length, time })} aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight Delete"
                          onPointerDown={(e) => { select({ kind: 'scene', id: sc.id }); start(e, { kind: 'cam-key', id: `${sc.id}:camera`, f0: k.frame, sceneId: sc.id, index: i, from: s }); }}
                          onClick={(e) => { if (e.detail === 0) { select({ kind: 'scene', id: sc.id }); seek(sc.startFrame + k.frame); } }}
                          onKeyDown={(e) => {
                            // Delete는 이 키프레임만 (편집기 전체의 "고른 장면 지우기"로 가지 않게)
                            if (e.key === 'Delete' || e.key === 'Backspace') {
                              e.preventDefault(); e.stopPropagation();
                              if (keys.length > 1) { const r = removeCameraKeyframe(s, sc.id, i, modelBounds); putScene(sc.id, r); }
                              return;
                            }
                            keyOnItem(e, 'camera-key', sc.id, sc, i);
                          }} />
                      );
                    })}
                  </div>
                );
              })}
            </div>
            {s.tracks.map((tr) => {
              const clips = (
                <>{tr.clips.map((c, j) => {
                  // 얹은 것(overlay)은 그 종류로 — 그림 · 동그라미 · 네모 (ML-020)
                  const name = c.text ? (c.text.binding === 'custom' ? c.text.content || t('Text') : t(c.text.binding === 'title' ? 'Title' : c.text.binding === 'creator' ? 'Creator' : c.text.binding === 'part-count' ? 'Part count' : c.text.binding === 'dimensions' ? 'Size' : c.text.binding === 'work-link' ? 'Work page' : 'Build progress'))
                    : tr.type === 'overlay' ? (c.assetId ? t(tr.name || 'Image') : c.shape === 'ellipse' ? t('Circle') : t('Rectangle')) : t(TRACK_LABEL[tr.type]);
                  const locked = tr.locked || c.locked;
                  const lane = 3 + s.tracks.indexOf(tr);
                  const states = [locked ? t('locked') : '', tr.hidden ? (tr.type === 'audio' ? t('muted') : t('hidden')) : ''].filter(Boolean);
                  return (
                    <div key={c.id} role="option" aria-selected={isSel('clip', c.id)} tabIndex={isSel('clip', c.id) || (j === 0 && !tr.clips.some((x2) => isSel('clip', x2.id))) ? 0 : -1}
                      aria-label={`${name}, ${clock(c.startFrame, s.fps)}, ${seconds(c.durationFrames)}${states.length ? `, ${states.join(', ')}` : ''}`}
                      aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight Alt+Shift+ArrowLeft Alt+Shift+ArrowRight"
                      className="lf-mle-tl__clip" data-type={tr.type} data-clip={c.id} data-locked={locked || undefined} data-testid={tr.type === 'overlay' ? 'tl-element' : 'tl-clip'} style={{ left: x(c.startFrame), width: x(c.durationFrames) }}
                      onPointerDown={(e) => {
                        select({ kind: 'clip', id: c.id, trackId: tr.id });
                        if (!locked) start(e, { kind: 'clip-move', id: c.id, f0: c.startFrame });
                        else if (e.button === 0) setLockHint({ id: c.id, lane, left: x(c.startFrame), text: tr.locked ? t('Locked. Unlock the track to move or trim it.') : t('Locked. Unlock the clip to move or trim it.') });
                      }}
                      onContextMenu={(e) => { e.preventDefault(); select({ kind: 'clip', id: c.id, trackId: tr.id }); setMenuOpen(true); }}
                      onKeyDown={(e) => { if (!menuKey(e)) keyOnItem(e, 'clip', c.id); }} onFocus={() => select({ kind: 'clip', id: c.id, trackId: tr.id })}>
                      {!locked && <span className="lf-mle-tl__grip lf-mle-tl__grip--start" aria-hidden onPointerDown={(e) => { select({ kind: 'clip', id: c.id, trackId: tr.id }); start(e, { kind: 'clip-start', id: c.id, f0: c.startFrame }); }} />}
                      {locked && <Lock size={12} aria-hidden className="lf-mle-tl__lockicon" />}
                      <span className="lf-clamp1">{name}</span>
                      {beatMarks[c.id]?.map((f) => <span key={f} className="lf-mw3e-beat" aria-hidden style={{ left: x(f - c.startFrame) }} data-testid="tl-beat" />)}
                      {!locked && <span className="lf-mle-tl__grip lf-mle-tl__grip--end" aria-hidden onPointerDown={(e) => { select({ kind: 'clip', id: c.id, trackId: tr.id }); start(e, { kind: 'clip-end', id: c.id, f0: c.startFrame + c.durationFrames }); }} />}
                    </div>
                  );
                })}</>
              );
              const lane = { className: 'lf-mle-tl__lane', 'data-type': tr.type, 'data-locked': tr.locked || undefined, 'data-hidden': tr.hidden || undefined, 'data-testid': 'tl-lane', 'data-track': tr.id, style: { height: laneHeight(tr) } };
              if (tr.type !== 'audio') return (
                <div key={tr.id} {...lane} {...(tr.clips.length ? { role: 'listbox', 'aria-label': trackName(t, tr), 'aria-orientation': 'horizontal' as const } : {})}>{clips}</div>
              );
              // 음악 줄: 파형은 클립 뒤, 상태 줄(단추)은 클립 위 — 둘 다 옵션이 아니라서 목록(listbox) 밖에 둔다
              const wave = (c: (typeof tr.clips)[number]) => {
                const a = assets.find((x) => x.id === c.assetId);
                return { url: a?.url ?? null, left: x(c.startFrame), width: x(c.durationFrames), clip: { inS: c.inFrame / s.fps, durS: c.durationFrames / s.fps, loop: c.loop !== false } };
              };
              return (
                <div key={tr.id} {...lane}>
                  {tr.clips.map((c) => <MusicWave key={c.id} {...wave(c)} />)}
                  {tr.clips.length > 0 && <div className="lf-ftw-list" role="listbox" aria-label={trackName(t, tr)} aria-orientation="horizontal">{clips}</div>}
                  {tr.clips.map((c) => <MusicShape key={c.id} s={s} track={tr} clip={c} fpx={fpx} snapBeat={snapEndToBeat} dispatch={dispatch} select={select} report={report} />)}
                  {tr.clips.map((c) => <MusicStatus key={c.id} url={wave(c).url} left={x(c.startFrame)} width={x(c.durationFrames)} name={assets.find((a) => a.id === c.assetId)?.name || t('Music')} />)}
                </div>
              );
            })}
            <div className="lf-mle-tl__lane" data-testid="tl-effects">
              <TransitionLane snapshot={s} selection={selection} select={select} dispatch={dispatch} report={report} seek={seek} undo={undo} fpx={fpx} snapEnd={snapEndToBeat} />
            </div>
            {markers.map((m) => <span key={m.frame} className="lf-ftl-mline" aria-hidden style={{ left: x(m.frame) }} />)}
            <div className="lf-mle-tl__playhead" style={{ left: x(frame) }} aria-hidden />
            {lockHint && <div className="lf-ftl-lockhint" aria-hidden data-testid="tl-lock-hint" style={{ left: lockHint.left, top: laneBox(lockHint.lane).top + laneBox(lockHint.lane).h - 2 }}>{lockHint.text}</div>}
            {menuAt && (
              <div className="lf-ftl-more" style={{ left: Math.max(x(menuAt.from), x(menuAt.to) - 30), top: laneBox(menuAt.lane).top + 5 }}>
                <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen} aria-label={t('Clip actions')} width={270}
                  trigger={<button type="button" className="lf-ftl-more__btn" aria-label={selClip ? t('Clip actions') : t('Scene actions')} aria-haspopup="menu" data-testid="clip-menu"><Ellipsis size={14} aria-hidden /></button>}>
                  {selClip && selTrack ? <>
                    <MenuItem icon={<Copy size={16} />} hint={<span className="lf-ftl-hint">{shortcutHint('copy', mac)}</span>} onClick={() => act.copy()} data-testid="menu-copy">{t('Copy')}</MenuItem>
                    <MenuItem icon={<ClipboardPaste size={16} />} hint={<span className="lf-ftl-hint">{shortcutHint('paste', mac)}</span>} disabled={!tl.copied} onClick={() => act.paste()} data-testid="menu-paste">{t('Paste at playhead')}</MenuItem>
                    <MenuItem icon={<Copy size={16} />} hint={<span className="lf-ftl-hint">{shortcutHint('duplicate', mac)}</span>} disabled={clipLocked} onClick={duplicate} data-testid="menu-duplicate">{t('Duplicate clip')}</MenuItem>
                    <MenuSeparator />
                    <MenuItem icon={<Scissors size={16} />} hint={<span className="lf-ftl-hint">{shortcutHint('split', mac)}</span>} disabled={clipLocked} onClick={split} data-testid="menu-split">{t('Split at playhead')}</MenuItem>
                    <MenuItem icon={<ArrowLeftToLine size={16} />} hint={<span className="lf-ftl-hint">{shortcutHint('cut-before', mac)}</span>} disabled={clipLocked} onClick={() => act.cut('before')} data-testid="menu-cut-before">{t('Cut before playhead')}</MenuItem>
                    <MenuItem icon={<ArrowRightToLine size={16} />} hint={<span className="lf-ftl-hint">{shortcutHint('cut-after', mac)}</span>} disabled={clipLocked} onClick={() => act.cut('after')} data-testid="menu-cut-after">{t('Cut after playhead')}</MenuItem>
                    <MenuSeparator />
                    {selTrack.locked
                      ? <MenuItem icon={<LockOpen size={16} />} onClick={() => act.setTrack(selTrack.id, { locked: false })} data-testid="menu-unlock-track">{t('Unlock track')}</MenuItem>
                      : <MenuItem icon={selClip.locked ? <LockOpen size={16} /> : <Lock size={16} />} onClick={act.toggleClipLock} data-testid="menu-lock">{selClip.locked ? t('Unlock clip') : t('Lock clip')}</MenuItem>}
                    <MenuItem icon={<Trash2 size={16} />} hint={<span className="lf-ftl-hint">{`${mac ? '⇧' : 'Shift+'}${shortcutHint('delete', mac)}`}</span>} disabled={clipLocked} onClick={act.ripple} data-testid="menu-ripple">{t('Ripple delete')}</MenuItem>
                    <MenuItem icon={<Trash2 size={16} />} hint={<span className="lf-ftl-hint">{shortcutHint('delete', mac)}</span>} danger disabled={clipLocked} onClick={remove} data-testid="menu-delete">{t('Delete')}</MenuItem>
                  </> : <>
                    <MenuItem icon={<Scissors size={16} />} hint={<span className="lf-ftl-hint">{shortcutHint('split', mac)}</span>} onClick={split}>{t('Split at playhead')}</MenuItem>
                    <MenuItem icon={<Copy size={16} />} hint={<span className="lf-ftl-hint">{shortcutHint('duplicate', mac)}</span>} onClick={duplicate}>{t('Duplicate scene')}</MenuItem>
                    <MenuSeparator />
                    <MenuItem icon={<Trash2 size={16} />} hint={<span className="lf-ftl-hint">{shortcutHint('delete', mac)}</span>} danger onClick={remove}>{t('Delete')}</MenuItem>
                  </>}
                </DropdownMenu>
              </div>
            )}
          </div>
        </div>
      </div>
      <span className="lf-visually-hidden" role="status" aria-live="polite">{lockHint?.text ?? ''}</span>
      <ShortcutSheet open={tl.helpOpen} onClose={() => tl.setHelpOpen(false)} />
    </section>
  );
}
