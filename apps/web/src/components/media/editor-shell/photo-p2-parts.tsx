// 사진 템플릿 P2의 편집기 부분 (실물 창작자 · D17): Make it yours의 "Focus points"(Detail Reveal) / "Final Brick" 묶음 · 사진 한 장 고르기 · 영상 클립 고르기 · Words의 Credit line 칸.
// 편집은 모두 껍데기의 edit 하나 (되돌리기 한 단계 · 자동 저장) — 규칙은 media-scene/photo-p2의 순수 함수. 숫자는 media-physical-p2-config (TBD)
import { ArrowLeft, ArrowRight, Info, Minus, Plus, Trash2, Video } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent as RKeyboardEvent, type PointerEvent as RPointerEvent } from 'react';
import { Button, Dialog, IconButton, Input, SegmentedControl, Switch } from '@/ui';
import { AssetUploadButton } from '@/components/media/AssetUpload';
import { P2_CONFIG } from '@api/lib/media-physical-p2-config';
import {
  addDetailPoint, addPhotoAssets, detailRevealOf, finalBrickOf, finalClipFit, finalHoldMinS, focusNearEdge, focusWindow, moveDetailPoint, projectPhotoIds, removeDetailPoint, reorderDetailPoint, setDetailHold,
  setDetailLevel, setDetailPhoto, setFinalBrick, setPhotoCredit, speedUpToFit, photoCreditOf, techniqueOf, type FocusPoint, type FocusZoomLevel, type ProjectSnapshot,
} from '@api/lib/media-scene';
import { ShootTipsEntry } from '@/components/media/shoot/ShootEntries';
import { ChoosePhotosDialog, useRun } from './photo-parts';
import { CreditStarts } from './photo-p3-parts';
import { useShellContext, type Shell } from './useShell';
import '@/styles/media-physical-p2.css';

const urlOf = (files: Shell['files'], id: string | null | undefined) => (id ? files[id]?.url ?? null : null);
const one = (n: number) => (Math.round(n * 10) / 10).toFixed(1);
const SPEED_STEPS = P2_CONFIG.speed.quick;

/** 새 점을 둘 자리: 가운데 · 네 모서리 쪽 중 이미 있는 점에서 가장 먼 곳 */
function freeSpot(points: readonly FocusPoint[]): { x: number; y: number } {
  const grid = [{ x: 0.5, y: 0.5 }, { x: 0.25, y: 0.3 }, { x: 0.75, y: 0.3 }, { x: 0.25, y: 0.7 }, { x: 0.75, y: 0.7 }];
  const far = (c: { x: number; y: number }) => Math.min(...points.map((p) => Math.hypot(p.x - c.x, p.y - c.y)), 9);
  return grid.reduce((best, c) => (far(c) > far(best) ? c : best), grid[0]!);
}

/** 한 점의 장면에서 카메라가 머무는 첫 프레임 (그 점을 눌렀을 때 미리보기가 옮겨 갈 곳) */
const pointFrame = (index: number) => (x: ProjectSnapshot): number | null => {
  const d = detailRevealOf(x); const sc = d?.pointScenes[Math.max(0, Math.min((d?.pointScenes.length ?? 1) - 1, index))]; if (!sc) return null;
  return sc.startFrame + (sc.mediaMotion?.moveFrames ?? 0) + 1;
};

/** 사진 하나 고르기: 프로젝트의 사진 중에서 (Change photo) */
function PhotoPickDialog({ title, onClose, onPick, current }: { title: string; onClose: () => void; onPick: (assetId: string) => void; current: string | null }) {
  const { t, s, files } = useShellContext();
  const ids = projectPhotoIds(s);
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }} title={title} closeLabel={t('Close')} className="lf-p1-dialog">
      <ul className="lf-pc__grid" data-testid="p2-photo-list">
        {ids.map((id, i) => (
          <li key={id}>
            <button type="button" className="lf-pc__tile" aria-pressed={id === current} aria-label={t('Photo {n}', { n: i + 1 })} onClick={() => { onPick(id); onClose(); }}>
              {urlOf(files, id) ? <img src={urlOf(files, id)!} alt="" loading="lazy" /> : null}
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

/* ── Detail Reveal: Focus points 묶음 (B1 · B2 · BM1) */
export function FocusBody() {
  const sh = useShellContext(); const { t, s, files, play } = sh;
  const run = useRun(); const d = detailRevealOf(s);
  const [sel, setSel] = useState(0); const [change, setChange] = useState(false); const [add, setAdd] = useState(false);
  const [drag, setDrag] = useState<{ i: number; x: number; y: number } | null>(null);
  const [natural, setNatural] = useState<{ id: string; w: number; h: number } | null>(null);
  const wrap = useRef<HTMLDivElement>(null); const moved = useRef(false); const refocus = useRef<number | null>(null);
  const max = P2_CONFIG.focus.maxPoints; const points = d?.points ?? [];
  useEffect(() => { if (sel > points.length - 1) setSel(Math.max(0, points.length - 1)); }, [points.length, sel]);
  // ⌫로 점을 지운 뒤: 포커스가 사라진 핀 대신 선택된 핀으로 (핀이 없으면 Add point 단추로)
  useEffect(() => {
    const at = refocus.current; if (at === null) return; refocus.current = null;
    const pin = wrap.current?.querySelector<HTMLButtonElement>(`[data-testid="focus-pin-${Math.min(at, points.length - 1) + 1}"]`);
    (pin ?? document.querySelector<HTMLButtonElement>('[data-testid="focus-add-point"]'))?.focus();
  }, [points.length]);
  const photoId = d?.photoId ?? null; const url = urlOf(files, photoId);
  const f = photoId ? files[photoId] : null;
  const dims = f?.width && f.height ? { width: f.width, height: f.height } : natural && natural.id === photoId ? { width: natural.w, height: natural.h } : null;
  // 끌고 있는 핀은 놓을 때까지 화면에서만 (놓으면 편집 한 번 = 되돌리기 한 단계)
  const shown = useMemo(() => points.map((p, i) => (drag && drag.i === i ? { ...p, x: drag.x, y: drag.y } : p)), [points, drag]);
  if (!d) return null;
  const cur = shown[sel] ?? shown[0]!; const atMax = points.length >= max;
  const at = (e: { clientX: number; clientY: number }) => {
    const r = wrap.current!.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
  };
  const seekAfter = (i: number) => pointFrame(i);
  const edge = !drag && focusNearEdge(dims, s.aspect, cur);
  const win = focusWindow(dims, s.aspect, cur);
  const addAt = (x: number, y: number) => { if (atMax) return; run((v) => addDetailPoint(v, x, y), seekAfter(points.length)); setSel(points.length); };
  const key = (i: number) => (e: RKeyboardEvent<HTMLButtonElement>) => {
    const step = e.shiftKey ? P2_CONFIG.focus.keyStepBig : P2_CONFIG.focus.keyStep; const p = points[i]!;
    const dx = e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0; const dy = e.key === 'ArrowDown' ? step : e.key === 'ArrowUp' ? -step : 0;
    if (dx || dy) { e.preventDefault(); run((v) => moveDetailPoint(v, i, p.x + dx, p.y + dy), seekAfter(i), `focus-move:${i}`); return; }
    if ((e.key === 'Backspace' || e.key === 'Delete') && points.length > 1) { e.preventDefault(); run((v) => removeDetailPoint(v, i), seekAfter(Math.max(0, i - 1))); setSel(Math.max(0, i - 1)); refocus.current = Math.max(0, i - 1); }
  };
  const pinDown = (i: number) => (e: RPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation(); setSel(i); moved.current = false; const el = e.currentTarget; el.setPointerCapture(e.pointerId);
    const x0 = e.clientX, y0 = e.clientY;
    const move = (m: PointerEvent) => { if (!moved.current && Math.hypot(m.clientX - x0, m.clientY - y0) < 4) return; moved.current = true; setDrag({ i, ...at(m) }); };
    const up = (m: PointerEvent) => {
      el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
      if (moved.current) { const p = at(m); setDrag(null); run((v) => moveDetailPoint(v, i, p.x, p.y), seekAfter(i)); } else play.seek(pointFrame(i)(s) ?? play.frame);
    };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  };
  const zoomName = (l: FocusZoomLevel) => (l === 'close' ? t.ctx('Close', 'zoom') : t('Closer'));
  return (
    <div className="lf-p1 lf-p2" data-testid="focus-body">
      <div className="lf-p1-head"><span className="lf-mi-label">{t('Where to look closer')}</span>
        <span className="lf-p1-acts--howto">
          <ShootTipsEntry slug="detail-reveal" variant="head" />
          <Button size="md" variant="ghost" onClick={() => setChange(true)} disabled={!projectPhotoIds(s).length} data-testid="focus-change-photo">{t('Change photo')}</Button>
        </span></div>
      <ShootTipsEntry slug="detail-reveal" variant="row" />
      {url ? (
        <div className="lf-p2-canvas" data-testid="focus-canvas">
          <div ref={wrap} className="lf-p2-photo">
            <img src={url} alt="" draggable={false} onLoad={(e) => setNatural({ id: photoId!, w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
              onPointerDown={(e) => { e.preventDefault(); const p0 = { x: e.clientX, y: e.clientY }; const up = (u: PointerEvent) => { removeEventListener('pointerup', up); if (Math.hypot(u.clientX - p0.x, u.clientY - p0.y) < 4) { const p = at(u); addAt(p.x, p.y); } }; addEventListener('pointerup', up); }} />
            <span className="lf-p2-mask" aria-hidden><span className="lf-p2-win" data-testid="focus-window" style={{ left: `${win.x * 100}%`, top: `${win.y * 100}%`, width: `${win.w * 100}%`, height: `${win.h * 100}%` }} /></span>
            {shown.map((p, i) => (
              <button key={i} type="button" className="lf-p2-pin" data-selected={i === sel || undefined} data-testid={`focus-pin-${i + 1}`}
                style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}
                aria-label={t('Point {n} of {total}, {zoom}. Arrow keys move it.', { n: i + 1, total: points.length, zoom: zoomName(p.level) })}
                onPointerDown={pinDown(i)} onKeyDown={key(i)} onFocus={() => setSel(i)}><span aria-hidden>{i + 1}</span></button>
            ))}
          </div>
        </div>
      ) : (
        <div className="lf-p2-empty" data-testid="focus-empty">
          <b>{t('No photos yet')}</b><span className="lf-caption">{t('Add a photo to pick where to look closer.')}</span>
          <Button size="md" variant="secondary" onClick={() => setAdd(true)} data-testid="focus-add-photo">{t('Add a photo')}</Button>
        </div>
      )}
      <span className="lf-caption">{t('Tap the photo to place a point. Drag a pin to move it.')}</span>
      <div className="lf-p1-head">
        <span className="lf-mi-label" data-testid="focus-count">{t('Points · {n} of {max}', { n: points.length, max })}</span>
        <Button size="md" variant="secondary" leadingIcon={<Plus size={16} />} disabled={atMax || !url} onClick={() => { const p = freeSpot(points); addAt(p.x, p.y); }} data-testid="focus-add-point">{t('Add point')}</Button>
      </div>
      {atMax && <p className="lf-caption" data-testid="focus-max">{t('{max} points is the most. Remove one to add another.', { max })}</p>}
      <div className="lf-p1-sel" data-testid="focus-selected">
        <b className="lf-clamp1">{t('Point {n}', { n: sel + 1 })}</b>
        <span className="lf-p1-acts">
          <IconButton size="lg" variant="secondary" aria-label={t('Move earlier')} icon={<ArrowLeft size={16} />} disabled={sel <= 0} data-testid="focus-earlier"
            onClick={() => { run((v) => reorderDetailPoint(v, sel, sel - 1), seekAfter(sel - 1)); setSel(sel - 1); }} />
          <IconButton size="lg" variant="secondary" aria-label={t('Move later')} icon={<ArrowRight size={16} />} disabled={sel >= points.length - 1} data-testid="focus-later"
            onClick={() => { run((v) => reorderDetailPoint(v, sel, sel + 1), seekAfter(sel + 1)); setSel(sel + 1); }} />
          <IconButton size="lg" variant="secondary" aria-label={t('Remove point')} icon={<Trash2 size={16} />} disabled={points.length <= 1} data-testid="focus-remove"
            onClick={() => { run((v) => removeDetailPoint(v, sel), seekAfter(Math.max(0, sel - 1))); setSel(Math.max(0, sel - 1)); }} />
        </span>
      </div>
      {edge && <p className="lf-caption lf-mi-note" data-testid="focus-edge"><Info size={16} aria-hidden />{t('This spot is near the edge, so the view stays inside the photo.')}</p>}
      <div className="lf-p1-sec">
        <span className="lf-mi-label">{t('Zoom level')}</span>
        <SegmentedControl<FocusZoomLevel> aria-label={t('Zoom level')} size="md" fullWidth value={cur.level}
          options={[{ value: 'close', label: t.ctx('Close', 'zoom') }, { value: 'closer', label: t('Closer') }]}
          onValueChange={(v) => { if (v !== cur.level) run((x) => setDetailLevel(x, sel, v), seekAfter(sel)); }} />
      </div>
      <Stepper label={t('Hold time')} value={d.holdS} min={P2_CONFIG.focus.hold.minS} max={P2_CONFIG.focus.hold.maxS} step={P2_CONFIG.focus.hold.stepS} testId="focus-hold"
        note={t('Each point stays this long once the camera arrives.')} onChange={(v) => run((x) => setDetailHold(x, v), seekAfter(sel))} />
      {change && <PhotoPickDialog title={t('Change photo')} current={photoId} onClose={() => setChange(false)} onPick={(id) => run((x) => setDetailPhoto(x, id), seekAfter(sel))} />}
      {add && <ChoosePhotosDialog onClose={() => setAdd(false)} current={[]} onDone={(next, fresh) => {
        const last = next[next.length - 1]; if (!last) return;
        run((x) => { const a = addPhotoAssets(x, fresh); return a.ok ? setDetailPhoto(a.snapshot, last) : a; }, seekAfter(0));
      }} />}
    </div>
  );
}

/** 값 − + 한 줄 (Hold time): 줄 44 · 단추 44×44 · 값 칸 56 */
function Stepper({ label, value, min, max, step, note, testId, onChange }: { label: string; value: number; min: number; max: number; step: number; note: string; testId: string; onChange: (v: number) => void }) {
  const { t } = useShellContext();
  const set = (v: number) => onChange(Math.min(max, Math.max(min, Math.round(v / step) * step)));
  return (
    <div className="lf-p1-sec" data-testid={testId}>
      <span className="lf-p2-stepper">
        <span className="lf-mi-label">{label}</span>
        <span className="lf-p2-stepper__ctl" role="group" aria-label={label}>
          <IconButton size="lg" variant="secondary" aria-label={t('Shorter')} icon={<Minus size={16} />} disabled={value <= min} onClick={() => set(value - step)} data-testid={`${testId}-minus`} />
          <output className="lf-p2-stepper__val" data-testid={`${testId}-value`}>{t('{n} s', { n: one(value) })}</output>
          <IconButton size="lg" variant="secondary" aria-label={t('Longer')} icon={<Plus size={16} />} disabled={value >= max} onClick={() => set(value + step)} data-testid={`${testId}-plus`} />
        </span>
      </span>
      <span className="lf-caption">{note}</span>
    </div>
  );
}

/** 영상 클립 고르기: 프로젝트의 영상 중에서 또는 새로 올리기 (Add a video · Change) */
function ClipPickDialog({ onClose, onPick, current }: { onClose: () => void; onPick: (id: string, seconds: number | null) => void; current: string | null }) {
  const { t, p, files, s } = useShellContext();
  const videos = Object.entries(files).filter(([, f]) => f.kind === 'video' && f.url).map(([id, f]) => ({ id, f }));
  const inProject = videos.filter((v) => s.assets.some((a) => a.id === v.id));
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }} title={t('Video clip')} closeLabel={t('Close')} className="lf-p1-dialog">
      {inProject.length > 0 && <ul className="lf-pc__grid" data-testid="p2-clip-list">
        {inProject.map(({ id, f }) => (
          <li key={id}>
            <button type="button" className="lf-pc__tile" aria-pressed={id === current} aria-label={f.name} onClick={() => { onPick(id, f.durationS ?? null); onClose(); }}>
              {f.poster ? <img src={f.poster} alt="" loading="lazy" /> : <Video size={20} aria-hidden />}
              {f.durationS ? <span className="lf-pc__date">{t('{n} s', { n: Math.round(f.durationS) })}</span> : null}
            </button>
          </li>
        ))}
      </ul>}
      <AssetUploadButton projectId={p.id} label={t('Add a video')} only="video" size="md" icon={<Video size={16} />} testId="p2-upload-clip"
        onAdded={(added) => { const a = added.find((x) => x.kind === 'video'); if (a) { onPick(a.id, null); onClose(); } }} />
    </Dialog>
  );
}

/* ── Final Brick 묶음 (C1 · C3 · CM1) */
export function FinalBrickBody() {
  const sh = useShellContext(); const { t, s, files } = sh;
  const run = useRun(); const [pick, setPick] = useState(false);
  const fb = finalBrickOf(s);
  const clipFile = fb?.clipId ? files[fb.clipId] : null; const srcS = clipFile?.durationS ?? null;
  // 새로 올린 영상은 원본 길이를 올리고 난 뒤에 안다 — 알게 되면 한 번 맞춘다
  const synced = useRef<string | null>(null);
  useEffect(() => {
    if (!fb?.clipId || !srcS || synced.current === `${fb.clipId}:${srcS}`) return;
    synced.current = `${fb.clipId}:${srcS}`;
    if (fb.clipScenes[0]?.mediaClip?.outFrame == null && !fb.ramp) run((x) => setFinalBrick(x, { clipSeconds: srcS }));
  }, [fb?.clipId, srcS]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!fb) return null;
  const clipFrame = (x: ProjectSnapshot) => finalBrickOf(x)?.clipScenes[0]?.startFrame ?? null;
  const fit = finalClipFit(s, srcS);
  const rate = fb.rate; const exact = SPEED_STEPS.includes(rate);
  const total = s.durationFrames / s.fps; const sceneS = fb.clipScenes.reduce((n, x) => n + x.durationFrames, 0) / s.fps;
  const trimmedS = srcS ? ((fb.outFrame ?? srcS * s.fps) - fb.inFrame) / s.fps : null;
  const canRamp = !!fb.clipId && rate >= P2_CONFIG.speed.ramp.minRate && !!trimmedS && trimmedS >= P2_CONFIG.speed.ramp.minClipS;
  const slowMotion = !!fb.clipId && rate < P2_CONFIG.speed.choppyBelow;
  const apply = (patch: Parameters<typeof setFinalBrick>[1]) => run((x) => setFinalBrick(x, { clipSeconds: srcS, ...patch }), clipFrame);
  return (
    <div className="lf-p1 lf-p2" data-testid="final-body">
      <div className="lf-p1-sec">
        <span className="lf-p1-head"><span className="lf-mi-label">{t('Video clip')}</span><span className="lf-p1-acts--howto"><span className="lf-caption">{t('Optional')}</span><ShootTipsEntry slug="final-brick" variant="head" /></span></span>
        <ShootTipsEntry slug="final-brick" variant="row" />
        {fb.clipId ? (
          <div className="lf-p2-clip" data-testid="final-clip">
            <span className="lf-p2-clip__shot">{clipFile?.poster ? <img src={clipFile.poster} alt="" /> : <Video size={20} aria-hidden />}</span>
            <span className="lf-stack" style={{ gap: 0, minWidth: 0, flex: 1 }}>
              <b className="lf-clamp1">{clipFile?.name ?? t('Video clip')}</b>
              {srcS ? <span className="lf-caption">{t('{n} s', { n: Math.round(srcS * 10) / 10 })}</span> : null}
            </span>
            <Button size="md" variant="ghost" onClick={() => setPick(true)} data-testid="final-change-clip">{t('Change')}</Button>
          </div>
        ) : (
          <div className="lf-p2-empty" data-testid="final-no-clip">
            <span className="lf-caption">{t('A clip of the last brick going on.')}</span>
            <Button size="md" variant="secondary" leadingIcon={<Video size={16} />} onClick={() => setPick(true)} data-testid="final-add-clip">{t('Add a video')}</Button>
          </div>
        )}
      </div>
      {fb.clipId && (
        <>
          <div className="lf-p1-sec">
            <span className="lf-mi-label" id="p2-speed">{t('Speed')}</span>
            <SegmentedControl<string> aria-label={t('Speed')} size="md" fullWidth value={exact ? String(rate) : ''}
              options={SPEED_STEPS.map((n) => ({ value: String(n), label: t('{n}×', { n }) }))}
              onValueChange={(v) => { const n = Number(v); if (n !== rate) apply({ rate: n }); }} />
            {srcS ? <span className="lf-caption" data-testid="final-plays">{t('Plays {clip} s of video in {scene} s.', { clip: Math.round((trimmedS ?? srcS) * 10) / 10, scene: Math.round(sceneS * 10) / 10 })}</span> : null}
            {slowMotion && <span className="lf-caption" data-testid="final-choppy">{t('Slow motion can look choppy.')}</span>}
          </div>
          {fit && !fit.fits && (
            <div className="lf-p2-warn" data-testid="final-toolong">
              <p className="lf-caption lf-mi-note" data-warn><Info size={16} aria-hidden />{t('The clip is {clip} s, and only {fit} s fit. The last {cut} s are cut.', { clip: Math.round(fit.playS), fit: Math.round(fit.roomS * 10) / 10, cut: Math.round(fit.cutS) })}</p>
              <Button size="md" variant="secondary" onClick={() => run((x) => speedUpToFit(x, srcS), clipFrame)} data-testid="final-speed-up">{t('Speed up to fit')}</Button>
            </div>
          )}
          {(canRamp || fb.ramp) && (
            <div className="lf-p1-sw">
              <Switch label={t('Slow down for the last brick')} checked={fb.ramp} data-testid="final-ramp" onChange={(e) => { const on = e.currentTarget.checked; apply({ ramp: on }); }} />
              <span className="lf-caption">{t('The last {s} s play at normal speed.', { s: P2_CONFIG.speed.ramp.lastS })}</span>
            </div>
          )}
          <div className="lf-p1-sw">
            <Switch label={t('Keep sound')} checked={!fb.muted} disabled={rate !== 1} data-testid="final-sound" onChange={(e) => { const keep = e.currentTarget.checked; apply({ muted: !keep }); }} />
            <span className="lf-caption" data-testid="final-sound-note">{rate !== 1 ? t('Sound is muted when the video is sped up or slowed down.') : fb.muted ? t('The clip is muted, so your music plays alone.') : t('The clip’s sound plays with your music.')}</span>
          </div>
        </>
      )}
      <Stepper label={t('Hold time')} value={fb.holdS} min={finalHoldMinS(s)} max={P2_CONFIG.finalBrick.hold.maxS} step={P2_CONFIG.finalBrick.hold.stepS} testId="final-hold"
        note={t('How long the finished piece stays on screen.')} onChange={(v) => run((x) => setFinalBrick(x, { holdS: v, clipSeconds: srcS }), (x) => finalBrickOf(x)?.final.startFrame ?? null)} />
      <span className="lf-visually-hidden" data-testid="final-total">{one(total)}</span>
      {pick && <ClipPickDialog current={fb.clipId} onClose={() => setPick(false)} onPick={(id, secs) => run((x) => {
        const base = x.assets.some((a) => a.id === id) ? x : { ...x, assets: [...x.assets, { id, kind: 'video' as const }] };
        return setFinalBrick(base, { clip: id, clipSeconds: secs });
      }, clipFrame)} />}
    </div>
  );
}

/** Final Brick의 Last bricks · Final에 쓰는 사진을 바꾸는 입구 (위 카드의 Change) — 사진 고르기 대화 상자 */
export function FinalPhotosDialog({ onClose }: { onClose: () => void }) {
  const { s } = useShellContext(); const run = useRun(); const fb = finalBrickOf(s);
  const current = fb ? [...fb.brickPhotos, ...(fb.finalPhoto ? [fb.finalPhoto] : [])] : [];
  return <ChoosePhotosDialog onClose={onClose} current={current} onDone={(next, fresh) => run((x) => { const a = addPhotoAssets(x, fresh); return a.ok ? setFinalBrick(a.snapshot, { photos: next }) : a; })} />;
}

/** Words 묶음의 Credit line (모든 사진 템플릿): 마지막 장면 위 한 줄 — 비우면 줄을 뺀다. 라이선스를 대신하지 않는다고 말한다 */
export function CreditLine() {
  const { t, s, edit } = useShellContext();
  const text = photoCreditOf(s); const technique = !!techniqueOf(s);
  return (
    <div className="lf-mi-words__field" data-testid="mi-credit">
      <span className="lf-mi-label" id="mi-credit-label">{t('Credit line')}</span>
      <Input aria-labelledby="mi-credit-label" value={text} size="md" placeholder={t('Credit: …')} data-testid="mi-credit-input"
        onChange={(e) => { const v = e.currentTarget.value; edit((x) => setPhotoCredit(x, v), 'photo-credit', v.trim() ? (c) => c.id === 'text-credit-1' : undefined); }} />
      {technique && <CreditStarts text={text} set={(v) => edit((x) => setPhotoCredit(x, v), 'photo-credit', (c) => c.id === 'text-credit-1')} />}
      <span className="lf-caption">{technique ? t('A small line under the title. Tap a start to add it. It doesn’t replace a license.') : t('A small line under the title. Say who designed the build. It doesn’t replace a license.')}</span>
    </div>
  );
}
