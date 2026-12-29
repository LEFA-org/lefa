// 사진 편집 (PRD v3.1 R03 · 승인 시안 09 · 10 · M07): 미리보기 아래의 "사진 편집" 단추와 전체 화면 편집(자르기 · 확대 · 밝기 · 원본 비교 · 처음으로 · 잘림/흐려짐 안내).
// 원본 파일은 그대로 두고 설정만 저장한다. 계산은 모두 @api/lib/media-scene/photo-edit, 그리기는 내보내기와 같은 evaluate() · drawMedia
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Crop, Eye, Redo2, RefreshCw, TriangleAlert, Undo2, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Alert, Button, IconButton, SegmentedControl } from 'ultima-ds';
import { useT } from '@/lib/i18n';
import { drawMedia } from '@/lib/media/draw-media';
import { retouchCanvas } from '@/lib/media/retouch-paint';
import { setAspect } from '@api/lib/media-quick';
import { evaluate, MEDIA_ASPECTS, sortedScenes, type Box, type MediaAspect, type ProjectSnapshot } from '@api/lib/media-scene';
import { cropState, moveCrop, originalShape, photoDimsOf, photoEditOf, photoLight, photoWarnings, refitCrop, resetPhoto, setPhotoEdit, showWholePhoto, zoomCrop, zoomOutPhoto, type PhotoDims } from '@api/lib/media-scene/photo-edit';
import { PHOTO_EDIT_CONFIG as C } from '@api/lib/media-photo-edit-config';
import { sequencePick } from '@api/lib/media-scene/photo-sequence';
import { SaveAction, SaveBadge } from './TopBar';
import type { Shell } from './useShell';
import '@/styles/media-photo-edit.css';

export const photoDimsFrom = (files: Record<string, { kind: string; width?: number | null; height?: number | null }>): PhotoDims =>
  photoDimsOf(Object.entries(files).map(([id, f]) => ({ id, ...f })));

type Target = { sceneId: string; assetId: string; url: string };
/** 지금 프레임에 보이는 사진 (영상 · 3D 장면이면 null) */
function currentPhoto(sh: Shell): Target | null {
  const { s, play } = sh; const scenes = sortedScenes(s.scenes);
  const sc = scenes.find((x) => play.frame >= x.startFrame && play.frame < x.startFrame + x.durationFrames) ?? scenes[0];
  if (!sc || sc.kind !== 'media') return null;
  const assetId = sc.mediaSequence ? sequencePick(sc, play.frame - sc.startFrame, s.fps).assetId : sc.assetRefs[0] ?? null;
  const file = assetId ? sh.files[assetId] : null;
  return assetId && file?.kind === 'image' && file.url ? { sceneId: sc.id, assetId, url: file.url } : null;
}

export function PhotoTools({ sh }: { sh: Shell }) {
  const { t, s } = sh;
  const [open, setOpen] = useState<Target | null>(null);
  const photo = currentPhoto(sh);
  const known = useMemo(() => photoDimsFrom(sh.files), [sh.files]);
  const warnings = useMemo(() => photoWarnings(s, known), [s, known]);
  const here = photo ? warnings.find((w) => w.sceneId === photo.sceneId && w.assetId === photo.assetId) : undefined;
  if (!photo && !open) return null;
  return (
    <div className="lf-pe-bar" data-testid="photo-tools">
      {photo && <Button variant="secondary" size="lg" leadingIcon={<Crop size={16} />} onClick={() => setOpen(photo)} data-testid="photo-edit-open">{t('Edit photo')}</Button>}
      {here && <p className="lf-pe-note" role="status" data-testid="photo-warning"><TriangleAlert size={16} aria-hidden />{here.kind === 'blurry' ? t('It may look blurry if you save it like this') : t('Part of the photo is cut off')}</p>}
      {open && <PhotoEditScreen sh={sh} target={open} known={known} onClose={() => setOpen(null)} />}
    </div>
  );
}

const STEP = 0.02;

function PhotoEditScreen({ sh, target, known, onClose }: { sh: Shell; target: Target; known: PhotoDims; onClose: () => void }) {
  const { t, s, p, ed, edit } = sh;
  const { sceneId, assetId, url } = target;
  const dialog = useRef<HTMLDialogElement>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [failed, setFailed] = useState(false);
  const [compare, setCompare] = useState(false);
  // layout 효과: DOM에서 빠지기 전에 닫아야 초점이 연 단추로 돌아간다
  useLayoutEffect(() => { const d = dialog.current; if (d && !d.open) d.showModal(); return () => d?.close(); }, []);
  useEffect(() => { const el = new Image(); el.onload = () => setImg(el); el.onerror = () => setFailed(true); el.src = url; return () => { el.onload = null; el.onerror = null; }; }, [url]);

  // 화면에 보이는 크기(방향을 바로 세운 것)를 먼저 — 저장된 크기가 없으면 불러온 뒤에 안다
  const photos = useMemo(() => (img ? { ...known, [assetId]: { width: img.naturalWidth, height: img.naturalHeight } } : known), [known, img, assetId]);
  const dims = photos[assetId];
  const state = useMemo(() => cropState(s, sceneId, assetId, photos), [s, sceneId, assetId, photos]);
  const current = photoEditOf(s, assetId);
  const photoRatio = dims ? dims.width / dims.height : 1;
  const bright = Math.round(((current?.brightness ?? 0) / C.brightness.max) * 100);
  const brightText = `${bright > 0 ? '+' : ''}${bright}`;

  const op = (f: (x: ProjectSnapshot) => ProjectSnapshot, key?: string) => edit((x) => ({ ok: true, snapshot: f(x) }), key);
  const setCrop = (crop: Box, key = 'photo-crop') => op((x) => setPhotoEdit(x, assetId, { crop }), key);
  const move = (dx: number, dy: number) => { if (state) setCrop(moveCrop(state.shown, dx, dy)); };
  const zoomTo = (zoom: number, shown = state!.shown) => setCrop(zoomCrop(photoRatio, (shown.w / shown.h) * photoRatio, zoom, { x: shown.x + shown.w / 2, y: shown.y + shown.h / 2 }), 'photo-zoom');
  const chooseAspect = (a: MediaAspect) => edit((x) => { const r = setAspect(x, a); return r.ok ? { ok: true, snapshot: refitCrop(r.snapshot, sceneId, assetId, photos) } : r; });
  const chooseChip = (v: string) => (v === 'original' ? op((x) => originalShape(x, sceneId, assetId)) : chooseAspect(v as MediaAspect));
  const reset = () => { setCompare(false); op((x) => resetPhoto(x, assetId, sceneId)); };

  const onKey = (e: KeyboardEvent<HTMLDialogElement>) => {
    e.stopPropagation(); // 편집기의 단축키(방향키 · Space · Delete)가 뒤에서 움직이지 않게
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) ed.redo(); else ed.undo(); return; }
    const d = ({ ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0], ArrowUp: [0, -STEP], ArrowDown: [0, STEP] } as Record<string, [number, number]>)[e.key];
    if (d && !compare && !(e.target instanceof HTMLInputElement)) { e.preventDefault(); move(d[0], d[1]); }
  };

  const size = state?.out;
  const arrows = [
    { id: 'left', label: t('Move left'), icon: <ArrowLeft size={18} />, d: [-STEP, 0] as const },
    { id: 'right', label: t('Move right'), icon: <ArrowRight size={18} />, d: [STEP, 0] as const },
    { id: 'up', label: t('Move up'), icon: <ArrowUp size={18} />, d: [0, -STEP] as const },
    { id: 'down', label: t('Move down'), icon: <ArrowDown size={18} />, d: [0, STEP] as const },
  ];

  return (
    <dialog ref={dialog} className="lf-pe" aria-labelledby="pe-title" onKeyDown={onKey} onCancel={(e) => { e.preventDefault(); onClose(); }} data-testid="photo-edit">
      <header className="lf-pe-top">
        <IconButton variant="ghost" size="lg" aria-label={t('Back')} icon={<ArrowLeft size={18} />} onClick={onClose} />
        <h2 id="pe-title"><span className="lf-pe-top__lab">{t('Media Lab')} / </span>{p.title}</h2>
        {size && <span className="lf-pe-chip">{p.kind === 'image' ? 'JPG · ' : ''}{size.width}×{size.height}</span>}
        <span className="lf-pe-top__end">
          <span className="lf-mle-savebox"><SaveBadge state={ed.state} savedAt={ed.savedAt} t={t} /><SaveAction sh={sh} /></span>
          <IconButton variant="ghost" size="lg" aria-label={t('Undo')} icon={<Undo2 size={18} />} onClick={ed.undo} disabled={!ed.canUndo} />
          <IconButton variant="ghost" size="lg" aria-label={t('Redo')} icon={<Redo2 size={18} />} onClick={ed.redo} disabled={!ed.canRedo} />
          <Button variant="primary" size="lg" onClick={onClose} data-testid="photo-edit-done">{t('Done')}</Button>
        </span>
      </header>

      <div className="lf-pe-body">
        <div className="lf-pe-main">
          {compare && state && img ? (
            <CompareView sh={sh} url={url} img={img} sceneId={sceneId} ratio={state.frameRatio} brightText={bright ? brightText : null} onEnd={() => setCompare(false)} />
          ) : <>
            {state?.lost && (
              <Alert tone="warning" data-testid="photo-alert-sides" title={state.lost.side === 'sides' ? t('The sides of the photo are cut off') : t('The top and bottom of the photo are cut off')}
                actions={<Button variant="secondary" size="lg" onClick={() => chooseAspect(state.lost!.suggest)} data-testid="photo-alert-ratio">{t('Switch to {ratio}', { ratio: state.lost.suggest })}</Button>}>
                {t('Cropping to {ratio} leaves part of the photo out. Move the frame or pick {other}.', { ratio: s.aspect, other: state.lost.suggest })}
              </Alert>
            )}
            {state?.warnings.map((w) => w.kind === 'blurry' ? (
              <Alert key={w.kind} tone="warning" data-testid="photo-alert-blurry" title={t('It may look blurry if you save it like this')}
                {...(w.fixable ? { actions: <Button variant="secondary" size="lg" onClick={() => op((x) => zoomOutPhoto(x, sceneId, assetId, photos))} data-testid="photo-alert-shrink">{t('Zoom less')}</Button> } : {})}>
                {t('Only {w}×{h} px of the original is used, but it saves at {ow}×{oh}.', { w: String(state.used.width), h: String(state.used.height), ow: String(state.out.width), oh: String(state.out.height) })}
                {!w.fixable && ` ${t('Use a larger photo.')}`}
              </Alert>
            ) : (
              <Alert key={w.kind} tone="warning" data-testid={`photo-alert-${w.kind}`} title={w.kind === 'cut' ? t('Part of the area you picked is cut off') : t('The close-up point is outside your crop')}
                {...(w.kind === 'cut' ? { actions: <Button variant="secondary" size="lg" onClick={() => op((x) => showWholePhoto(x, sceneId))}>{t('Show the whole area')}</Button> } : {})}>
                {w.kind === 'cut' ? t('Move the frame, pick this shape again, or show the whole area.') : t('Widen the frame, or move the close-up point.')}
              </Alert>
            ))}
            <div className="lf-pe-stage">
              {state && !failed ? <CropStage url={url} ratio={photoRatio} shown={state.shown} brightness={current?.brightness} zoom={state.zoom} onMove={setCrop} onZoom={zoomTo} />
                : <p className="lf-pe-note" role="status">{failed ? t('Couldn’t load this photo.') : t('Loading…')}</p>}
            </div>
            <p className="lf-caption lf-pe-hint">{t('Drag the frame, or move it with the arrow buttons and the arrow keys.')}</p>
          </>}
        </div>

        <aside className="lf-pe-side" aria-label={t('Crop')}>
          <h3>{t('Crop')}</h3>
          <SegmentedControl<string> aria-label={t('Crop shape')} fullWidth value={state?.chip ?? ''} onValueChange={chooseChip}
            options={[{ value: 'original', label: t('Original') }, ...(['4:5', '1:1', '9:16', '16:9'] as const).filter((a) => MEDIA_ASPECTS.includes(a)).map((a) => ({ value: a, label: a }))]} />
          <div className="lf-pe-arrows">
            <span>{t('Move the frame')}</span>
            <span>{arrows.map((a) => <IconButton key={a.id} variant="secondary" size="lg" aria-label={a.label} icon={a.icon} disabled={!state || compare} onClick={() => move(a.d[0], a.d[1])} data-testid={`photo-move-${a.id}`} />)}</span>
          </div>
          <Range id="zoom" label={t('Zoom')} min={10} max={Math.round((state?.maxZoom ?? 1) * 10)} value={Math.round((state?.zoom ?? 1) * 10)} text={t('{n}×', { n: (state?.zoom ?? 1).toFixed(1) })} disabled={!state || compare} onChange={(v) => zoomTo(v / 10)} />
          <Range id="brightness" label={t('Brightness')} min={-100} max={100} value={bright} text={brightText} disabled={compare}
            onChange={(v) => op((x) => setPhotoEdit(x, assetId, { brightness: (v / 100) * C.brightness.max }), 'photo-brightness')} />
          <div className="lf-pe-acts">
            <Button variant="secondary" size="lg" fullWidth leadingIcon={<Eye size={16} />} aria-pressed={compare} disabled={!state || !img} onClick={() => setCompare((v) => !v)} data-testid="photo-compare">
              {compare ? t('Comparing · tap to stop') : t('Compare with original')}
            </Button>
            <Button variant="ghost" size="lg" fullWidth leadingIcon={<RefreshCw size={16} />} onClick={reset} data-testid="photo-reset">{t('Reset the photo')}</Button>
          </div>
          <p className="lf-caption">{t('Crop and brightness are saved as settings. Your original photo stays as it is.')}</p>
        </aside>
      </div>
    </dialog>
  );
}

function Range({ id, label, value, min, max, text, disabled, onChange }: { id: string; label: string; value: number; min: number; max: number; text: string; disabled: boolean; onChange: (v: number) => void }) {
  return (
    <div className="lf-pe-range">
      <span><label htmlFor={`pe-${id}`}>{label}</label><output htmlFor={`pe-${id}`}>{text}</output></span>
      <input id={`pe-${id}`} type="range" min={min} max={max} step={1} value={value} disabled={disabled} aria-valuetext={text} data-testid={`photo-${id}`} onChange={(e) => onChange(Number(e.currentTarget.value))} />
    </div>
  );
}

const CORNERS = ['tl', 'tr', 'bl', 'br'] as const;
/** 사진 전체 위의 자르기 틀: 안을 끌면 옮기고, 모서리를 끌면 가운데를 지키며 크기를 바꾼다 (키보드는 방향키 · 확대 슬라이더) */
function CropStage({ url, ratio, shown, zoom, brightness, onMove, onZoom }: { url: string; ratio: number; shown: Box; zoom: number; brightness: number | undefined; onMove: (b: Box) => void; onZoom: (z: number, from: Box) => void }) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; box: Box; zoom: number; corner: boolean } | null>(null);
  const light = photoLight(brightness);
  const at = (e: PointerEvent) => { const r = ref.current!.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }; };
  const down = (e: PointerEvent) => {
    const corner = (e.target as HTMLElement).dataset.corner !== undefined;
    if (!corner && !(e.target as HTMLElement).dataset.frame) return;
    e.preventDefault(); ref.current!.setPointerCapture(e.pointerId);
    drag.current = { ...at(e), box: shown, zoom, corner };
  };
  const moveTo = (e: PointerEvent) => {
    const d = drag.current; if (!d) return; const q = at(e);
    if (!d.corner) { onMove(moveCrop(d.box, q.x - d.x, q.y - d.y)); return; }
    const cx = d.box.x + d.box.w / 2, cy = d.box.y + d.box.h / 2;
    const k = Math.max(Math.abs(q.x - cx) / (d.box.w / 2), Math.abs(q.y - cy) / (d.box.h / 2));
    onZoom(d.zoom / Math.max(0.05, k), d.box);
  };
  const up = () => { drag.current = null; };
  return (
    <div ref={ref} className="lf-pe-photo" style={{ width: `min(100%, calc(var(--pe-h) * ${ratio}))` }} onPointerDown={down} onPointerMove={moveTo} onPointerUp={up} onPointerCancel={up}>
      <img src={url} alt="" draggable={false} />
      {light && <span aria-hidden className="lf-pe-light" style={{ background: light.color, mixBlendMode: light.blend }} />}
      <div className="lf-pe-frame" tabIndex={0} role="group" data-frame="1" data-testid="photo-crop-box" aria-label={t('Crop frame')} style={{ left: `${shown.x * 100}%`, top: `${shown.y * 100}%`, width: `${shown.w * 100}%`, height: `${shown.h * 100}%` }}>
        {CORNERS.map((c) => <span key={c} aria-hidden data-corner={c} />)}
      </div>
    </div>
  );
}

/** 원본 비교 (시안 10): 왼쪽 = 원본 전체, 오른쪽 = 내보내기와 같은 함수로 그린 편집한 모습 */
function CompareView({ sh, url, img, sceneId, ratio, brightText, onEnd }: { sh: Shell; url: string; img: HTMLImageElement; sceneId: string; ratio: number; brightText: string | null; onEnd: () => void }) {
  const { t, s } = sh;
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = canvas.current; const sc = s.scenes.find((x) => x.id === sceneId); if (!c || !sc) return;
    const fs = evaluate(s, sc.startFrame); const media = fs?.media; if (!media) return;
    const size = { width: Math.round(ratio >= 1 ? 1080 : 1080 * ratio), height: Math.round(ratio >= 1 ? 1080 / ratio : 1080) };
    c.width = size.width; c.height = size.height;
    const x = c.getContext('2d', { willReadFrequently: true })!;
    x.clearRect(0, 0, size.width, size.height);
    const { box: _box, ...inFrame } = media; void _box; // 칸만 크게 보여 준다
    drawMedia(x, img, { width: img.naturalWidth, height: img.naturalHeight }, inFrame, size);
    if (fs.retouch) retouchCanvas(x, size, fs.retouch);
  }, [s, sceneId, img, ratio]);
  return (
    <div className="lf-pe-compare" data-testid="photo-compare-view">
      <div className="lf-pe-compare__head">
        <h3>{t('Comparing with the original')}</h3>
        <Button variant="secondary" size="lg" leadingIcon={<X size={16} />} onClick={onEnd} data-testid="photo-compare-end">{t('Stop comparing')}</Button>
      </div>
      <div className="lf-pe-compare__panes">
        <figure><div style={{ aspectRatio: String(ratio) }}><img src={url} alt={t('Original')} /></div><figcaption>{t('Original')}</figcaption></figure>
        <figure><div style={{ aspectRatio: String(ratio) }}><canvas ref={canvas} role="img" aria-label={t('Edited')} /></div><figcaption>{brightText ? t('Edited · brightness {n}', { n: brightText }) : t('Edited')}</figcaption></figure>
      </div>
      <Alert tone="info" title={t('Your original file doesn’t change')}>{t('You can start again any time with “Reset the photo”.')}</Alert>
    </div>
  );
}
