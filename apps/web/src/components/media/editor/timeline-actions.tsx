// 타임라인 동작 (슬라이스 A): 고른 것에 대한 일 — 툴바 · 클립 메뉴 · 키보드(EditorShell)가 같은 함수를 부른다.
// selectionActions = 순수한 몫(나누기 · 지우기 · 장면 더하기), useTimelineActions = 알림이 붙는 몫(복사 · 붙여넣기 · 자르기 · 리플 · 잠금 · 마커), useTimelineUi = 타임라인이 가진 보기 설정 · 복사해 둔 클립
import { useCallback, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { useToast } from 'ultima-ds';
import { EDITOR_CONFIG } from '@api/lib/media-editor-config';
import { duplicateScene, editMinSceneFrames, removeAnimation, setSceneDuration, sortedScenes, updateScene, type Clip, type ProjectSnapshot, type Track } from '@api/lib/media-scene';
import { markManual } from '@api/lib/media-scene/length-mode';
import { useT, type T } from '@/lib/i18n';
import type { EditorOp, EditorSelection, OpOutcome } from './panels';
import { clockTenths } from './motion-ui';
import { modName, useMac } from './shortcuts';

export const TRACK_LABEL: Record<Track['type'], string> = { text: 'Text', overlay: 'Elements', audio: 'Audio', scene: 'Scenes', camera: 'Camera', 'model-animation': 'Model' };
/** 줄 이름 (직접 붙인 이름이 있으면 그것, 없으면 종류) */
export const trackName = (t: T, tr: Track) => t(tr.name || TRACK_LABEL[tr.type]);
/** 잠금 · 숨김 단추가 있는 줄 (저장된 줄 — 글자 · 얹은 것 · 음원). 장면 · 카메라 · 모델 줄은 장면에서 만들어 보여 줘서 없다 */
export const hasTrackFlags = (tr: Track) => tr.type === 'text' || tr.type === 'overlay' || tr.type === 'audio';

/** 재생 헤드에서 장면 나누기: 복제 → 두 길이로 (되돌리기 한 단계) */
export function splitSceneAt(s: ProjectSnapshot, sceneId: string, frame: number): OpOutcome {
  const sc = s.scenes.find((x) => x.id === sceneId); if (!sc) return { ok: false, reason: 'not-found' };
  const left = frame - sc.startFrame; const right = sc.durationFrames - left; const min = editMinSceneFrames(s.fps);
  if (left < min || right < min) return { ok: false, reason: 'too-short' };
  const d = duplicateScene(s, sceneId); if (!d.ok || !d.sceneId) return d;
  const a = setSceneDuration(d.snapshot, sceneId, left); if (!a.ok) return a;
  const b = setSceneDuration(a.snapshot, d.sceneId, right); if (!b.ok) return b;
  const c = updateScene(b.snapshot, d.sceneId, { name: sc.name }); if (!c.ok) return c;
  return { ok: true, snapshot: markManual(c.snapshot), created: d.sceneId };
}

type ActionInput = { snapshot: ProjectSnapshot; frame: number; selection: EditorSelection; select: (s: EditorSelection) => void; dispatch: (op: EditorOp) => OpOutcome; report: (r: OpOutcome) => void };

/** 고른 것에 대한 동작 — 툴바 · 키보드(S · Delete · ⌘D)가 같이 쓴다 */
export function selectionActions(o: ActionInput) {
  const { snapshot: s, frame, selection, select, dispatch, report } = o;
  const selScene = selection?.kind === 'scene' ? s.scenes.find((sc) => sc.id === selection.id) ?? null : null;
  const selTrack = selection?.kind === 'clip' ? s.tracks.find((tr) => tr.id === selection.trackId) ?? null : null;
  const selClip = selTrack && selection?.kind === 'clip' ? selTrack.clips.find((c) => c.id === selection.id) ?? null : null;
  const selAnim = selection?.kind === 'animation' ? s.scenes.find((sc) => sc.id === selection.sceneId)?.animationTracks.find((a) => a.id === selection.id) ?? null : null;
  const run = (op: EditorOp) => { const r = dispatch(op); if (!r.ok) report(r); return r; };
  return {
    selScene, selClip, selTrack, selAnim,
    split: () => {
      if (selClip) { run({ type: 'split-clip', clipId: selClip.id, frame }); return; }
      const sc = sortedScenes(s.scenes).find((x) => frame >= x.startFrame && frame < x.startFrame + x.durationFrames);
      if (!sc) return;
      const r = splitSceneAt(s, sc.id, frame);
      if (r.ok) { dispatch({ type: 'replace', snapshot: r.snapshot }); if (r.created) select({ kind: 'scene', id: r.created }); } else report(r);
    },
    duplicate: () => {
      if (selClip) run({ type: 'duplicate-clip', clipId: selClip.id });
      else if (selScene) run({ type: 'duplicate-scene', sceneId: selScene.id });
    },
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

/** 타임라인이 가진 보기 설정과 복사해 둔 클립 (편집기 껍데기가 하나만 두고, 타임라인 · 키보드가 같이 쓴다) */
export type Copied = { clip: Clip; trackId: string };
export function useTimelineUi() {
  const [snap, setSnap] = useState(true);
  const [beatSnap, setBeatSnap] = useState(true);
  const [helpOpen, setHelpOpen] = useState(false);
  const [markersOpen, setMarkersOpen] = useState(false);
  const [copied, setCopiedState] = useState<Copied | null>(null);
  const copiedRef = useRef(copied);
  const setCopied = useCallback((c: Copied | null) => { copiedRef.current = c; setCopiedState(c); }, []);
  return { snap, setSnap, beatSnap, setBeatSnap, helpOpen, setHelpOpen, markersOpen, setMarkersOpen, copied, copiedRef, setCopied };
}
export type TimelineUi = ReturnType<typeof useTimelineUi>;

/** 확대 · 축소 (EDITOR_CONFIG.zoom 안에서) */
export const zoomBy = (setPps: Dispatch<SetStateAction<number>>, k: number) => setPps((p) => Math.max(EDITOR_CONFIG.zoom.min, Math.min(EDITOR_CONFIG.zoom.max, Math.round(p * k))));

export function useTimelineActions(o: ActionInput & { seek: (f: number) => void; undo: () => void; ui: TimelineUi }) {
  const t = useT(); const { toast } = useToast(); const mac = useMac();
  const { snapshot: s, frame, selection, dispatch, report, undo, ui } = o;
  const base = selectionActions(o);
  const { selClip, selTrack } = base;
  const copiedTitle = (c: Clip) => (c.type === 'text' ? t('Copied text clip') : c.type === 'overlay' ? t('Copied element') : t('Copied music clip'));
  const pastedTitle = (c: Clip) => (c.type === 'text' ? t('Pasted text clip') : c.type === 'overlay' ? t('Pasted element') : t('Pasted music clip'));
  const note = (r: OpOutcome) => {
    if (r.ok && r.note === 'ripple-stopped') toast({ title: t('Ripple stopped at a locked clip'), description: t('Clips after it stayed where they were.'), tone: 'info' });
  };
  const run = (op: EditorOp) => { const r = dispatch(op); if (!r.ok) report(r); else note(r); return r; };
  const where = (r: Extract<OpOutcome, { ok: true }>) => {
    const tr = r.created ? r.snapshot.tracks.find((x) => x.clips.some((c) => c.id === r.created)) : undefined;
    return tr ? trackName(t, tr) : '';
  };

  return {
    ...base,
    copy: () => {
      if (!selClip || !selTrack) return false;
      ui.setCopied({ clip: selClip, trackId: selTrack.id });
      toast({ title: copiedTitle(selClip), description: t('Paste it at the playhead: {key}', { key: `${modName(mac)}${mac ? '' : '+'}V` }), tone: 'success' });
      return true;
    },
    paste: () => {
      const item = ui.copiedRef.current;
      if (!item) { toast({ title: t('Nothing to paste yet'), description: t('Select a text, element or music clip and copy it first.'), tone: 'info' }); return false; }
      const r = dispatch({ type: 'paste-clip', clip: item.clip, frame, sourceTrackId: item.trackId, ...(selTrack && selTrack.type === item.clip.type ? { targetTrackId: selTrack.id } : {}) });
      if (!r.ok) {
        const tr = r.ids?.[0] ? s.tracks.find((x) => x.id === r.ids![0]) : undefined;
        if (r.reason === 'locked' && tr) toast({ title: t('Can’t paste on a locked track'), description: t('{name} is locked. Unlock it, or select another track and paste again.', { name: trackName(t, tr) }), tone: 'info' });
        else report(r);
        return false;
      }
      toast({ title: pastedTitle(item.clip), description: t('On the {track} track at {time}. The playhead is where the copy starts.', { track: where(r), time: clockTenths(frame, s.fps) }), tone: 'success', action: { label: t('Undo'), onClick: undo } });
      return true;
    },
    cut: (side: 'before' | 'after') => {
      if (!selClip) return;
      const r = dispatch({ type: 'cut-clip', clipId: selClip.id, side, frame });
      if (r.ok) return;
      if (r.reason === 'out-of-range') toast({ title: t('Put the playhead inside the clip first'), description: t('Then cut before or after it.'), tone: 'info' });
      else report(r);
    },
    ripple: () => { if (selClip) run({ type: 'ripple-delete-clip', clipId: selClip.id }); },
    toggleClipLock: () => { if (selClip) run({ type: 'update-clip', clipId: selClip.id, patch: { locked: !selClip.locked } }); },
    setTrack: (trackId: string, patch: { locked?: boolean; hidden?: boolean }) => run({ type: 'set-track', trackId, patch }),
    addMarker: () => {
      const r = dispatch({ type: 'add-marker', frame });
      if (!r.ok) { report(r); return; }
      if (r.note === 'marker-exists') toast({ title: t('There’s already a marker here'), tone: 'info' });
    },
  };
}
export type TimelineActions = ReturnType<typeof useTimelineActions>;
