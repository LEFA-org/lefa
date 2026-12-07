// 편집기 미리보기의 뷰포트 도구 (D4 MLE01 위 · 아래 줄, MLE02 · MLE03 머리표): Orbit · Select · Move · Fit, 미리보기 해상도, 고른 부품 강조.
// Orbit · Move · 휠로 옮긴 카메라와 Fit은 재생 헤드의 카메라 키프레임으로 (update-scene 한 번 = 되돌리기 한 단계 — media-scene/viewport),
// Select는 뷰어의 부품 고르기(ID 버퍼)로 부품 하나를 골라 강조 애니메이션의 대상으로. 계산은 모두 순수 함수 쪽, 여기는 연결만
import { Box as BoxIcon, EyeOff, Gauge, Maximize, Move, MousePointer2, Rotate3d, ScanEye, Sparkles, Tag, X } from 'lucide-react';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { Button, IconButton, NativeSelect } from '@/ui';
import { useToast } from 'ultima-ds';
import type { ModelViewer } from '@lefa/viewer';
import {
  VIEWPORT_CONFIG, addPartEffect, addPartLabel, fitCameraAtPlayhead, highlightPart, previewBadge, previewTooSlow, viewportCameraEdit,
  type Bounds, type CameraTrack, type FrameState, type MotionResult, type PartEffect, type ProjectSnapshot,
} from '@api/lib/media-scene';
import { TEXT_EDIT_CONFIG } from '@api/lib/media-editor-text-config';
import { useT } from '@/lib/i18n';
import { BACKGROUNDS } from '@/lib/media/labels';
import { clockTenths } from './motion-ui';
import type { PreviewEdit } from './TextLayer';
import '@/styles/media-w1a.css';
import '@/styles/media-w3h.css';

export type ViewportTool = 'orbit' | 'select' | 'move';
export type PreviewQuality = 'auto' | 'full' | 'half';
const TOOLS: { id: ViewportTool; label: string; icon: typeof Move; hint: string }[] = [
  { id: 'orbit', label: 'Orbit', icon: Rotate3d, hint: 'Drag to turn the camera. Scroll to move closer. Letting go sets a camera keyframe at the playhead.' },
  { id: 'select', label: 'Select', icon: MousePointer2, hint: 'Click a part to pick it for a highlight.' },
  { id: 'move', label: 'Move', icon: Move, hint: 'Drag to slide the camera. Scroll to move closer. Letting go sets a camera keyframe at the playhead.' },
];
const QUALITY_LABEL: Record<PreviewQuality, string> = { auto: 'Auto', full: 'Full resolution', half: 'Half resolution' };

type Options = {
  viewer: ModelViewer | null; host: RefObject<HTMLElement | null>;
  snapshot: ProjectSnapshot; fs: FrameState | null; bounds: Bounds | null;
  edit?: PreviewEdit; playing: boolean;
};

/** 카메라가 그대로인지 (끌지 않고 누르기만 한 것 — 키프레임을 만들지 않는다) */
const samePose = (a: { position: number[]; target: number[]; fov: number }, b: { position: number[]; target: number[]; fov: number }) =>
  a.position.every((v, i) => Math.abs(v - b.position[i]!) < 1e-3) && a.target.every((v, i) => Math.abs(v - b.target[i]!) < 1e-3) && Math.abs(a.fov - b.fov) < 1e-6;

export function useViewport(o: Options) {
  const t = useT(); const { toast } = useToast();
  const [tool, setTool] = useState<ViewportTool>('orbit');
  const [quality, setQuality] = useState<PreviewQuality>('auto');
  const [slow, setSlow] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const live = useRef(o); live.current = o;
  const v = o.viewer;
  const editing = !!o.edit;
  // 3D 장면 · 전환이 아닐 때만 (전환 중에는 그림이 움직이고 있다)
  const active = editing && !!v && o.fs?.kind === 'model' && !o.fs.transition;
  const sceneId = o.fs?.sceneId ?? null;

  const put = (r: MotionResult<CameraTrack>) => {
    const { fs, edit } = live.current;
    if (!fs || !edit) return;
    if (!r.ok) { toast({ title: t('That doesn’t fit there.'), tone: 'info' }); return; }
    edit.dispatch({ type: 'update-scene', sceneId: fs.sceneId, patch: { cameraTrack: r.value } });
  };

  // 끌기: 재생 중이거나 Select면 끈다 (카메라는 장면이 정한다)
  useEffect(() => {
    if (!v) return;
    v.navigation = active && !o.playing && tool !== 'select' ? (tool === 'move' ? 'pan' : 'orbit') : 'off';
  }, [v, active, o.playing, tool]);

  // 놓으면 (휠이 멈추면) 그 카메라를 재생 헤드의 키프레임으로 — 휠 여러 칸 · 다시 잡기는 한 번으로 묶는다
  useEffect(() => {
    if (!v || !editing) return;
    let timer = 0;
    const commit = () => {
      const { snapshot, fs, bounds } = live.current;
      if (!fs?.camera || fs.kind !== 'model') return;
      const c = v.getCamera();
      if (samePose(c, fs.camera)) return;
      put(viewportCameraEdit(snapshot, fs.sceneId, fs.localFrame, c, bounds));
    };
    const cancel = () => clearTimeout(timer);
    v.onNavigateEnd = () => { cancel(); timer = window.setTimeout(commit, 250); };
    v.controls.addEventListener('start', cancel);
    return () => { cancel(); v.onNavigateEnd = null; v.controls.removeEventListener('start', cancel); };
  }, [v, editing]); // eslint-disable-line react-hooks/exhaustive-deps

  // Select: 끌지 않고 누른 곳의 부품
  useEffect(() => {
    const el = o.host.current;
    if (!el || !v || !active || tool !== 'select') return;
    let down: [number, number] | null = null;
    const pd = (e: PointerEvent) => { down = [e.clientX, e.clientY]; };
    const pu = (e: PointerEvent) => {
      const d = down; down = null;
      if (!d || Math.hypot(e.clientX - d[0], e.clientY - d[1]) > 5) return;
      const r = v.renderer.domElement.getBoundingClientRect();
      setPicked(v.pick(e.clientX - r.left, e.clientY - r.top)?.id ?? null);
    };
    el.addEventListener('pointerdown', pd); el.addEventListener('pointerup', pu); el.dataset.tool = 'select';
    return () => { el.removeEventListener('pointerdown', pd); el.removeEventListener('pointerup', pu); delete el.dataset.tool; };
  }, [v, active, tool, o.host]);

  // 고른 부품 표시 (미리보기에만 — 내보내기에는 없다). 장면이 바뀌면 놓는다
  useEffect(() => { setPicked(null); }, [sceneId]);
  useEffect(() => { if (!v) return; v.select(picked); return () => v.select(null); }, [v, picked]);

  // 미리보기 해상도: 자동이면 재생이 20 fps 아래로 떨어질 때 반으로 (그 뒤로 이 화면에서는 반)
  useEffect(() => {
    if (!o.playing || quality !== 'auto' || slow || !v) return;
    const xs: number[] = []; let last = performance.now(); let raf = 0;
    const tick = (now: number) => { xs.push(now - last); last = now; if (previewTooSlow(xs)) { setSlow(true); return; } raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [o.playing, quality, slow, v]);
  const half = quality === 'half' || (quality === 'auto' && slow);
  useEffect(() => { v?.setResolutionScale(half ? VIEWPORT_CONFIG.halfScale : 1); }, [v, half]);

  const fit = () => { const { snapshot, fs, bounds } = live.current; if (fs) put(fitCameraAtPlayhead(snapshot, fs.sceneId, fs.localFrame, bounds)); };
  const selectedHighlight = (() => {
    const sel = o.edit?.selection; const sc = o.snapshot.scenes.find((x) => x.id === sceneId);
    return sel?.kind === 'animation' && sel.sceneId === sceneId && sc?.animationTracks.some((a) => a.id === sel.id && a.kind === 'highlight') ? sel.id : null;
  })();
  const highlight = () => {
    const { snapshot, fs, edit } = live.current;
    if (!picked || !fs || !edit) return;
    const r = highlightPart(snapshot, fs.sceneId, fs.localFrame, picked, selectedHighlight);
    if (!r.ok) { toast({ title: t('That doesn’t fit there.'), tone: 'info' }); return; }
    const out = edit.dispatch({ type: 'update-scene', sceneId: fs.sceneId, patch: { animationTracks: r.value } });
    if (out.ok && r.id) edit.select({ kind: 'animation', id: r.id, sceneId: fs.sceneId });
    setPicked(null);
  };
  // 숨기기 · X-ray (ML-102): 재생 헤드에서 시작하는 효과 하나 (update-scene 한 번), 그 효과를 고른다
  const effect = (kind: PartEffect) => {
    const { snapshot, fs, edit } = live.current;
    if (!picked || !fs || !edit) return;
    const r = addPartEffect(snapshot, fs.sceneId, kind, fs.localFrame, [picked]);
    if (!r.ok) { toast({ title: t('That doesn’t fit there.'), tone: 'info' }); return; }
    const out = edit.dispatch({ type: 'update-scene', sceneId: fs.sceneId, patch: { animationTracks: r.value } });
    if (out.ok && r.id) edit.select({ kind: 'animation', id: r.id, sceneId: fs.sceneId });
    setPicked(null);
  };
  // 라벨: 부품 이름을 글자로, 상자는 지금 화면에서 그 부품 옆 (안전영역 안). 글자 색은 배경에 맞춰 (Text 패널과 같은 규칙)
  const label = (text: string) => {
    const { snapshot, fs, edit, host } = live.current;
    if (!picked || !fs || !edit || !v) return;
    const rect = v.screenRect(picked); const el = host.current;
    const anchor = rect && el && el.clientWidth && el.clientHeight ? { x: (rect.x + rect.w / 2) / el.clientWidth, y: (rect.y + rect.h / 2) / el.clientHeight } : null;
    const color = BACKGROUNDS[fs.environment.background].dark ? TEXT_EDIT_CONFIG.colours[0]!.hex : TEXT_EDIT_CONFIG.colours[1]!.hex;
    const r = addPartLabel(snapshot, fs.frame, [picked], text, { anchor, color });
    if (!r.ok || !r.clipId || !r.trackId) { toast({ title: t('That doesn’t fit there.'), tone: 'info' }); return; }
    const out = edit.dispatch({ type: 'replace', snapshot: r.snapshot });
    if (out.ok) edit.select({ kind: 'clip', id: r.clipId, trackId: r.trackId });
    setPicked(null);
  };
  const badge = o.fs ? previewBadge(o.snapshot, o.fs, o.bounds) : null;
  return { active, tool, setTool, quality, setQuality, half, fit, picked, clearPick: () => setPicked(null), highlight, effect, label, replacing: !!selectedHighlight, badge };
}

type Viewport = ReturnType<typeof useViewport>;

/** MLE01 미리보기 위 줄: Orbit · Select · Move (하나만) · Fit */
export function ViewportToolbar({ vp, playing }: { vp: Viewport; playing: boolean }) {
  const t = useT();
  const off = !vp.active || playing;
  return (
    <div className="lf-mlv-bar" data-testid="viewport-tools">
      <div className="lf-mlv-seg" role="group" aria-label={t('Preview tools')}>
        {TOOLS.map(({ id, label, icon: Icon, hint }) => (
          <button key={id} type="button" className="lf-mlv-tool" aria-pressed={vp.tool === id} disabled={off} title={t(hint)} onClick={() => vp.setTool(id)} data-testid={`viewport-${id}`}>
            <Icon size={14} aria-hidden />{t.ctx(label, 'tool')}
          </button>
        ))}
      </div>
      <Button size="sm" variant="ghost" leadingIcon={<Maximize size={14} />} disabled={off} onClick={vp.fit} title={t('Frame the whole model at the playhead. Sets a camera keyframe.')} data-testid="viewport-fit">{t.ctx('Fit', 'tool')}</Button>
    </div>
  );
}

/** 미리보기 머리표 (MLE02 "Keyframe 2 of 3 · 0:08.5" · MLE03 "Assemble · 62% placed") */
export function ViewportBadge({ vp, fps }: { vp: Viewport; fps: number }) {
  const t = useT(); const b = vp.badge;
  if (!b) return null;
  const text = b.kind === 'keyframe' ? t('Keyframe {i} of {n} · {time}', { i: b.index, n: b.count, time: clockTenths(b.frame, fps) })
    : b.kind === 'assemble' ? t('Assemble · {pct}% placed', { pct: b.placed })
    : b.kind === 'explode' ? t('Explode')
    : b.kind === 'hide' ? (b.parts === 1 ? t('Hidden · one part') : t('Hidden · {n} parts', { n: b.parts }))
    : b.kind === 'xray' ? (b.parts === 1 ? t('X-ray · one part') : t('X-ray · {n} parts', { n: b.parts }))
    : b.parts === 1 ? t('Highlight · one part') : t('Highlight · {n} parts', { n: b.parts });
  return <span className="lf-mlv-badge" data-testid="preview-badge" data-kind={b.kind}><BoxIcon size={13} aria-hidden />{text}</span>;
}

/** 아래 줄: 고른 부품 (강조하기) · 미리보기 해상도 (MLE01 "Preview · half resolution") */
export function ViewportFooter({ vp, partName }: { vp: Viewport; partName: string | null }) {
  const t = useT();
  return (
    <div className="lf-mlv-foot">
      {vp.picked ? (
        <div className="lf-mlv-picked" role="status" data-testid="picked-part">
          <span className="lf-clamp1">{partName ? t('Picked: {name}', { name: partName }) : t('Part picked')}</span>
          <span className="lf-mw3h-picked-acts">
            <Button size="sm" variant="primary" leadingIcon={<Sparkles size={14} />} onClick={vp.highlight} data-testid="picked-highlight">{vp.replacing ? t('Highlight this part instead') : t('Highlight this part')}</Button>
            <Button size="sm" variant="secondary" leadingIcon={<EyeOff size={14} />} onClick={() => vp.effect('hide')} title={t('Hide this part for a few seconds from the playhead.')} data-testid="picked-hide">{t.ctx('Hide', 'part')}</Button>
            <Button size="sm" variant="secondary" leadingIcon={<ScanEye size={14} />} onClick={() => vp.effect('xray')} title={t('Make this part see-through for a few seconds from the playhead.')} data-testid="picked-xray">{t('X-ray')}</Button>
            <Button size="sm" variant="secondary" leadingIcon={<Tag size={14} />} onClick={() => vp.label(partName || t('This part'))} title={t('Add a label that points at this part.')} data-testid="picked-label">{t.ctx('Label', 'part')}</Button>
          </span>
          <IconButton size="sm" variant="ghost" aria-label={t('Clear the pick')} icon={<X size={14} />} onClick={vp.clearPick} />
        </div>
      ) : vp.active && vp.tool === 'select' ? <span className="lf-caption">{t('Click a part to pick it for a highlight.')}</span> : <span />}
      <label className="lf-mlv-quality">
        <Gauge size={14} aria-hidden />
        <span data-testid="preview-quality-state">{vp.half ? t('Preview · half resolution') : t('Preview · full resolution')}</span>
        <NativeSelect size="md" aria-label={t('Preview quality')} value={vp.quality} onChange={(e) => vp.setQuality(e.currentTarget.value as PreviewQuality)} data-testid="preview-quality">
          {(['auto', 'full', 'half'] as const).map((q) => <option key={q} value={q}>{t(QUALITY_LABEL[q])}</option>)}
        </NativeSelect>
      </label>
    </div>
  );
}
