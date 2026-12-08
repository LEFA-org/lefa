// Media Lab v2 편집기 타임라인 (MLE01 아래): 눈금 · 재생 헤드 · 줄(Scenes · Model · 글자 · 음원 트랙 · Effects).
// 장면: 고르기 · 끌어서 순서 바꾸기 · 오른쪽 끝을 끌어 길이 바꾸기 · 재생 헤드에서 나누기 · 복제 · 지우기 · 더하기. 저장된 트랙의 클립: 고르기 · 옮기기 · 앞뒤 자르기 · 나누기 · 지우기.
// 모든 변경은 dispatch(op) — 끄는 동안은 같은 coalesceKey로 되돌리기 한 단계. 키보드: 재생 헤드는 슬라이더, 고른 것은 Alt+←/→(옮기기) · Alt+Shift+←/→(길이)
// Model 줄(MLE03): 애니메이션 막대 옮기기 · 앞뒤 다이아몬드로 시작 · 끝. Camera 줄(MLE02): 3D 장면마다 카메라 막대 + 키프레임 다이아몬드(끌어 옮기기 · 누르면 그 프레임으로)
import { Copy, MousePointer2, Plus, Scissors, Trash2, ZoomIn, ZoomOut } from 'lucide-react';
import { useRef, useState, type Dispatch, type KeyboardEvent, type PointerEvent as RPointerEvent, type SetStateAction } from 'react';
import { IconButton, Switch, Tooltip } from 'ultima-ds';
import { EDITOR_CONFIG } from '@api/lib/media-editor-config';
import {
  duplicateScene, editableCameraKeyframes, minSceneFrames, moveAnimation, moveCameraKeyframe, removeAnimation, removeCameraKeyframe, setSceneDuration, sortedScenes, trimAnimation, updateScene,
  type Bounds, type MotionResult, type ProjectSnapshot, type Scene, type Track,
} from '@api/lib/media-scene';
import { beatSnapFrames } from '@api/lib/media-scene/beats';
import { useT } from '@/lib/i18n';
import { cameraLabel, clockTenths } from './motion-ui';
import type { EditorOp, EditorSelection, OpOutcome } from './panels';
import { clock } from './time';
import '@/styles/media-editor-camera.css';
import '@/styles/media-w3e.css';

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
  /** 확대 (픽셀 / 초)를 편집기 껍데기가 가질 때 — 없으면 타임라인이 가진다 */
  zoomState?: { pps: number; setPps: Dispatch<SetStateAction<number>> };
};

const TRACK_LABEL: Record<Track['type'], string> = { text: 'Text', overlay: 'Elements', audio: 'Audio', scene: 'Scenes', camera: 'Camera', 'model-animation': 'Model' };
const TRANSITION_LABEL: Record<string, string> = { fade: 'Fade', 'cross-dissolve': 'Dissolve', slide: 'Slide', zoom: 'Zoom' };

/** 재생 헤드에서 장면 나누기: 복제 → 두 길이로 (되돌리기 한 단계) */
export function splitSceneAt(s: ProjectSnapshot, sceneId: string, frame: number): OpOutcome {
  const sc = s.scenes.find((x) => x.id === sceneId); if (!sc) return { ok: false, reason: 'not-found' };
  const left = frame - sc.startFrame; const right = sc.durationFrames - left; const min = minSceneFrames(s.fps);
  if (left < min || right < min) return { ok: false, reason: 'too-short' };
  const d = duplicateScene(s, sceneId); if (!d.ok || !d.sceneId) return d;
  const a = setSceneDuration(d.snapshot, sceneId, left); if (!a.ok) return a;
  const b = setSceneDuration(a.snapshot, d.sceneId, right); if (!b.ok) return b;
  const c = updateScene(b.snapshot, d.sceneId, { name: sc.name }); if (!c.ok) return c;
  return { ok: true, snapshot: c.snapshot, created: d.sceneId };
}

/** 고른 것에 대한 동작 — 툴바 · 키보드(S · Delete · ⌘D)가 같이 쓴다 */
export function selectionActions(o: Pick<Props, 'snapshot' | 'frame' | 'selection' | 'select' | 'dispatch' | 'report'>) {
  const { snapshot: s, frame, selection, select, dispatch, report } = o;
  const selScene = selection?.kind === 'scene' ? s.scenes.find((sc) => sc.id === selection.id) ?? null : null;
  const selClip = selection?.kind === 'clip' ? s.tracks.find((tr) => tr.id === selection.trackId)?.clips.find((c) => c.id === selection.id) ?? null : null;
  const selAnim = selection?.kind === 'animation' ? s.scenes.find((sc) => sc.id === selection.sceneId)?.animationTracks.find((a) => a.id === selection.id) ?? null : null;
  const run = (op: EditorOp) => { const r = dispatch(op); if (!r.ok) report(r); return r; };
  return {
    selScene, selClip, selAnim,
    split: () => {
      if (selClip) { run({ type: 'split-clip', clipId: selClip.id, frame }); return; }
      const sc = sortedScenes(s.scenes).find((x) => frame >= x.startFrame && frame < x.startFrame + x.durationFrames);
      if (!sc) return;
      const r = splitSceneAt(s, sc.id, frame);
      if (r.ok) { dispatch({ type: 'replace', snapshot: r.snapshot }); if (r.created) select({ kind: 'scene', id: r.created }); } else report(r);
    },
    duplicate: () => { if (selScene) run({ type: 'duplicate-scene', sceneId: selScene.id }); },
    remove: () => {
      if (selClip) run({ type: 'remove-clip', clipId: selClip.id });
      else if (selScene) run({ type: 'remove-scene', sceneId: selScene.id });
      else if (selAnim && selection?.kind === 'animation') {
        const r = removeAnimation(s, selection.sceneId, selAnim.id);
        if (!r.ok) report(r);
        else if (run({ type: 'update-scene', sceneId: selection.sceneId, patch: { animationTracks: r.value } }).ok) select({ kind: 'scene', id: selection.sceneId });
      }
    },
    add: () => { run({ type: 'add-scene', ...(selScene ? { after: selScene.id } : {}) }); },
  };
}

type Drag = {
  kind: 'scene-move' | 'scene-end' | 'clip-move' | 'clip-start' | 'clip-end' | 'seek' | 'anim-move' | 'anim-start' | 'anim-end' | 'cam-key';
  id: string; x0: number; f0: number; key: string; moved: boolean;
  /** Model · Camera 줄: 그 장면 · 키프레임 순번 · 끌기 시작 때의 스냅샷 (새 값은 늘 여기서 계산 — 끄는 동안 쌓이지 않는다) · 마지막으로 놓은 장면 로컬 프레임 */
  sceneId?: string; index?: number; from?: ProjectSnapshot; last?: number;
};

export function Timeline({ snapshot: s, frame, seek, selection, select, dispatch, report, modelBounds = null, beatMarks = {}, zoomState }: Props) {
  const t = useT();
  const [ownPps, setOwnPps] = useState<number>(EDITOR_CONFIG.zoom.initial); // 픽셀 / 초
  // 편집기 껍데기가 확대를 가지면 그것으로 (모드를 바꿔도 남는다)
  const pps = zoomState?.pps ?? ownPps; const setPps = zoomState?.setPps ?? setOwnPps;
  const [snap, setSnap] = useState(true);
  const [beatSnap, setBeatSnap] = useState(true);
  const beats = beatSnapFrames(beatMarks);
  const lanes = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const fpx = pps / s.fps; // 픽셀 / 프레임
  const scenes = sortedScenes(s.scenes);
  const total = s.durationFrames;
  const x = (f: number) => f * fpx;
  const { selScene, selClip, selAnim } = selectionActions({ snapshot: s, selection, frame, dispatch, select, report });

  // 붙기: 장면 경계 · 재생 헤드 · 클립 끝 (8px 안)
  const snapTo = (f: number, skip?: string) => {
    if (!snap) return f;
    const pts = [0, total, frame, ...scenes.map((sc) => sc.startFrame), ...s.tracks.flatMap((tr) => tr.clips.filter((c) => c.id !== skip).flatMap((c) => [c.startFrame, c.startFrame + c.durationFrames])), ...(beatSnap ? Object.entries(beatMarks).filter(([k]) => k !== skip).flatMap(([, v]) => v) : [])]; // 끄는 음악 클립 자신의 비트는 빼고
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
    // 키프레임: 누르기만 하면 그 프레임으로, 끌었으면 놓인 자리로 (미리보기가 그 자세를 보인다)
    if (d.kind === 'cam-key' && d.from && d.sceneId) {
      const sc = d.from.scenes.find((x) => x.id === d.sceneId)!;
      const placed = d.moved && d.last !== undefined ? moveCameraKeyframe(d.from, sc.id, d.index!, d.last, modelBounds) : null;
      seek(sc.startFrame + (placed?.ok ? placed.frame! : d.f0));
    }
  };

  // 툴바 동작 (키보드 단축키와 같은 것)
  const act = selectionActions({ snapshot: s, selection, frame, dispatch, select, report });
  const { split, duplicate, remove, add } = act;
  const zoom = (k: number) => setPps((p) => Math.max(EDITOR_CONFIG.zoom.min, Math.min(EDITOR_CONFIG.zoom.max, Math.round(p * k))));

  // 고른 것 옮기기 · 길이 (키보드)
  const keyOnItem = (e: KeyboardEvent, kind: 'scene' | 'clip' | 'animation' | 'camera-key', id: string, sc?: Scene, index?: number) => {
    if (!e.altKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    e.preventDefault();
    const dir = e.key === 'ArrowRight' ? 1 : -1; const step = s.fps;
    let r: OpOutcome | null = null;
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

  const ticks: number[] = []; const every = pps >= 96 ? 1 : pps >= 36 ? 2 : pps >= 18 ? 5 : 10;
  for (let sec = 0; sec * s.fps <= total; sec += every) ticks.push(sec);
  const width = x(total) + 40;
  const animations = scenes.flatMap((sc) => sc.animationTracks.map((a) => ({ a, sc })));
  const transitions = scenes.filter((sc) => sc.transition.type !== 'cut' && sc.transition.durationFrames > 0);
  const isSel = (kind: 'scene' | 'clip' | 'animation', id: string) => selection?.kind === kind && selection.id === id;
  const seconds = (f: number) => t('{n} s', { n: (f / s.fps).toFixed(1) });

  return (
    <section className="lf-mle-tl" aria-label={t('Timeline')}>
      <div className="lf-mle-tl__bar">
        <div className="lf-row" style={{ gap: 2 }}>
          <Tooltip content={t('Select')}><IconButton size="sm" variant="ghost" selected aria-label={t('Select')} icon={<MousePointer2 size={16} />} /></Tooltip>
          <Tooltip content={t('Split at playhead (S)')}><IconButton size="sm" variant="ghost" aria-label={t('Split at playhead')} aria-keyshortcuts="S" icon={<Scissors size={16} />} onClick={split} /></Tooltip>
          <Tooltip content={t('Duplicate scene')}><IconButton size="sm" variant="ghost" aria-label={t('Duplicate scene')} icon={<Copy size={16} />} onClick={duplicate} disabled={!selScene} /></Tooltip>
          <Tooltip content={t('Delete')}><IconButton size="sm" variant="ghost" aria-label={t('Delete selected')} aria-keyshortcuts="Delete" icon={<Trash2 size={16} />} onClick={remove} disabled={!selScene && !selClip && !selAnim} /></Tooltip>
          <Tooltip content={t('Add scene')}><IconButton size="sm" variant="ghost" aria-label={t('Add scene')} icon={<Plus size={16} />} onClick={add} /></Tooltip>
          <span className="lf-caption lf-mle-tl__hint">{t('Split at playhead · S')}</span>
        </div>
        <div className="lf-row" style={{ gap: 8 }}>
          <Switch checked={snap} onChange={(e) => setSnap(e.currentTarget.checked)} label={t('Snap')} />
          {beats.length > 0 && <Switch checked={beatSnap} disabled={!snap} onChange={(e) => setBeatSnap(e.currentTarget.checked)} label={t('Snap to beats')} data-testid="tl-beat-snap" />}
          <IconButton size="sm" variant="ghost" aria-label={t('Zoom out')} icon={<ZoomOut size={16} />} onClick={() => zoom(1 / 1.5)} disabled={pps <= EDITOR_CONFIG.zoom.min} />
          <span className="lf-caption" aria-live="polite" style={{ minWidth: 40, textAlign: 'center' }}>{Math.round((pps / EDITOR_CONFIG.zoom.initial) * 100)}%</span>
          <IconButton size="sm" variant="ghost" aria-label={t('Zoom in')} icon={<ZoomIn size={16} />} onClick={() => zoom(1.5)} disabled={pps >= EDITOR_CONFIG.zoom.max} />
        </div>
      </div>
      <div className="lf-mle-tl__body">
        <div className="lf-mle-tl__heads" aria-hidden>
          <span className="lf-mle-tl__head lf-mle-tl__head--ruler">{t('Tracks')}</span>
          <span className="lf-mle-tl__head">{t('Scenes')}</span>
          <span className="lf-mle-tl__head">{t('Model')}</span>
          <span className="lf-mle-tl__head">{t('Camera')}</span>
          {s.tracks.map((tr) => <span key={tr.id} className="lf-mle-tl__head">{t(tr.name || TRACK_LABEL[tr.type])}</span>)}
          <span className="lf-mle-tl__head">{t('Effects')}</span>
        </div>
        <div className="lf-mle-tl__lanes" ref={lanes} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
          <div style={{ width, position: 'relative' }}>
            <div className="lf-mle-tl__ruler" onPointerDown={(e) => start(e, { kind: 'seek', id: '', f0: 0 })}>
              {ticks.map((sec) => <span key={sec} style={{ left: x(sec * s.fps) }}>{clock(sec * s.fps, s.fps)}</span>)}
            </div>
            <div className="lf-mle-tl__lane" role="listbox" aria-label={t('Scenes')} aria-orientation="horizontal">
              {scenes.map((sc, i) => (
                <div key={sc.id} role="option" aria-selected={isSel('scene', sc.id)} tabIndex={isSel('scene', sc.id) || (!selScene && i === 0) ? 0 : -1}
                  aria-label={t('Scene {n}: {name}, {len}', { n: i + 1, name: t(sc.name), len: seconds(sc.durationFrames) })} aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight Alt+Shift+ArrowLeft Alt+Shift+ArrowRight"
                  className="lf-mle-tl__clip lf-mle-tl__clip--scene" data-testid="tl-scene" style={{ left: x(sc.startFrame), width: x(sc.durationFrames) }}
                  onPointerDown={(e) => { select({ kind: 'scene', id: sc.id }); start(e, { kind: 'scene-move', id: sc.id, f0: sc.startFrame }); }}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select({ kind: 'scene', id: sc.id }); } else keyOnItem(e, 'scene', sc.id); }}
                  onFocus={() => select({ kind: 'scene', id: sc.id })}>
                  <span className="lf-clamp1">{t(sc.name)}</span>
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
            {s.tracks.map((tr) => (
              <div key={tr.id} className="lf-mle-tl__lane" data-type={tr.type} {...(tr.clips.length ? { role: 'listbox', 'aria-label': t(tr.name || TRACK_LABEL[tr.type]), 'aria-orientation': 'horizontal' as const } : {})}>
                {tr.clips.map((c, j) => {
                  // 얹은 것(overlay)은 그 종류로 — 그림 · 동그라미 · 네모 (ML-020)
                  const name = c.text ? (c.text.binding === 'custom' ? c.text.content || t('Text') : t(c.text.binding === 'title' ? 'Title' : c.text.binding === 'creator' ? 'Creator' : c.text.binding === 'part-count' ? 'Part count' : c.text.binding === 'dimensions' ? 'Size' : c.text.binding === 'work-link' ? 'Work page' : 'Build progress'))
                    : tr.type === 'overlay' ? (c.assetId ? t(tr.name || 'Image') : c.shape === 'ellipse' ? t('Circle') : t('Rectangle')) : t(TRACK_LABEL[tr.type]);
                  const locked = tr.locked || c.locked;
                  return (
                    <div key={c.id} role="option" aria-selected={isSel('clip', c.id)} tabIndex={isSel('clip', c.id) || (j === 0 && !tr.clips.some((x2) => isSel('clip', x2.id))) ? 0 : -1} aria-label={`${name}, ${clock(c.startFrame, s.fps)}, ${seconds(c.durationFrames)}`}
                      className="lf-mle-tl__clip" data-type={tr.type} data-testid={tr.type === 'overlay' ? 'tl-element' : undefined} style={{ left: x(c.startFrame), width: x(c.durationFrames) }}
                      onPointerDown={(e) => { select({ kind: 'clip', id: c.id, trackId: tr.id }); if (!locked) start(e, { kind: 'clip-move', id: c.id, f0: c.startFrame }); }}
                      onKeyDown={(e) => keyOnItem(e, 'clip', c.id)} onFocus={() => select({ kind: 'clip', id: c.id, trackId: tr.id })}>
                      {!locked && <span className="lf-mle-tl__grip lf-mle-tl__grip--start" aria-hidden onPointerDown={(e) => { select({ kind: 'clip', id: c.id, trackId: tr.id }); start(e, { kind: 'clip-start', id: c.id, f0: c.startFrame }); }} />}
                      <span className="lf-clamp1">{name}</span>
                      {beatMarks[c.id]?.map((f) => <span key={f} className="lf-mw3e-beat" aria-hidden style={{ left: x(f - c.startFrame) }} data-testid="tl-beat" />)}
                      {!locked && <span className="lf-mle-tl__grip lf-mle-tl__grip--end" aria-hidden onPointerDown={(e) => { select({ kind: 'clip', id: c.id, trackId: tr.id }); start(e, { kind: 'clip-end', id: c.id, f0: c.startFrame + c.durationFrames }); }} />}
                    </div>
                  );
                })}
              </div>
            ))}
            <div className="lf-mle-tl__lane">
              {transitions.map((sc) => (
                <span key={sc.id} className="lf-mle-tl__fx" style={{ left: x(sc.startFrame) }}>{t(TRANSITION_LABEL[sc.transition.type] ?? sc.transition.type)}</span>
              ))}
            </div>
            <div className="lf-mle-tl__playhead" style={{ left: x(frame) }} aria-hidden />
          </div>
        </div>
      </div>
    </section>
  );
}
