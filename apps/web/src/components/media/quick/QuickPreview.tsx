// Quick Create 미리보기 (D4 MLQ01 · MLM02): evaluate(snapshot, frame) 한 프레임을 그린다 — 카메라 · 배경 · 조립 단계는 3D 뷰어(기존 Media Lab의 loadModel · 바닥 그림자),
// 글자는 출력 비율 상자 위의 HTML (안전영역 상자 기준 0..1). 끌어서 돌리기는 끈다 — 카메라는 템플릿이 정한다.
// 재생 헤드는 편집기 껍데기(editor-shell)가 가진다 (Template · Fine-tune이 같은 프레임) — 이 미리보기는 frame · playing을 받아 그리고, 바꾸려면 onSeek · onPlaying
import { Loader2, Pause, Play, SkipBack, SkipForward, TriangleAlert } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button, IconButton } from '@/ui';
import { useT } from '@/lib/i18n';
import { loadModel, type LoadedModel } from '@/lib/media/model';
import { BACKGROUNDS } from '@/lib/media/labels';
import { textFormatter } from '@/lib/media/text-format';
import { MEDIA_CONFIG } from '@api/lib/media-config';
import { LENS_CONFIG } from '@api/lib/media-lens-config';
import { LIGHT_KEY_CONFIG } from '@api/lib/media-light-key-config';
import { CAMERA_DOCK_CONFIG } from '@api/lib/media-direction-config';
import { fitInside, type Size } from '@api/lib/media-layout';
import { drawMedia } from '@/lib/media/draw-media';
import { paintBackgroundPhoto, type PhotoCtx } from '@/lib/media/background-photo';
import { safeZoneHitsAt, type QualityFix } from '@api/lib/media-scene/quality';
import { editingFrame, evaluate, modelInfoOf, type EvalContext, projectBox, safeZoneRect, dockLayout, sceneAt, sceneFrameView, retouchBaseKey, sortedScenes, steeredScene, type Bounds, type Box, type CameraPose, type DockLayout, type FrameState, type ModelInfo, type ProjectSnapshot } from '@api/lib/media-scene';
import { retouchCanvas } from '@/lib/media/retouch-paint';
import { postCanvas } from '@/lib/media/post-paint';
import { publishRetouchBase, registerRetouchRedraw, retouchBaseWanted } from '@/lib/media/retouch-tiles';
import { QuickTextEdit, type QuickTextEditProps } from './QuickTextEdit';

import { LEFA_MARK } from '@api/lib/media-outro-config';
import '@/styles/media-w1b.css';
import '@/styles/media-conform.css';
import { LabelLeaders } from '../editor/LabelLeaders';
import { PreviewText } from '../editor/TextLayer';
import '@/styles/media-w3h.css';

type Render = typeof import('@/lib/media/render');
export type QuickFile = { kind: 'model' | 'image' | 'video' | 'audio'; name: string; url: string | null; revisionId: string | null; durationS?: number | null; poster?: string | null; width?: number | null; height?: number | null };
export type PreviewHandle = { seek: (frame: number) => void; pause: () => void };
type Props = {
  snapshot: ProjectSnapshot; files: Record<string, QuickFile>; title: string; safeZone: boolean; grid: boolean; compact?: boolean;
  /** 모델 상자와 모델 정보 (불러온 뒤 · 없어지면 null) — 크기 글자를 모델에서 잴 때 · 디렉터의 디테일 고르기 */
  onModel?: (bounds: Bounds | null, info?: ModelInfo | null) => void;
  /** 모델을 불러오지 못했다 (편집기 — 모델을 기다리던 템플릿 바꾸기를 알리고 버린다) */
  onModelFailed?: () => void;
  /** 재생 헤드 (프로젝트 전역 프레임) · 재생 중인지 — 껍데기가 가진다 */
  frame: number; playing: boolean; onSeek: (frame: number) => void; onPlaying: (playing: boolean) => void;
  /** 재생 줄 끝에 붙는 것 (Template 모드: 비율 · 안전영역) */
  extra?: ReactNode;
  /** 미리보기 모서리에 얹는 단추 (폰: 안전영역 켜고 끄기 — EDM11) */
  corner?: ReactNode;
  /** 샘플 모델의 원작자 표기 (있으면 안전영역 아래 끝에 그리고, 글자는 그 줄 높이만큼 올라간다 — 내보내기와 같다) */
  credit?: string | null;
  /** 안전영역 밖 글자의 "Move up" — 점검의 고침(clamp_text)을 그대로. 없으면 띠에 단추가 없다 */
  onMoveUp?: (fix: QualityFix) => void;
  /** Quick "Camera"(D10)의 미리보기 층 (끌기 · 편집 중 키보드) — 글자 층 아래, 캔버스 위 */
  cameraLayer?: ReactNode;
  /** 시점 편집 중: 이 자세로 그린다 (쓰지 못하는 시점이어도 — 화면에만, 내보내기는 evaluate 그대로) */
  cameraPose?: { sceneId: string; pose: CameraPose } | null;
  /** Quick "Camera" 도크 (D15 옵션 C): 영상 바로 아래, 같은 칸 안. dockPx = 도크가 차지할 높이 (영상과 도크 사이 포함) — 영상 상자는 그만큼 뺀 자리에 맞춘다. 편집을 여는 순간부터 닫을 때까지 같은 값이어야 영상이 다시 줄지 않는다 */
  dock?: (layout: DockLayout) => ReactNode; dockPx?: (layout: DockLayout) => number;
  /** 영상 아래쪽에 겹쳐 뜨는 한 줄 (폰: 카메라 안내 · 경고 · 잠금 — 시트 높이를 늘리지 않게) */
  overlay?: ReactNode;
  /** 있으면 멈춰 있을 때 글자를 눌러 고르고 · 끌어 옮기고 · 지운다 (슬라이스 TM) */
  textEdit?: QuickTextEditProps;
  /** 이미지 모드: 시간이 없다 — 재생 줄(시간 · 재생 · 위치 막대)을 그리지 않고 extra만 둔다 */
  still?: boolean;
};

export const timecode = (frame: number, fps: number) => { const s = Math.floor(frame / fps); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

export function QuickPreview({ snapshot, files, title, safeZone, grid, compact, onModel, onModelFailed, frame, playing, onSeek, onPlaying, extra, corner, credit, onMoveUp, textEdit, cameraLayer, cameraPose, dock, dockPx, overlay, still }: Props) {
  const t = useT();
  const wrap = useRef<HTMLDivElement>(null); const host = useRef<HTMLDivElement>(null); const shown = useRef<HTMLCanvasElement>(null);
  const [box, setBox] = useState<Size>({ width: 1, height: 1 });
  // 도크를 둘 폭이 좁으면 (태블릿) 도크가 둘 · 셋 줄이 된다 — 도크가 차지할 높이도 이 값으로 정한다
  const [layout, setLayout] = useState<DockLayout>('wide');
  const [model, setModel] = useState<{ m: LoadedModel; info: ModelInfo; steps: (number | null | undefined)[]; r: Render } | null>(null);
  const [modelState, setModelState] = useState<'none' | 'loading' | 'ready' | 'error'>('none');
  const images = useRef(new Map<string, HTMLImageElement>()); const [imgTick, setImgTick] = useState(0);
  const videos = useRef(new Map<string, HTMLVideoElement>());
  // 내보내기와 같은 문구 (lib/media/text-format)
  const format = useMemo(() => textFormatter(t), [t]);
  const onModelRef = useRef(onModel); onModelRef.current = onModel;
  const onFailedRef = useRef(onModelFailed); onFailedRef.current = onModelFailed;
  const output = useMemo(() => { const [w, h] = MEDIA_CONFIG.image.size[snapshot.aspect]; return { width: w, height: h }; }, [snapshot.aspect]);
  const last = Math.max(0, snapshot.durationFrames - 1);
  const f = Math.min(frame, last);

  // 모델 자산 (장면이 쓰는 첫 모델) → 준비된 버전이 있으면 불러온다
  const modelId = sortedScenes(snapshot.scenes).find((s) => s.kind === 'model' && s.assetRefs[0])?.assetRefs[0] ?? null;
  const revisionId = modelId ? files[modelId]?.revisionId ?? null : null;
  useEffect(() => {
    if (!revisionId) { setModelState('none'); return; }
    let gone = false; let loaded: LoadedModel | null = null; const ac = new AbortController(); setModelState('loading');
    (async () => {
      try {
        const rp = import('@/lib/media/render');
        const got = await loadModel(host.current!, revisionId, { signal: ac.signal });
        if (gone) { got.viewer.dispose(); return; }
        loaded = got;
        const r = await rp;
        if (gone) return;
        const m = loaded; m.viewer.controls.enabled = false; m.viewer.autoRotate = false;
        // 편집기 · 내보내기와 같은 모델 정보 (modelInfoOf — 색 · 서브모델 · 가시성까지)
        const info = modelInfoOf(m.bounds, m.instances, m.extras);
        setModel({ m, info, steps: info.instances.map((i) => i.step), r }); setModelState('ready'); onModelRef.current?.(m.bounds, info);
      } catch { if (!gone) { setModelState('error'); onFailedRef.current?.(); } }
    })();
    return () => { gone = true; ac.abort(); loaded?.viewer.dispose(); setModel(null); onModelRef.current?.(null); };
  }, [revisionId]);

  // 사진 장면의 그림
  useEffect(() => {
    for (const a of snapshot.assets) {
      const url = files[a.id]?.url; if (a.kind !== 'image' || !url || images.current.has(a.id)) continue;
      const img = new Image(); img.onload = () => setImgTick((n) => n + 1); img.src = url; images.current.set(a.id, img);
    }
    // 영상 장면: 화면 밖 video 요소 — 프레임마다 evaluate가 정한 원본 시각으로 옮기고, 옮겨지면 다시 그린다
    for (const a of snapshot.assets) {
      const url = files[a.id]?.url; if (a.kind !== 'video' || !url || videos.current.has(a.id)) continue;
      const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto';
      v.onloadeddata = v.onseeked = () => setImgTick((n) => n + 1); v.src = url; videos.current.set(a.id, v);
    }
  }, [snapshot.assets, files]);
  useEffect(() => () => { for (const v of videos.current.values()) { v.removeAttribute('src'); v.load(); } }, []);

  // 상자 크기: 출력 비율 그대로, 쓸 수 있는 칸 안에서
  useEffect(() => {
    const el = wrap.current; if (!el) return;
    const fit = () => {
      const cs = getComputedStyle(el); const px = (v: string) => parseFloat(v) || 0;
      const w = el.clientWidth - px(cs.paddingLeft) - px(cs.paddingRight); const h = el.clientHeight - px(cs.paddingTop) - px(cs.paddingBottom);
      setBox(fitInside(output, { width: Math.max(120, w), height: Math.max(160, h) }));
      setLayout(dockLayout(el.clientWidth - 2 * CAMERA_DOCK_CONFIG.desktop.insetPx));
    };
    fit(); const ro = new ResizeObserver(fit); ro.observe(el); return () => ro.disconnect();
  }, [output]);

  // 이 프레임
  const mediaFrames = useMemo(() => Object.fromEntries(Object.entries(files).filter(([, x]) => x.kind === 'video' && x.durationS).map(([id, x]) => [id, x.durationS! * snapshot.fps])), [files, snapshot.fps]);
  const ctx: EvalContext = useMemo(() => ({ ...(model && modelId ? { models: { [modelId]: model.info } } : {}), format, mediaFrames, ...(credit ? { credit: true } : {}) }), [model, modelId, format, mediaFrames, credit]);
  const ev0: FrameState | null = useMemo(() => evaluate(snapshot, f, ctx), [snapshot, f, ctx]);
  // 시점 편집 중이면 그 시점의 자세 (화면에만)
  // 그 컷 · 멈춰 있을 때만 (껍데기가 고른 것을 한 번 더 확인 — 재생 중이나 다른 컷에 고정 자세가 씌워지지 않게)
  const ev: FrameState | null = useMemo(() => {
    const on = !playing && ev0?.kind === 'model' && ev0.camera && cameraPose && model && sortedScenes(snapshot.scenes)[ev0.sceneIndex]?.id === cameraPose.sceneId;
    return on ? editingFrame(ev0, cameraPose.pose, model.info.bounds) : ev0;
  }, [ev0, cameraPose, model, playing, snapshot.scenes]);
  const evRef = useRef(ev); evRef.current = ev;

  const draw = () => {
    const c = shown.current; const e = evRef.current; if (!c || !e) return;
    const gl = model?.m.viewer.renderer.domElement;
    const s = gl && gl.width && gl.height ? { width: gl.width, height: gl.height } : { width: Math.round(box.width * 2), height: Math.round(box.height * 2) };
    if (c.width !== s.width || c.height !== s.height) { c.width = s.width; c.height = s.height; }
    // 이미지 모드는 보정(Retouch)이 매번 화소를 읽으니 처음부터 willReadFrequently로 연다 (getContext의 옵션은 처음 부른 때만 먹는다)
    const ctx = c.getContext('2d', still ? { willReadFrequently: true } : undefined)!; const bg = BACKGROUNDS[e.environment.background];
    ctx.clearRect(0, 0, s.width, s.height); bg.paint(ctx, s);
    // 배경 사진 (장면 환경의 선택 필드): 프리셋 위 · 3D 아래의 2D 뒷판 — 내보내기(scene-render paintBackground)와 같은 background-photo 함수. 못 불러온 사진은 건너뛴다 (프리셋이 그대로)
    const bgImg = e.environment.backgroundImage; const bgEl = bgImg ? images.current.get(bgImg.assetId) : null;
    const photoBackdrop = (c2: PhotoCtx) => { if (bgEl?.complete && bgEl.naturalWidth) paintBackgroundPhoto(c2, s, { el: bgEl, width: bgEl.naturalWidth, height: bgEl.naturalHeight }, bgImg); };
    photoBackdrop(ctx);
    let drawn = false; // 사진 · 3D가 실제로 그려졌는지 (보정 패널의 타일 바탕으로 넘길 만한 프레임인지)
    if (e.kind === 'media') {
      const img = e.media?.assetId ? images.current.get(e.media.assetId) : null;
      const vid = e.media?.assetId && e.media.video ? videos.current.get(e.media.assetId) : null;
      if (vid && e.media?.video && Math.abs(vid.currentTime - e.media.video.seconds) > 1 / 60 && !vid.seeking) vid.currentTime = e.media.video.seconds;
      const src = img?.complete && img.naturalWidth ? { el: img, w: img.naturalWidth, h: img.naturalHeight } : vid && vid.readyState >= 2 && vid.videoWidth ? { el: vid, w: vid.videoWidth, h: vid.videoHeight } : null;
      if (src) {
        drawMedia(ctx, src.el, { width: src.w, height: src.h }, e.media ?? { fit: 'fill', zoom: 1 }, s); drawn = true;
      }
    } else if (model && gl) {
      model.r.compose(ctx, s, gl, e.environment.background, model.r.floorEllipse(model.m.viewer, model.m.bounds, s, model.r.floorStrength(e.model?.assembled)), { title: false, byline: false, position: 'bottom_left' }, { title: '', byline: '' }, photoBackdrop); drawn = true;
    }
    // 보정 패널(Retouch)이 열려 있으면 타일 바탕으로 보정 전 그림을 작게 넘긴다 (사진이 바뀔 때만 실제로 받는다)
    if (still && drawn && retouchBaseWanted()) publishRetouchBase(c, retouchBaseKey(snapshot), e.kind === 'media' ? 'photo' : 'model');
    // 이미지 보정(Retouch): 배경 + 사진 · 3D까지 그린 직후 (글자 · 로고는 이 캔버스 위 DOM이라 보정을 받지 않는다) — 내보내기(scene-render paintFrame)와 같은 함수
    if (e.retouch) { try { retouchCanvas(ctx, s, e.retouch); } catch (err) { console.warn('Retouch could not read the preview', err); } }
    // 프레임 후처리(S6): 비네트 · 그레인 · 플래시 — 보정 다음 (내보내기 paintFrame과 같은 자리 · 같은 함수 · 같은 evaluate().post 값). 글자는 캔버스 위 DOM이라 받지 않는다
    if (e.post) postCanvas(ctx, s, e.post);
  };
  const drawRef = useRef(draw); drawRef.current = draw;
  useEffect(() => registerRetouchRedraw(() => drawRef.current()), []);

  // 카메라 · 조립 단계를 뷰어에, 다 그리면 합성
  useEffect(() => {
    if (!model || !ev) { draw(); return; }
    const v = model.m.viewer;
    v.onFrame = () => drawRef.current();
    // 편집기 미리보기 · 내보내기와 같은 한 줄 (카메라 · 보이는 거리 · 빛 · 부품 움직임 · 강조) — 예전에는 조립 "단계"만 보여 분해 · 강조 · 아래에서 위로 쌓기가 움직이지 않았다
    const view = ev.kind === 'model' ? sceneFrameView(ev) : null;
    v.setShadowStep(LIGHT_KEY_CONFIG.shadowStepDeg.preview); // 조명 키프레임으로 빛이 움직일 때 그림자 지도를 다시 그리는 최소 변화 (미리보기만 — 내보내기는 0)
    v.setLensPolicy({ enabled: !(playing && LENS_CONFIG.preview.mode === 'still') }); // 렌즈 효과(S11): 설정이 'still'이면 재생 중에는 끈다 (느린 기기 — 내보내기는 늘 켠다)
    if (view) v.showSceneFrame(view);
    v.controls.dispatchEvent({ type: 'change' });
    draw();
    if (playing) return;
    // 멈춰 있을 때: 크기가 바뀐 뒤 뷰어가 한 번 더 그린 것으로 다시 합성 (대화상자 · 창 크기 변화)
    const id = setTimeout(() => { v.controls.dispatchEvent({ type: 'change' }); }, 120);
    return () => clearTimeout(id);
  }, [ev, model, box, imgTick, playing]); // eslint-disable-line react-hooks/exhaustive-deps

  const scenes = sortedScenes(snapshot.scenes);
  const at = sceneAt(snapshot, f)?.index ?? 0;
  const jump = (d: -1 | 1) => { const s = scenes[Math.max(0, Math.min(scenes.length - 1, at + d))]; if (s) onSeek(d < 0 && f > (scenes[at]?.startFrame ?? 0) ? scenes[at]!.startFrame : s.startFrame); };
  const z = safeZoneRect(snapshot.aspect);
  // 안전영역 표시 (ED27): 가리는 띠의 이름표(위 · 아래 %)와, 이 프레임에서 안전영역 밖인 글자 (점검 text_safe_zone과 같은 판단)
  const [, outH] = MEDIA_CONFIG.image.size[snapshot.aspect];
  const topPct = Math.round((MEDIA_CONFIG.safeZone[snapshot.aspect].top / outH) * 100);
  const bottomPct = Math.round((MEDIA_CONFIG.safeZone[snapshot.aspect].bottom / outH) * 100);
  // 재생 중에는 프레임마다 다시 구하지 않는다 (멈추면 그 프레임으로 구한다)
  const hits = useMemo(() => (safeZone && !playing ? safeZoneHitsAt(snapshot, snapshot.aspect, f, format) : []), [safeZone, playing, snapshot, f, format]);
  const lowOnly = hits.length > 0 && hits.every((h) => h.edges.length === 1 && h.edges[0] === 'bottom') && snapshot.aspect === '9:16';
  const names = new Set(hits.map((h) => h.what));
  const banner = !hits.length ? null
    : lowOnly && names.has('title') && names.has('closing') ? t('Title and closing line are in the bottom {pct}%.', { pct: bottomPct })
    : lowOnly && names.size === 1 && names.has('title') ? t('Title is in the bottom {pct}%.', { pct: bottomPct })
    : lowOnly && names.size === 1 && names.has('closing') ? t('Closing line is in the bottom {pct}%.', { pct: bottomPct })
    : lowOnly ? t('Text is in the bottom {pct}%.', { pct: bottomPct })
    : t('Text is outside the safe zone.');
  const creditDark = ev ? BACKGROUNDS[ev.environment.background].dark : false;
  // 이 프레임에서 모델 상자가 화면에 놓인 자리 (0..1) — 구도 점검(E2E 97)이 읽는다. data-camera = 카메라 위치 · 바라보는 점 (mm — E2E 141 카메라 경로) · data-highlight = 하이라이트 부품 수,세기 (E2E 218 구역 하이라이트)
  const modelBox = ev?.kind === 'model' && ev.camera && model ? projectBox(ev.camera, model.info.bounds, snapshot.aspect) : null;
  // 디테일 장면(focus): 그 부품 묶음 상자가 놓인 자리 (E2E 99가 읽는다). 카메라 경로(Quick "Camera path")를 얹은 장면이면 얹은 것으로 — 평가와 같다
  const sceneNow = ev?.kind === 'model' ? scenes[ev.sceneIndex] ?? null : null;
  const aimed = sceneNow && model ? steeredScene(snapshot, sceneNow, model.info.bounds).scene : sceneNow;
  const focus = ev?.camera ? aimed?.cameraTrack.options.focus ?? null : null;
  const focusBox = focus && ev?.camera && aimed?.cameraTrack.preset === 'focus' ? projectBox(ev.camera, focus.box, snapshot.aspect) : null;
  const boxAttr = (b: Box | null) => (b ? [b.x, b.y, b.w, b.h].map((v) => v.toFixed(4)).join(',') : undefined);

  return (
    <div className="lf-mq-preview" data-compact={compact || undefined}>
      <div className="lf-mq-preview__wrap" ref={wrap} data-dock={dock ? '' : undefined} style={dock && dockPx ? { padding: CAMERA_DOCK_CONFIG.desktop.insetPx, paddingBottom: CAMERA_DOCK_CONFIG.desktop.insetPx + dockPx(layout) } : undefined}>
        {banner && (
          <div className="lf-mq-zonebar" role="status" data-testid="safe-zone-warning">
            <TriangleAlert size={18} aria-hidden /><span>{banner} <span className="lf-mq-zonebar__guide" data-testid="safe-zone-guide">{t('Only a guide. You can leave text here.')}</span></span>
            {onMoveUp && hits[0]?.item.fix && <Button size="sm" variant="ghost" onClick={() => onMoveUp(hits[0]!.item.fix!)} data-testid="safe-zone-moveup">{lowOnly ? t('Move up') : t('Move in')}</Button>}
          </div>
        )}
        {corner}
        <div className="lf-mq-preview__box" style={{ width: box.width, height: box.height }} data-testid="quick-preview"
          data-template={snapshot.templateSlug ?? ''} data-background={ev?.environment.background ?? ''} data-bgphoto={ev?.environment.backgroundImage?.assetId} data-scene={ev ? scenes[ev.sceneIndex]?.name ?? '' : ''} data-frame={f}
          data-model-box={boxAttr(modelBox)} data-focus-box={boxAttr(focusBox)} data-safe-box={boxAttr(z)}
          data-camera={ev?.camera ? [...ev.camera.position, ...ev.camera.target].map((v) => v.toFixed(1)).join(',') : undefined}
          data-highlight={ev?.model?.highlight ? `${ev.model.highlight.ids.length},${ev.model.highlight.amount.toFixed(2)}` : undefined}>
          <canvas ref={shown} className="lf-mq-preview__canvas" role="img" aria-label={t('Preview of {title}', { title })} />
          <div ref={host} className="lf-mq-preview__gl" aria-hidden />
          {grid && <span className="lf-mq-preview__grid" aria-hidden />}
          {safeZone && (
            <div className="lf-mq-zone" aria-hidden data-hit={hits.length > 0 || undefined} data-testid="safe-zone-overlay">
              <span className="lf-mq-preview__safe" data-testid="safe-zone-line" style={{ left: `${z.x * 100}%`, top: `${z.y * 100}%`, width: `${z.w * 100}%`, height: `${z.h * 100}%` }} />
              {topPct > 0 && <span className="lf-mq-zone__tag" data-testid="safe-zone-top" style={{ top: `${z.y * 62}%` }}>{t('Top {pct}%', { pct: topPct })}</span>}
              {bottomPct > 0 && <span className="lf-mq-zone__tag" data-testid="safe-zone-bottom" style={{ bottom: '14px', transform: 'translateX(-50%)' }}>{t('Bottom {pct}%', { pct: bottomPct })}</span>}
            </div>
          )}
          {credit && <span className="lf-mq-preview__credit" data-dark={creditDark || undefined} data-testid="credit-line" style={{ left: `${z.x * 100}%`, bottom: `${(1 - z.y - z.h) * 100}%`, width: `${z.w * 100}%`, fontSize: `calc(${MEDIA_CONFIG.sample.creditBand.sizePx / 10.8} * 1cqmin)` }}>{credit}</span>}
          {ev?.overlays.filter((o) => o.kind !== 'text' && o.box).map((o) => (
            <span key={o.clipId} className="lf-mw1b-qel" data-shape={o.kind === 'shape' ? o.shape ?? 'rect' : undefined} aria-hidden
              style={{ left: `${o.box!.x * 100}%`, top: `${o.box!.y * 100}%`, width: `${o.box!.w * 100}%`, height: `${o.box!.h * 100}%`, opacity: o.opacity, ...(o.rotationDeg ? { transform: `rotate(${o.rotationDeg}deg)` } : {}) }}>
              {o.kind === 'image' && o.assetId && files[o.assetId]?.url && <img src={files[o.assetId]!.url!} alt="" />}
              {o.kind === 'shape' && o.shape === 'lefa-mark' && <svg viewBox={`0 0 ${LEFA_MARK.size} ${LEFA_MARK.size}`} fill={o.textStyle?.color ?? '#ffffff'}><path d={LEFA_MARK.bar} /><circle {...LEFA_MARK.dot} /></svg>}
            </span>
          ))}
          <LabelLeaders overlays={ev?.overlays ?? []} box={box} />
          {/* 카메라 (편집기 D10): 끌기 층 — 모델이 준비된 3D 장면에서만 */}
          {model && ev?.kind === 'model' && cameraLayer}
          {/* 모든 글자는 내보내기와 같은 줄 나누기(wrapText)로 — 엔딩 카드의 주소 줄, 두 줄 제목(편집기 D5 결정 7) */}
          <ul className="lf-mq-preview__texts" aria-label={t('Text in the video')}>
            {ev?.overlays.filter((o) => o.kind === 'text' && o.box && o.text).map((o) => (
              <li key={o.clipId} style={{
                left: `${o.box!.x * 100}%`, top: `${o.box!.y * 100}%`, width: `${o.box!.w * 100}%`, height: `${o.box!.h * 100}%`, opacity: o.opacity, ...(o.rotationDeg ? { transform: `rotate(${o.rotationDeg}deg)` } : {}),
                color: o.textStyle?.color, fontWeight: o.textStyle?.weight, textAlign: o.textStyle?.align, fontSize: `calc(${(o.textStyle?.size ?? 40) / 10.8} * 1cqmin)`,
              }}><PreviewText ov={o} box={box} /></li>
            ))}
          </ul>
          {textEdit && !playing && ev && <QuickTextEdit snapshot={snapshot} frame={f} overlays={ev.overlays} box={box} ctx={ctx} {...textEdit} />}
          {modelState === 'loading' && ev?.kind === 'model' && <div className="lf-mq-preview__cover" role="status"><Loader2 size={20} className="lf-spin" aria-hidden />{t('Loading the 3D model…')}</div>}
          {modelState === 'error' && ev?.kind === 'model' && <div className="lf-mq-preview__cover" role="alert">{t('Couldn’t load the 3D model. Check your connection and try again.')}</div>}
          {modelState === 'none' && ev?.kind === 'model' && <div className="lf-mq-preview__cover">{t('The 3D model isn’t ready yet.')}</div>}
        </div>
        {dock && <div className="lf-mq-preview__dock" style={{ left: CAMERA_DOCK_CONFIG.desktop.insetPx, right: CAMERA_DOCK_CONFIG.desktop.insetPx, bottom: CAMERA_DOCK_CONFIG.desktop.insetPx }}>{dock(layout)}</div>}
        {overlay && <div className="lf-mq-preview__overlay">{overlay}</div>}
      </div>
      {still ? (extra ? <div className="lf-mq-transport lf-mq-transport--still">{extra}</div> : null) : <div className="lf-mq-transport">
        <span className="lf-mq-transport__time"><b>{timecode(f, snapshot.fps)}</b> / {timecode(snapshot.durationFrames, snapshot.fps)}<span className="lf-mq-transport__frame"> · {t('frame {n}', { n: f })}</span></span>
        <span className="lf-mq-transport__buttons">
          <IconButton aria-label={t('Previous scene')} variant="ghost" icon={<SkipBack size={18} />} onClick={() => jump(-1)} />
          <IconButton aria-label={playing ? t('Pause') : t('Play')} variant="secondary" icon={playing ? <Pause size={18} /> : <Play size={18} />} onClick={() => onPlaying(!playing)} />
          <IconButton aria-label={t('Next scene')} variant="ghost" icon={<SkipForward size={18} />} onClick={() => jump(1)} />
        </span>
        <input className="lf-mq-transport__scrub" type="range" min={0} max={last} value={f} aria-label={t('Position in the video')} onChange={(e) => onSeek(Number(e.currentTarget.value))} />
        {extra}
      </div>}
    </div>
  );
}
