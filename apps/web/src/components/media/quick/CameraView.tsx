// Quick "Camera" (편집기 D10 · CAM01~07 데스크톱, CAMM01~04 폰): "Camera path"(D9)를 바꾼다.
//  - CameraPanel: Make it yours › Details 안. 컷 그림 줄 → "Cut 3 · Lorry · 3 s" → 시작 · 끝 시점 그림(Auto · Custom 배지) → 안내 한 줄 → Reset to auto · Open in Fine-tune
//  - CameraEditor: 시점 편집 (오른쪽 칸 전체 — ‹ 뒤로 + Done, 폰은 미리보기 아래 시트). Start · End 탭 · 모델 크기 · 디테일 · 방향 · 높이 · 거리
//  - CameraStage: 미리보기 위 — 편집 중이면 도구 줄 · 거리 눈금 · 회전 링 · 숫자 칩 · 끌기(돌리기 · 옮기기 · 확대), 아니면 "Camera: Auto" 칩과 "끌어서 정하기" 안내 (데스크톱은 끌면 편집 시작)
// 편집은 모두 자동 저장 (Set 단추 없음) — 스냅샷 동작 하나 = 되돌리기 한 단계, 한 번 끈 것은 같은 key로 한 단계. 미리보기 · 내보내기는 같은 evaluate()가 시점을 얹는다
import { ArrowRight, ChevronLeft, Crosshair, ExternalLink, Hand, Info, Loader2, Lock, Maximize, Move, Pencil, RotateCcw, Rotate3d, Scan, Search, Sparkles, TriangleAlert, Undo2, X, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import { Button, IconButton, Input, Slider } from '@/ui';
import { useT, type T } from '@/lib/i18n';
import { renderSceneThumb } from '@/lib/media/thumbs';
import { textFormatter } from '@/lib/media/text-format';
import { CAMERA_VIEW_CONFIG } from '@api/lib/media-direction-config';
import {
  aspectRatio, cameraCutState, cameraCuts, detailSlots, editPoseAt, groupKey, pickViewDetail, projectBox, resetCameraPath, safeZoneRect, setCameraView, setSpotOn, sideAt, sizeChoiceOf, sortedScenes, useQuickCamera, viewNow, viewSizeFor,
  type Bounds, type CameraCutState, type CameraSizeChoice, type CameraView, type CameraViewSide, type ModelFacts, type OpResult, type ProjectSnapshot, type ViewRead,
} from '@api/lib/media-scene';
import type { QuickFile } from './QuickPreview';
import '@/styles/media-cameraview.css';

const C = CAMERA_VIEW_CONFIG;
/** 편집 중인 시점 (껍데기가 가진다) */
export type CameraEditTarget = { sceneId: string; side: CameraViewSide };
/** 편집 하나 (되돌리기 이력 — 같은 key는 한 단계) */
export type CameraApply = (op: (s: ProjectSnapshot) => OpResult, key?: string) => void;

const pct = (n: number) => Math.round(n * 100);
/**
 * 되돌리기 이력 열쇠: 같은 몸짓(휠 돌리기 · 슬라이더 끌기)은 한 단계로 묶고, gestureIdleMs 쉬면 새 단계
 */
const gestures = new Map<string, { id: number; at: number }>();
function gestureKey(base: string): string {
  const now = performance.now(); const g = gestures.get(base);
  const id = g && now - g.at < C.gestureIdleMs ? g.id : (g?.id ?? 0) + 1;
  gestures.set(base, { id, at: now });
  return `${base}:${id}`;
}
const SIZE_NAME: Record<CameraSizeChoice, string> = { small: 'Small', medium: 'Medium', large: 'Large' };
/** "40° left" · "15° right" · "0° front" · "180° back" */
export const angleText = (t: T, deg: number) => {
  const a = Math.round(deg); const n = Math.abs(a);
  if (n === 0) return t('{n}° front', { n: 0 }); if (n >= 180) return t('{n}° back', { n: 180 });
  return a < 0 ? t('{n}° left', { n }) : t('{n}° right', { n });
};
/** "20° above" · "5° below" · "level" */
export const heightText = (t: T, deg: number) => { const a = Math.round(deg); return a === 0 ? t.ctx('level', 'camera height') : a > 0 ? t('{n}° above', { n: a }) : t('{n}° below', { n: -a }); };
/** 디테일 이름 (없으면 디테일 칸 버튼과 같은 "Detail {n}") */
const detailName = (t: T, d: { name: string | null; spot: number | null }) => d.name ?? (d.spot !== null ? t('Detail {n}', { n: d.spot + 1 }) : t('Detail spot'));
const sideName = (t: T, side: CameraViewSide) => (side === 'start' ? t('Start view') : t('End view'));

/** 시점 한 줄 설명 (그림 아래): Auto · whole model · Left · above · Large · Lorry · close · Set in Fine-tune */
function viewLine(t: T, v: ViewRead, state: CameraCutState['state']): string {
  if (state === 'keyframes') return t('Set in Fine-tune');
  if (v.inside && v.custom) return t('Inside the model');
  if (!v.custom) return v.detail ? t('Auto · {name}', { name: detailName(t, v.detail) }) : t('Auto · whole model');
  if (v.detail) return t('{name} · close', { name: detailName(t, v.detail) });
  const a = Math.round(v.angleDeg); const where = Math.abs(a) < 20 ? t.ctx('Front', 'camera side') : Math.abs(a) > 150 ? t.ctx('Back', 'camera side') : a < 0 ? t.ctx('Left', 'camera side') : t.ctx('Right', 'camera side');
  const h = v.heightDeg > 12 ? t.ctx('above', 'camera height') : v.heightDeg < -2 ? t.ctx('below', 'camera height') : t.ctx('level', 'camera height');
  const size = sizeChoiceOf(v.size);
  return [where, h, size ? t(SIZE_NAME[size]) : t('{n}%', { n: pct(v.fillW) })].join(' · ');
}

// ── 그림 (thumbs renderSceneThumb — 내보내기와 같은 그리기): 컷 줄은 장면 줄과 같은 크기 · 같은 캐시, 시작 · 끝은 그 프레임 ──
type ThumbReq = { key: string; sceneId: string; frame?: number; text?: boolean; width: number };
function useThumbs(s: ProjectSnapshot, files: Record<string, QuickFile>, reqs: ThumbReq[], on: boolean): Record<string, string> {
  const t = useT();
  const [out, setOut] = useState<Record<string, string>>({});
  const sig = reqs.map((r) => `${r.key}:${r.frame ?? ''}`).join('|');
  useEffect(() => {
    if (!on || !reqs.length) return;
    let gone = false;
    const tm = setTimeout(() => {
      void (async () => {
        const assets = Object.entries(files).map(([id, f]) => ({ id, kind: f.kind, url: f.url, revisionId: f.revisionId }));
        const format = textFormatter(t); const got: Record<string, string> = {};
        for (const r of reqs) {
          if (gone) return;
          const size = { width: r.width, height: Math.max(1, Math.round(r.width / aspectRatio(s.aspect))) };
          try { got[r.key] = await renderSceneThumb(s, r.sceneId, size, { assets, format, text: !!r.text, locale: t.locale, ...(r.frame !== undefined ? { frame: r.frame } : {}) }); } catch { /* 그리지 못하면 자리 표시 */ }
          if (!gone) setOut((o) => ({ ...o, [r.key]: got[r.key] ?? o[r.key] ?? '' }));
        }
      })();
    }, 500);
    return () => { clearTimeout(tm); gone = true; };
  }, [s, files, sig, on, t.locale]); // eslint-disable-line react-hooks/exhaustive-deps
  return out;
}
const sideFrame = (c: Pick<CameraCutState, 'startFrame' | 'durationFrames'>, side: CameraViewSide) => (side === 'start' ? c.startFrame : c.startFrame + c.durationFrames - 1);

type PanelProps = {
  s: ProjectSnapshot; facts: ModelFacts | null; bounds: Bounds | null; loading: boolean; frame: number; files: Record<string, QuickFile>;
  apply: CameraApply;
  /** 시점 편집 열기 (껍데기: 오른쪽 칸 바꾸기 · 재생 헤드를 그 시점 프레임으로) */
  onEdit: (target: CameraEditTarget) => void;
  onScene: (frame: number) => void;
  /** Fine-tune으로 (그 컷 · Camera 탭) */
  onFineTune: (sceneId: string) => void;
  phone?: boolean;
  /** 시점 편집을 닫은 뒤 포커스를 돌려줄 시점 그림 (껍데기가 준다 — 돌려준 뒤 onFocused로 지운다) */
  focusSide?: CameraEditTarget | null; onFocused?: () => void;
};

/** Details › Camera (CAM01 · CAM04 · CAM05 · CAM06 · CAM06b · CAMM01 · CAMM04) */
export function CameraPanel({ s, facts, bounds, loading, frame, files, apply, onEdit, onScene, onFineTune, phone, focusSide, onFocused }: PanelProps) {
  const t = useT();
  const uid = useId().replace(/[^A-Za-z0-9-]/g, '');
  const cuts = cameraCuts(s);
  const [picked, setPicked] = useState<string | null>(null);
  // 안전영역 안내를 닫은 컷 (안내만 — 닫아도 구도는 그대로)
  const [guideOff, setGuideOff] = useState<Record<string, true>>({});
  const headId = `${uid}-head`;
  const at = sortedScenes(s.scenes).find((x) => frame >= x.startFrame && frame < x.startFrame + x.durationFrames);
  const cut = cuts.find((c) => c.sceneId === picked) ?? cuts.find((c) => c.sceneId === at?.id) ?? cuts[0] ?? null;
  const states = useMemo(() => (bounds ? new Map(cuts.map((c) => [c.sceneId, cameraCutState(s, c.sceneId, bounds)])) : null), [s, bounds]); // eslint-disable-line react-hooks/exhaustive-deps
  const st = cut && states ? states.get(cut.sceneId) ?? null : null;
  const width = phone ? 160 : 140;
  const reqs: ThumbReq[] = [
    ...cuts.map((c) => ({ key: `cut:${c.sceneId}`, sceneId: c.sceneId, text: true, width: 160 })),
    ...(st ? (['start', 'end'] as const).map((side) => ({ key: `${side}:${st.sceneId}`, sceneId: st.sceneId, frame: sideFrame(st, side), width })) : []),
  ];
  const thumbs = useThumbs(s, files, reqs, !!bounds && !loading);
  // 편집 칸을 닫으면 연 시점 그림으로 포커스를 돌려준다 (그 컷을 고른 채로)
  const root = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!focusSide || !st) return;
    if (st.sceneId !== focusSide.sceneId) { setPicked(focusSide.sceneId); return; }
    // 폰은 Format 시트가 다시 열리는 애니메이션 · 시트의 첫 포커스가 끝난 뒤
    const id = setTimeout(() => { root.current?.querySelector<HTMLElement>(`[data-testid="camera-${focusSide.side}"]`)?.focus(); onFocused?.(); }, phone ? 400 : 60);
    return () => clearTimeout(id);
  }, [focusSide, st?.sceneId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!cuts.length) {
    return (
      <section className="lf-mcv" data-testid="camera" data-state="empty" aria-labelledby={headId}>
        <div className="lf-mcv__head"><h3 id={headId} className="lf-mi-label">{t('Camera')}</h3></div>
        <p className="lf-mcv__note"><Info size={16} aria-hidden />{t('The camera needs a 3D model. This video uses photos, so there is nothing to aim. Add a model in Fine-tune to use it.')}</p>
      </section>
    );
  }
  if (loading || !bounds || !st || !cut) {
    return (
      <section className="lf-mcv" data-testid="camera" data-state="loading" aria-labelledby={headId} aria-busy="true">
        <div className="lf-mcv__head"><h3 id={headId} className="lf-mi-label">{t('Camera')}</h3><Badge t={t} state="auto" /></div>
        {cuts.length > 1 && <div className="lf-mcv__cuts" aria-hidden>{cuts.map((c) => <span key={c.sceneId} className="lf-mcv__cut lf-mcv__cut--ghost" />)}</div>}
        <div className="lf-mcv__views" aria-hidden><span className="lf-mcv__ghost" /><span /><span className="lf-mcv__ghost" /></div>
        <p className="lf-mcv__note" role="status"><Loader2 size={16} className="lf-spin" aria-hidden />{t('Reading your model… Until it’s ready every cut uses Auto.')}</p>
      </section>
    );
  }
  const anyError = states ? [...states.values()].some((x) => x?.state === 'error') : false;
  const badge: BadgeState = anyError ? 'error' : st.state;
  const sec = Math.round((st.durationFrames / s.fps) * 10) / 10;
  const choose = (sceneId: string) => { setPicked(sceneId); const sc = s.scenes.find((x) => x.id === sceneId); if (sc) onScene(sc.startFrame); };
  const locked = st.state === 'keyframes';
  const err = st.state === 'error' ? st.problem : null;
  // 고칠 쪽 · 꺼진 칸은 경로에서 (API cameraCutState errorSide · errorSpot — 예전 From = 시작, To = 끝)
  const errView = err ? st.errorSide : null;
  const spotName = st.errorSpot ? detailName(t, st.errorSpot) : st.end.detail ? detailName(t, st.end.detail) : st.start.detail ? detailName(t, st.start.detail) : t('Detail spot');
  const offSlot = err === 'spot-off' && st.errorSpot ? detailSlots(s).find((x) => x.chosen && !x.on && groupKey(x.chosen.targetIds) === st.errorSpot!.key) ?? null : null;
  const canFit = (err === 'inside-model' || err === 'off-frame') && !!errView;
  const H = C.smallHint;
  const tallFirst = st.start.fillH >= st.start.fillW;
  const makeBigger = () => {
    for (const side of ['start', 'end'] as const) {
      const v = side === 'start' ? st.start : st.end; if (v.detail) continue;
      apply((x) => setCameraView(x, st.sceneId, side, { size: viewSizeFor(x, st.sceneId, side, 'fill', bounds), pan: [0, 0] }, bounds), `camera-bigger:${st.sceneId}`);
    }
  };

  let note: ReactNode;
  if (locked) note = <><Lock size={16} aria-hidden />{t('You edited this cut’s camera in Fine-tune, so Quick leaves it as it is.')}</>;
  else if (err) note = <><TriangleAlert size={16} aria-hidden className="lf-mcv__warn" />{
    // 한쪽 시점 탓이 아니면(두 시점 사이 움직임이 모델을 지나간다 · 화면 밖으로 나간다 — errorSide 없음) 그 말을 한다
    err === 'inside-model' && !errView ? t('Between your start and end views the camera passes through the model, so this cut uses Auto for now. Change one of the views, or press Reset to auto.')
      : err === 'off-frame' && !errView ? t('Between your start and end views the model leaves the frame, so this cut uses Auto for now. Change one of the views, or press Reset to auto.')
      : err === 'inside-model' ? t('At this distance the camera is inside the model, so this cut uses Auto for now. Move farther, or press Fit model.')
      : err === 'off-frame' ? t('From here the model would leave the frame, so this cut uses Auto for now. Press Fit model to bring it back.')
        // 디테일 칸은 모델 투어의 Tour 묶음 (템플릿 통합 B — 클로즈업 수를 줄이면 그 칸이 빠진다)
        : err === 'spot-off' ? t('{name} isn’t a close-up right now, so this cut uses Auto for now. Add a close-up in Tour, or pick another detail.', { name: spotName })
          : t('{name} isn’t in the tour anymore, so this cut uses Auto for now. Pick another detail.', { name: spotName })}</>;
  else if (st.start.custom && st.end.custom) note = <><Route2 />{t('You placed both views. The camera glides from the start view to the end view.')}</>;
  else if (st.start.custom) note = <><Route2 />{t('You placed the start view. The end follows Auto until you change it.')}</>;
  else if (st.end.custom) note = <><Route2 />{t('You placed the end view. The start follows Auto until you change it.')}</>;
  else note = <><Sparkles size={16} aria-hidden />{t('Auto frames the model for you. Click a view, or drag the preview, to place the camera yourself.')}</>;

  const viewCard = (side: CameraViewSide) => {
    const v = side === 'start' ? st.start : st.end;
    const bad = !!err && errView === side;
    const url = thumbs[`${side}:${st.sceneId}`];
    const tone = locked ? 'locked' : bad ? 'error' : v.custom ? 'set' : 'auto';
    return (
      <div className="lf-mcv__view" data-side={side} data-tone={tone}>
        <button type="button" className="lf-mcv__shot" style={{ aspectRatio: `${aspectRatio(s.aspect)}` }} disabled={locked} data-testid={`camera-${side}`}
          aria-label={t('Edit the {view}', { view: sideName(t, side).toLowerCase() })} aria-describedby={`${uid}-${side}-d`} onClick={() => onEdit({ sceneId: st.sceneId, side })}>
          {url ? <img src={url} alt="" /> : <span className="lf-mcv__ghost" />}
          <span className="lf-mcv__corner" aria-hidden>{locked ? <Lock size={16} /> : <Pencil size={16} />}</span>
          <span className="lf-mcv__tag" data-tone={tone} aria-hidden>{tagIcon(tone)}{tagText(t, tone)}</span>
        </button>
        <b className="lf-mcv__vname">{sideName(t, side)}</b>
        <span className="lf-caption" id={`${uid}-${side}-d`} data-testid={`camera-${side}-line`}>{viewLine(t, v, st.state)}</span>
      </div>
    );
  };

  return (
    <section ref={root} className="lf-mcv" data-testid="camera" data-state={badge} data-cut={st.sceneId} data-cut-state={st.state} aria-labelledby={headId}>
      <div className="lf-mcv__head">
        <h3 id={headId} className="lf-mi-label">{t('Camera')}</h3>
        <Badge t={t} state={badge} />
      </div>
      {st.small && !locked && !err && (
        <div className="lf-mcv__small" data-testid="camera-small">
          <div className="lf-mcv__smallbar">
            <span className="lf-row" style={{ gap: 8 }}><Scan size={16} aria-hidden />{t('Model looks small?')}</span>
            <Button size={phone ? 'lg' : 'sm'} variant="ghost" leadingIcon={<ZoomIn size={16} />} onClick={makeBigger} data-testid="camera-bigger">{t('Make it bigger')}</Button>
          </div>
          <span className="lf-caption">{t('Fills {w}% of the width and {h}% of the height.', { w: pct(st.start.fillW), h: pct(st.start.fillH) })}{tallFirst && st.start.fillH < H ? ` ${t('A tall model hits the height limit first, so Fill the frame grows it until its top and bottom reach the margin.')}` : ''}</span>
        </div>
      )}
      {st.outsideSafe && !locked && !err && !guideOff[st.sceneId] && (
        <div className="lf-mcv__small" data-testid="camera-safe-guide">
          <div className="lf-mcv__smallbar">
            <span className="lf-row" style={{ gap: 8 }}><Scan size={16} aria-hidden />{t('The model reaches outside the Reels safe area. This is only a guide.')}</span>
            <IconButton variant="ghost" size={phone ? 'lg' : 'sm'} aria-label={t('Close')} icon={<X size={16} />} onClick={() => setGuideOff((g) => ({ ...g, [st.sceneId]: true }))} data-testid="camera-safe-guide-close" />
          </div>
        </div>
      )}
      {cuts.length > 1 && (
        <div className="lf-mcv__cuts" role="group" aria-label={t('Cut to place the camera for')}>
          {cuts.map((c) => {
            const cs = states?.get(c.sceneId); const url = thumbs[`cut:${c.sceneId}`];
            const mark = cs?.state === 'error' ? 'error' : cs?.state === 'custom' ? 'set' : cs?.state === 'keyframes' ? 'locked' : undefined;
            return (
              <button key={c.sceneId} type="button" className="lf-mcv__cut" aria-pressed={c.sceneId === st.sceneId} data-scene={c.sceneId} data-mark={mark}
                aria-label={[t('Cut {n} · {name}', { n: c.n, name: t(c.name) }), mark === 'error' ? t.ctx('Needs a look', 'camera') : mark === 'set' ? t.ctx('Custom', 'camera') : mark === 'locked' ? t('Keyframes') : null].filter(Boolean).join(' · ')}
                onClick={() => choose(c.sceneId)}>
                {url ? <img src={url} alt="" /> : null}
                <span className="lf-mcv__n" aria-hidden>{c.n}</span>
              </button>
            );
          })}
        </div>
      )}
      <p className="lf-mcv__cutname" data-testid="camera-cut-name">{t('Cut {n} · {name} · {sec} s', { n: st.n, name: t(st.name), sec })}</p>
      <div className="lf-mcv__views">
        {viewCard('start')}
        <ArrowRight size={16} aria-hidden className="lf-mcv__arrow" />
        {viewCard('end')}
      </div>
      <p className="lf-mcv__note" data-testid="camera-note" {...(err ? { role: 'alert' } : {})}>{note}</p>
      <div className="lf-mcv__actions">
        {locked ? <>
          <Button size={phone ? 'lg' : 'md'} variant="secondary" leadingIcon={<ExternalLink size={14} />} onClick={() => onFineTune(st.sceneId)} data-testid="camera-finetune">{t('Open in Fine-tune')}</Button>
          <Button size={phone ? 'lg' : 'md'} variant="ghost" onClick={() => apply((x) => useQuickCamera(x, st.sceneId))} data-testid="camera-use-quick">{t('Use Quick camera')}</Button>
        </> : <>
          {offSlot && facts && <Button size={phone ? 'lg' : 'md'} variant="secondary" onClick={() => apply((x) => setSpotOn(x, offSlot.spot, true, facts))} data-testid="camera-spot-on">{t('Turn {name} on', { name: spotName })}</Button>}
          {canFit && errView && (
            <Button size={phone ? 'lg' : 'md'} variant="secondary" leadingIcon={<Maximize size={14} />} data-testid="camera-fit"
              onClick={() => apply((x) => setCameraView(x, st.sceneId, errView, { size: viewSizeFor(x, st.sceneId, errView, 'fit', bounds), pan: [0, 0] }, bounds))}>{t('Fit model')}</Button>
          )}
          <Button size={phone ? 'lg' : 'md'} variant={st.state === 'auto' ? 'ghost' : 'secondary'} leadingIcon={<RotateCcw size={14} />} disabled={st.state === 'auto'}
            onClick={() => apply((x) => resetCameraPath(x, st.sceneId))} data-testid="camera-reset">{t('Reset to auto')}</Button>
          {!err && <Button size={phone ? 'lg' : 'md'} variant="ghost" leadingIcon={<ExternalLink size={14} />} onClick={() => onFineTune(st.sceneId)} data-testid="camera-finetune">{t('Open in Fine-tune')}</Button>}
        </>}
      </div>
    </section>
  );
}
const Route2 = () => <Rotate3d size={16} aria-hidden />;

type BadgeState = CameraCutState['state'];
function Badge({ t, state }: { t: T; state: BadgeState }) {
  const tone = state === 'error' ? 'error' : state === 'custom' ? 'set' : state === 'keyframes' ? 'locked' : 'auto';
  return <span className="lf-mcv__badge" data-tone={tone} data-testid="camera-badge">{tagIcon(tone)}{tagText(t, tone)}</span>;
}
const tagIcon = (tone: string) => (tone === 'error' ? <TriangleAlert size={14} aria-hidden /> : tone === 'set' ? <Pencil size={14} aria-hidden /> : tone === 'locked' ? <Lock size={14} aria-hidden /> : <Sparkles size={14} aria-hidden />);
const tagText = (t: T, tone: string) => (tone === 'error' ? t.ctx('Needs a look', 'camera') : tone === 'set' ? t.ctx('Custom', 'camera') : tone === 'locked' ? t('Keyframes') : t('Auto'));

// ── 시점 편집 (CAM02 · CAM03 · CAM05 오른쪽 칸, CAMM02 · CAMM03 폰 시트) ──

type EditorProps = {
  s: ProjectSnapshot; facts: ModelFacts | null; bounds: Bounds; files: Record<string, QuickFile>; target: CameraEditTarget;
  apply: CameraApply; onSide: (side: CameraViewSide) => void; onDone: () => void; onFineTune: (sceneId: string) => void; phone?: boolean;
};
export function CameraEditor({ s, facts, bounds, files, target, apply, onSide, onDone, onFineTune, phone }: EditorProps) {
  const t = useT();
  const uid = useId().replace(/[^A-Za-z0-9-]/g, '');
  const st = cameraCutState(s, target.sceneId, bounds);
  const reqs: ThumbReq[] = st ? (['start', 'end'] as const).map((side) => ({ key: `${side}:${st.sceneId}`, sceneId: st.sceneId, frame: sideFrame(st, side), width: 96 })) : [];
  const thumbs = useThumbs(s, files, reqs, true);
  // 열리면 제목으로 포커스 (화면 읽기가 "Camera" 편집 칸으로 옮겨 간 것을 알게), Esc = Done (열린 대화상자 · 팝오버 안의 Esc는 그쪽 것)
  const title = useRef<HTMLHeadingElement>(null);
  const doneRef = useRef(onDone); doneRef.current = onDone;
  useEffect(() => { title.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if ((e.target as HTMLElement | null)?.closest('[role="dialog"], [role="menu"], [role="listbox"]')) return;
      e.preventDefault(); doneRef.current();
    };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, []);
  if (!st) return null;
  const side = target.side; const v = side === 'start' ? st.start : st.end;
  const id = st.sceneId;
  const set = (patch: Partial<CameraView>, k?: string) => apply((x) => setCameraView(x, id, side, patch, bounds), k);
  const sizeTo = (which: CameraSizeChoice | 'fill' | 'fit') => apply((x) => setCameraView(x, id, side, { size: viewSizeFor(x, id, side, which, bounds), ...(which === 'fit' || which === 'fill' ? { pan: [0, 0] as [number, number] } : {}) }, bounds));
  const choice = sizeChoiceOf(v.size);
  const fps = s.fps; const from = Math.round((st.startFrame / fps) * 10) / 10; const to = Math.round(((st.startFrame + st.durationFrames) / fps) * 10) / 10;
  const slots = detailSlots(s).filter((x) => x.chosen && (x.on || groupKey(x.chosen.targetIds) === v.detail?.key));
  const sentence = v.inside ? t('Too close: the camera is inside the model.')
    : v.detail ? t('Zoomed to {name} · the detail fills {w}% of the width and {h}% of the height.', { name: detailName(t, v.detail), w: pct(v.fillW), h: pct(v.fillH) })
      : choice ? t('{size} · the model fills {w}% of the width and {h}% of the height.', { size: t(SIZE_NAME[choice]), w: pct(v.fillW), h: pct(v.fillH) })
        : t('The model fills {w}% of the width and {h}% of the height.', { w: pct(v.fillW), h: pct(v.fillH) });
  const tab = (sd: CameraViewSide) => {
    const r = sd === 'start' ? st.start : st.end; const url = thumbs[`${sd}:${id}`];
    return (
      <button key={sd} type="button" role="tab" aria-selected={sd === side} className="lf-mcv-ed__tab" onClick={() => onSide(sd)} data-testid={`camera-tab-${sd}`} id={`${uid}-tab-${sd}`} aria-controls={`${uid}-panel`}>
        {!phone && <span className="lf-mcv-ed__mini" style={{ aspectRatio: `${aspectRatio(s.aspect)}` }} aria-hidden>{url ? <img src={url} alt="" /> : null}</span>}
        <span className="lf-stack" style={{ gap: 0, minWidth: 0 }}><b className="lf-clamp1">{sideName(t, sd)}</b>{!phone && <span className="lf-caption lf-clamp1">{r.custom ? `${t.ctx('Custom', 'camera')} · ${viewLine(t, r, st.state).split(' · ').slice(-1)[0]}` : viewLine(t, r, st.state)}</span>}</span>
      </button>
    );
  };
  const S = C.size; const sizePct = Math.round(v.size * 100);
  // 폰(CAMM02)은 방향 · 높이 · 거리가 먼저, 데스크톱(CAM02)은 크기 · 디테일이 먼저
  const sizeSec = <>
        <section className="lf-mcv-ed__sec" aria-labelledby={`${uid}-size`}>
          <span className="lf-mi-label" id={`${uid}-size`}>{t('Model size in frame')}</span>
          <div className="lf-mcv-seg" role="group" aria-labelledby={`${uid}-size`}>
            {(['small', 'medium', 'large'] as const).map((k) => <button key={k} type="button" aria-pressed={!v.detail && choice === k} onClick={() => sizeTo(k)} data-size={k}>{t(SIZE_NAME[k])}</button>)}
          </div>
          <span className="lf-caption" data-testid="camera-size-line" aria-live="polite">{sentence}</span>
          <div><Button size={phone ? 'lg' : 'md'} variant="secondary" leadingIcon={<Maximize size={14} />} onClick={() => sizeTo('fill')} data-testid="camera-fill">{t('Fill the frame')}</Button></div>
        </section>
        {slots.length > 0 && (
          <section className="lf-mcv-ed__sec" aria-labelledby={`${uid}-detail`}>
            <span className="lf-mi-label" id={`${uid}-detail`}>{t('Zoom to a detail')}</span>
            <div className="lf-mcv-chips" role="group" aria-labelledby={`${uid}-detail`}>
              <button type="button" className="lf-mcv-chip" aria-pressed={!v.detail} onClick={() => apply((x) => pickViewDetail(x, id, side, null, facts, bounds))} data-detail="model">{t('Whole model')}</button>
              {slots.map((x) => {
                const k = groupKey(x.chosen!.targetIds);
                return <button key={x.spot} type="button" className="lf-mcv-chip" aria-pressed={v.detail?.key === k} disabled={!facts} onClick={() => apply((y) => pickViewDetail(y, id, side, k, facts, bounds))} data-detail={k}>
                  <span className="lf-clamp1">{x.chosen!.name ?? t('Detail {n}', { n: x.spot + 1 })}</span></button>;
              })}
            </div>
          </section>
        )}
  </>;
  const placeSec = (
        <section className="lf-mcv-ed__sec" aria-labelledby={`${uid}-place`}>
          <span className="lf-mi-label" id={`${uid}-place`}>{t('Place the camera')}</span>
          <Row id={`${uid}-angle`} label={t('Angle')} value={Math.round(v.angleDeg)} min={C.angle.min} max={C.angle.max} unit="°" testId="camera-angle"
            format={(n) => angleText(t, n)} onChange={(n, g) => set({ angleDeg: n }, `camera-angle:${id}:${side}:${g}`)} />
          <Row id={`${uid}-height`} label={t('Height')} value={Math.round(v.heightDeg)} min={C.height.min} max={C.height.max} unit="°" testId="camera-height"
            format={(n) => heightText(t, n)} onChange={(n, g) => set({ heightDeg: n }, `camera-height:${id}:${side}:${g}`)} />
          <Row id={`${uid}-dist`} label={t('Distance')} value={sizePct} min={Math.round(S.min * 100)} max={Math.round(S.max * 100)} unit="%" testId="camera-distance"
            format={(n) => t('{n}% of the width', { n })} onChange={(n, g) => set({ size: n / 100 }, `camera-distance:${id}:${side}:${g}`)} ends={[t('Farther'), t('Closer')]} />
          <div className="lf-mcv-ed__btns">
            <Button size={phone ? 'lg' : 'md'} variant="secondary" leadingIcon={<ZoomIn size={14} />} onClick={() => set({ size: v.size * C.step })} data-testid="camera-closer">{t('Closer')}</Button>
            <Button size={phone ? 'lg' : 'md'} variant="secondary" leadingIcon={<ZoomOut size={14} />} onClick={() => set({ size: v.size / C.step })} data-testid="camera-farther">{t('Farther')}</Button>
            <Button size={phone ? 'lg' : 'md'} variant="secondary" leadingIcon={<Scan size={14} />} onClick={() => sizeTo('fit')} data-testid="camera-fit-model">{t('Fit model')}</Button>
          </div>
          {v.inside && v.custom && <p className="lf-mcv__note" role="alert"><TriangleAlert size={16} aria-hidden className="lf-mcv__warn" />{t('At this distance the camera is inside the model, so this cut uses Auto for now. Move farther, or press Fit model.')}</p>}
        </section>
  );
  return (
    <div className="lf-mcv-ed" data-testid="camera-editor" data-side={side} data-phone={phone || undefined}>
      {phone ? (
        <div className="lf-mcv-ed__head">
          <h2 className="lf-mcv-ed__title lf-clamp1" ref={title} tabIndex={-1}>{t('Cut {n} · {name} · {view}', { n: st.n, name: t(st.name), view: sideName(t, side) })}</h2>
          <Button size="lg" variant="ghost" onClick={onDone} data-testid="camera-done">{t('Done')}</Button>
        </div>
      ) : (
        <div className="lf-mcv-ed__head">
          <IconButton variant="ghost" size="md" aria-label={t('Back to Make it yours')} icon={<ChevronLeft size={18} />} onClick={onDone} data-testid="camera-back" />
          <span className="lf-stack" style={{ gap: 0, minWidth: 0, flex: 1 }}>
            <h2 className="lf-mcv-ed__title" ref={title} tabIndex={-1}>{t('Camera')}</h2>
            <span className="lf-caption lf-clamp1">{t('Cut {n} · {name} · {from} to {to} s', { n: st.n, name: t(st.name), from: from.toFixed(1), to: to.toFixed(1) })}</span>
          </span>
          <Button size="md" variant="secondary" onClick={onDone} data-testid="camera-done">{t('Done')}</Button>
        </div>
      )}
      <div className="lf-mcv-ed__tabs" role="tablist" aria-label={t('View to edit')}>{tab('start')}{tab('end')}</div>
      <div className="lf-mcv-ed__body" role="tabpanel" id={`${uid}-panel`} aria-labelledby={`${uid}-tab-${side}`}>
        {phone ? <>{placeSec}{sizeSec}</> : <>{sizeSec}{placeSec}</>}
      </div>
      <div className="lf-mcv-ed__foot">
        <Button size={phone ? 'lg' : 'md'} variant="ghost" leadingIcon={<RotateCcw size={14} />} disabled={!v.custom} onClick={() => apply((x) => setCameraView(x, id, side, null, bounds))} data-testid="camera-view-reset">{t('Reset to auto')}</Button>
        <Button size={phone ? 'lg' : 'md'} variant="ghost" leadingIcon={<ExternalLink size={14} />} onClick={() => onFineTune(id)}>{t('Open in Fine-tune')}</Button>
      </div>
    </div>
  );
}

/**
 * 슬라이더 + 숫자 칸 한 줄 (Ultima Slider — 키보드 ←→ · PageUp/Down). onChange의 g = 되돌리기 단계 열쇠 (같은 g는 한 단계로 묶인다):
 *  - 슬라이더: 누를 때 · 포커스가 들고 날 때마다 새 g (한 번 끈 것 · 한 번 키보드로 고친 것 = 한 단계)
 *  - 숫자 칸: 칠 때마다 바로 반영하고 (미리보기도 바로 — 폰 키패드엔 Enter가 없어 Done만 눌러도 값이 남게), 포커스가 머무는 동안은 같은 g.
 *    범위 밖은 끝으로 붙잡고, 빈 칸은 반영하지 않고 떠날 때 지금 값으로 되돌린다. Esc는 칸만 되돌린다 (편집 칸은 닫지 않는다)
 *  - 값이 그대로면 부르지 않는다 (보이는 반올림 값과 같으면 저장된 값을 바꾸지 않는다 — Distance 0.873 → 0.87이 되지 않게)
 */
let rowGesture = 0;
function Row({ id, label, value, min, max, unit, format, onChange, testId, ends }: {
  id: string; label: string; value: number; min: number; max: number; unit: string; format: (n: number) => string; onChange: (n: number, g: number) => void; testId: string; ends?: [string, string];
}) {
  const g = useRef(0); const typing = useRef(0);
  const fresh = () => { g.current = ++rowGesture; };
  const [draft, setDraft] = useState<string | null>(null);
  const put = (n: number, gid: number) => { const k = Math.max(min, Math.min(max, Math.round(n))); if (k !== value) onChange(k, gid); };
  const type = (raw: string) => {
    setDraft(raw);
    const n = Number(raw);
    if (raw.trim() !== '' && Number.isFinite(n)) put(n, typing.current);
  };
  return (
    <div className="lf-mcv-row" data-testid={testId}>
      <div className="lf-mcv-row__top">
        <label htmlFor={`${id}-n`} id={`${id}-l`}>{label}</label>
        <span className="lf-mcv-row__val" aria-hidden>{format(value)}</span>
      </div>
      <div className="lf-mcv-row__ctl">
        <div onPointerDownCapture={fresh} onFocusCapture={fresh} onBlurCapture={fresh}>
          <Slider min={min} max={max} step={1} value={value} aria-labelledby={`${id}-l`} format={format} onChange={(n) => put(n, g.current)} />
        </div>
        <Input id={`${id}-n`} type="number" inputMode="decimal" min={min} max={max} step={1} value={draft ?? String(value)} size="md" data-testid={`${testId}-input`}
          trailing={<span className="lf-mle-txt-unit" aria-hidden>{unit}</span>}
          onFocus={() => { typing.current = ++rowGesture; }} onChange={(e) => type(e.currentTarget.value)} onBlur={() => setDraft(null)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); setDraft(null); }
            else if (e.key === 'Escape' && draft !== null) { e.preventDefault(); setDraft(null); }
          }} />
      </div>
      {ends && <div className="lf-mcv-row__ends" aria-hidden><span>{ends[0]}</span><span>{ends[1]}</span></div>}
    </div>
  );
}

// ── 미리보기 위 (CAM01 · CAM02 · CAM03 · CAM05 · CAMM02 · CAMM03) ──

type StageProps = {
  s: ProjectSnapshot; bounds: Bounds | null; frame: number; playing: boolean;
  /** 지금 편집 중인 시점 (없으면 보기만 — 데스크톱은 끌면 편집 시작) */
  target: CameraEditTarget | null;
  apply: CameraApply; onEdit: (target: CameraEditTarget) => void; phone?: boolean;
  /** 마우스 끌기가 하는 일 (도구 줄 — 껍데기가 가진다). Shift를 누르면 늘 옮기기 */
  tool: CameraTool;
};
export type CameraTool = 'orbit' | 'pan' | 'zoom';
type Tool = CameraTool;
type Drag = { pointers: Map<number, { x: number; y: number }>; x0: number; y0: number; v0: CameraView; key: string; mode: Tool; started: boolean; target: CameraEditTarget | null; pinch?: { d0: number; mx: number; my: number } };

export function CameraStage({ s, bounds, frame, playing, target, apply, onEdit, phone, tool }: StageProps) {
  const t = useT();
  const layer = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  // 휠은 화면 스크롤을 막아야 해서 passive가 아닌 리스너로 (React onWheel은 막지 못한다)
  const wheelRef = useRef<(e: WheelEvent) => void>(() => undefined);
  useEffect(() => {
    const el = layer.current; if (!el) return;
    const f = (e: WheelEvent) => wheelRef.current(e);
    el.addEventListener('wheel', f, { passive: false }); return () => el.removeEventListener('wheel', f);
  });
  const sc = sortedScenes(s.scenes).find((x) => frame >= x.startFrame && frame < x.startFrame + x.durationFrames) ?? null;
  const editScene = target ? s.scenes.find((x) => x.id === target.sceneId) ?? null : null;
  const scene = editScene ?? sc;
  // 재생 중 · 폰(편집 아닐 때)은 아무것도 없다 — 끌기는 Edit camera에서만 (화면 스크롤과 다투지 않게), 재생 중에는 프레임마다 다시 구하지 않는다
  const idle = !target && (playing || !!phone);
  const sceneId = scene && scene.kind === 'model' && scene.cameraTrack.preset ? scene.id : null;
  const st = useMemo(() => (!idle && sceneId && bounds ? cameraCutState(s, sceneId, bounds) : null), [idle, sceneId, s, bounds]);
  if (!st || !bounds) return null;
  const locked = st.state === 'keyframes';
  const v: ViewRead | null = target ? (target.side === 'start' ? st.start : st.end) : null;

  const rect = () => layer.current!.getBoundingClientRect();
  const begin = (e: RPointerEvent<HTMLDivElement>) => {
    if (locked || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const d = drag.current;
    if (d) { d.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (d.pointers.size === 2) startPinch(d); layer.current?.setPointerCapture(e.pointerId); return; }
    const tg = target ?? { sceneId: st.sceneId, side: sideAt(st, frame) };
    const v0 = viewNow(s, tg.sceneId, tg.side, bounds); if (!v0) return;
    drag.current = { pointers: new Map([[e.pointerId, { x: e.clientX, y: e.clientY }]]), x0: e.clientX, y0: e.clientY, v0, key: `camera-drag:${tg.sceneId}:${tg.side}:${Date.now()}`,
      mode: e.shiftKey ? 'pan' : tool, started: !!target, target: target ? tg : null };
    if (!target) drag.current.target = tg;
    layer.current?.setPointerCapture(e.pointerId);
  };
  const startPinch = (d: Drag) => {
    const [a, b] = [...d.pointers.values()] as [{ x: number; y: number }, { x: number; y: number }];
    const v0 = viewNow(s, d.target!.sceneId, d.target!.side, bounds); if (v0) d.v0 = v0;
    d.pinch = { d0: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
    d.key = `camera-pinch:${d.target!.sceneId}:${Date.now()}`;
    // 보기 상태에서 두 손가락으로 시작해도 편집을 연다
    if (!d.started) { d.started = true; onEdit(d.target!); }
  };
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    const d = drag.current; if (!d || !d.pointers.has(e.pointerId)) return;
    d.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const r = rect(); const tg = d.target!;
    if (d.pinch && d.pointers.size >= 2) {
      const [a, b] = [...d.pointers.values()] as [{ x: number; y: number }, { x: number; y: number }];
      const k = Math.hypot(a.x - b.x, a.y - b.y) / d.pinch.d0; const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const pan = d.v0.pan ?? [0, 0];
      apply((x) => setCameraView(x, tg.sceneId, tg.side, { size: d.v0.size * k, pan: [pan[0] + (mx - d.pinch!.mx) / r.width, pan[1] + (my - d.pinch!.my) / r.height] }, bounds), d.key);
      return;
    }
    const dx = (e.clientX - d.x0) / r.width, dy = (e.clientY - d.y0) / r.height;
    if (!d.started) {
      if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 4) return;
      d.started = true; onEdit(tg); // 미리보기를 끌면 편집 시작 (재생 위치가 컷 앞 절반이면 시작 시점, 뒤 절반이면 끝)
    }
    const v0 = d.v0; const pan = v0.pan ?? [0, 0];
    const patch: Partial<CameraView> = d.mode === 'pan' ? { pan: [pan[0] + dx, pan[1] + dy] }
      : d.mode === 'zoom' ? { size: v0.size * Math.exp(-dy * 2) }
        : { angleDeg: v0.angleDeg - dx * C.dragDeg.angle, heightDeg: v0.heightDeg + dy * C.dragDeg.height };
    apply((x) => setCameraView(x, tg.sceneId, tg.side, patch, bounds), d.key);
  };
  const end = (e: RPointerEvent<HTMLDivElement>) => {
    const d = drag.current; if (!d) return;
    d.pointers.delete(e.pointerId);
    if (d.pointers.size === 0) drag.current = null;
    else if (d.pinch && d.pointers.size === 1) { const [p] = [...d.pointers.values()]; d.pinch = undefined; d.x0 = p!.x; d.y0 = p!.y; const v0 = viewNow(s, d.target!.sceneId, d.target!.side, bounds); if (v0) d.v0 = v0; d.key = `camera-drag:${d.target!.sceneId}:${Date.now()}`; }
  };
  wheelRef.current = (e: WheelEvent) => {
    if (!target || locked) return;
    e.preventDefault();
    // 줄 · 쪽 단위(deltaMode 1 · 2)는 px로. 지금 값은 편집 안에서 읽는다 (빠른 휠 이벤트가 같은 옛 값에서 계산되어 사라지지 않게)
    const px = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
    const k = Math.exp(-px * C.wheelPerPx); const tg = target;
    apply((x) => { const now = viewNow(x, tg.sceneId, tg.side, bounds); return now ? setCameraView(x, tg.sceneId, tg.side, { size: now.size * k }, bounds) : { ok: false, reason: 'not-found' }; }, gestureKey(`camera-wheel:${tg.sceneId}:${tg.side}`));
  };
  const fit = () => { if (!target || locked) return; apply((x) => setCameraView(x, target.sceneId, target.side, { size: viewSizeFor(x, target.sceneId, target.side, 'fit', bounds), pan: [0, 0] }, bounds)); };

  // 끌기 층은 보기 · 편집 모두 같은 자리의 같은 요소 — 끌어서 편집을 시작해도 잡은 포인터가 이어진다. 글자는 그 위의 글자 층이 먼저 받는다 (빈 곳을 끌면 카메라)
  const hit = <div ref={layer} className="lf-mcv-stage__hit" data-editing={target ? '' : undefined} data-tool={target ? tool : undefined} data-locked={locked || undefined} data-testid="camera-drag" aria-hidden
    onPointerDown={begin} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onDoubleClick={fit} />;
  if (!target) return <>{hit}<ViewChips t={t} st={st} s={s} hint={!locked} /></>;

  // 링은 미리보기가 그 시점 자세를 보일 때만 (재생 중 · 다른 프레임이면 없음)
  const pose = editPoseAt(s, target, bounds, frame, playing);
  // 링은 맞추는 것(모델 · 고른 디테일) 아래
  const fitBox = viewNow(s, target.sceneId, target.side, bounds)?.detail?.focus.box ?? bounds;
  const mb = pose ? projectBox(pose, fitBox, s.aspect) : null;
  const ring = mb ? { cx: mb.x + mb.w / 2, cy: Math.min(0.92, mb.y + mb.h), rx: Math.max(0.12, Math.min(0.45, mb.w * 0.55)), ry: Math.max(0.025, Math.min(0.08, mb.w * 0.1)) } : null;
  const a = ((v?.angleDeg ?? 0) * Math.PI) / 180;
  const handle = ring ? { x: ring.cx + ring.rx * Math.sin(a), y: ring.cy + ring.ry * Math.cos(a) } : null;
  const z = safeZoneRect(s.aspect);
  const bad = v?.inside && v.custom;
  return <>{hit}
    <div className="lf-mcv-stage" data-testid="camera-stage" data-side={target.side} data-phone={phone || undefined}>
      {ring && handle && (
        <svg className="lf-mcv-stage__ring" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <ellipse cx={ring.cx * 100} cy={ring.cy * 100} rx={ring.rx * 100} ry={ring.ry * 100} fill="none" stroke={bad ? 'var(--color-feedback-danger, #e5484d)' : 'var(--lefa-orange-400, #f28c38)'} strokeWidth="1.5" strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />
        </svg>
      )}
      {handle && <span className="lf-mcv-stage__cam" data-bad={bad || undefined} style={{ left: `${handle.x * 100}%`, top: `${handle.y * 100}%` }} aria-hidden><CameraGlyph /></span>}
      <div className="lf-mcv-stage__chips" style={{ left: `${(z.x + 0.02) * 100}%`, top: `${(phone ? 0.02 : z.y * 0.45) * 100}%` }} aria-live="polite" data-testid="camera-chips">
        <span className="lf-mcv-pill" data-tone={bad ? 'warn' : 'edit'}><Pencil size={12} aria-hidden />{target.side === 'start' ? t('Editing start view') : t('Editing end view')}</span>
        {v && phone && !bad ? <span className="lf-mcv-pill" data-testid="camera-fills"><Rotate3d size={12} aria-hidden />{[v.detail ? detailName(t, v.detail) : null, angleText(t, v.angleDeg), heightText(t, v.heightDeg), t('{n}%', { n: pct(v.fillW) })].filter(Boolean).join(' · ')}</span>
          : v && (bad ? <span className="lf-mcv-line">
          <span className="lf-mcv-pill" data-tone="warn"><TriangleAlert size={12} aria-hidden />{t('Inside the model')}</span>
          <span className="lf-mcv-pill"><Scan size={12} aria-hidden />{t('Size {n}%', { n: pct(v.size) })}</span>
        </span> : v.detail ? <span className="lf-mcv-line">
          <span className="lf-mcv-pill"><Crosshair size={12} aria-hidden />{t('Detail · {name}', { name: detailName(t, v.detail) })}</span>
          <span className="lf-mcv-pill"><Rotate3d size={12} aria-hidden />{t('Angle {a}', { a: angleText(t, v.angleDeg) })}</span>
          <span className="lf-mcv-pill" data-testid="camera-fills"><Scan size={12} aria-hidden />{t('{name} {n}% wide', { name: detailName(t, v.detail), n: pct(v.fillW) })}</span>
        </span> : <span className="lf-mcv-line">
          <span className="lf-mcv-pill" data-testid="camera-angle-chip"><Rotate3d size={12} aria-hidden />{t('Angle {a}', { a: angleText(t, v.angleDeg) })}</span>
          <span className="lf-mcv-pill"><MoveV />{t('Height {h}', { h: heightText(t, v.heightDeg) })}</span>
          <span className="lf-mcv-pill" data-testid="camera-fills"><Scan size={12} aria-hidden />{t('Fills {w}% wide · {h}% tall', { w: pct(v.fillW), h: pct(v.fillH) })}</span>
        </span>)}
      </div>
      <div className="lf-mcv-stage__hint" aria-hidden>
        <span>{phone ? t('Drag to turn · Pinch to zoom') : t('Drag to turn · Scroll to zoom')}</span>
        <span className="lf-mcv-stage__hint2">{phone ? t('Two fingers to pan') : t('Shift+drag to pan · Double-click to fit')}</span>
      </div>
    </div>
  </>;
}
/**
 * 미리보기 둘레 (CAM02 · CAMM02 — 미리보기 상자 밖, 칸 안): 왼쪽 도구 줄(돌리기 · 옮기기 · 확대 · 맞추기), 오른쪽 거리 눈금 (위 Closer · 아래 Farther).
 * 시점 편집 중에만
 */
export function CameraTools({ s, bounds, target, tool, setTool, apply, phone }: {
  s: ProjectSnapshot; bounds: Bounds | null; target: CameraEditTarget | null; tool: CameraTool; setTool: (t: CameraTool) => void; apply: CameraApply; phone?: boolean;
}) {
  const t = useT();
  if (!target || !bounds) return null;
  const st = cameraCutState(s, target.sceneId, bounds); if (!st || st.state === 'keyframes') return null;
  const v = target.side === 'start' ? st.start : st.end;
  const L = (x: number) => Math.log(x);
  const sizeK = Math.max(0, Math.min(1, (L(v.size) - L(C.size.min)) / (L(C.size.max) - L(C.size.min))));
  const setSize = (k: number) => apply((x) => setCameraView(x, target.sceneId, target.side, { size: Math.exp(L(C.size.min) + k * (L(C.size.max) - L(C.size.min))) }, bounds), gestureKey(`camera-scale:${target.sceneId}:${target.side}`));
  const fit = () => apply((x) => setCameraView(x, target.sceneId, target.side, { size: viewSizeFor(x, target.sceneId, target.side, 'fit', bounds), pan: [0, 0] }, bounds));
  const size = phone ? 'lg' : 'md';
  return <>
    <div className="lf-mcv-tools" role="toolbar" aria-label={t('Camera tools')} aria-orientation="vertical" data-testid="camera-tools">
      {([['orbit', t.ctx('Turn', 'camera tool'), <Rotate3d key="i" size={18} />], ['pan', t.ctx('Move', 'camera tool'), <Move key="i" size={18} />], ['zoom', t('Zoom'), <Search key="i" size={18} />]] as const).map(([k, label, icon]) => (
        <IconButton key={k} variant={tool === k ? 'secondary' : 'ghost'} size={size} aria-label={label} aria-pressed={tool === k} icon={icon} onClick={() => setTool(k)} data-testid={`camera-tool-${k}`} />
      ))}
      <IconButton variant="ghost" size={size} aria-label={t('Fit model')} icon={<Maximize size={18} />} onClick={fit} data-testid="camera-tool-fit" />
    </div>
    <div className="lf-mcv-scale">
      <span className="lf-caption" aria-hidden>{t('Closer')}</span>
      <input type="range" min={0} max={1000} step={1} value={Math.round(sizeK * 1000)} aria-label={t('Distance')} aria-valuetext={t('{n}% of the width', { n: pct(v.size) })}
        onChange={(e) => setSize(Number(e.currentTarget.value) / 1000)} data-testid="camera-scale" />
      <span className="lf-caption" aria-hidden>{t('Farther')}</span>
    </div>
  </>;
}

const MoveV = () => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 2v20M8 6l4-4 4 4M8 18l4 4 4-4" /></svg>;
const CameraGlyph = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" /><circle cx="12" cy="13" r="3" /></svg>;

/** 편집하지 않을 때 (CAM01 · CAM04): 위 "Camera: Auto · Custom" 칩, 아래 "Drag the preview to place the camera" (데스크톱) */
function ViewChips({ t, st, s, hint }: { t: T; st: CameraCutState; s: ProjectSnapshot; hint?: boolean }) {
  const z = safeZoneRect(s.aspect);
  const label = st.state === 'keyframes' ? t('Camera: Keyframes') : st.state === 'custom' ? t('Camera: Custom') : st.state === 'error' ? t('Camera: Needs a look') : t('Camera: Auto');
  return (
    <div className="lf-mcv-guide" data-testid="camera-guide" data-state={st.state} aria-hidden>
      <span className="lf-mcv-pill" style={{ position: 'absolute', left: `${(z.x + 0.02) * 100}%`, top: `${z.y * 0.45 * 100}%` }}>
        {st.state === 'custom' ? <Pencil size={12} /> : st.state === 'keyframes' ? <Lock size={12} /> : st.state === 'error' ? <TriangleAlert size={12} /> : <Sparkles size={12} />}{label}</span>
      {hint && <span className="lf-mcv-pill lf-mcv-guide__drag"><Hand size={12} />{t('Drag the preview to place the camera')}</span>}
    </div>
  );
}

/** 폰 "Edit camera" 머리 (CAMM02): 닫기 · 제목 · 되돌리기 */
export function CameraPhoneBar({ onClose, onUndo, canUndo }: { onClose: () => void; onUndo: () => void; canUndo: boolean }) {
  const t = useT();
  return (
    <div className="lf-mcv-phonebar" data-testid="camera-phone-bar">
      <IconButton variant="ghost" size="lg" aria-label={t('Close')} icon={<X size={20} />} onClick={onClose} />
      <h2>{t('Edit camera')}</h2>
      <IconButton variant="ghost" size="lg" aria-label={t('Undo')} icon={<Undo2 size={20} />} disabled={!canUndo} onClick={onUndo} />
    </div>
  );
}

export { sideFrame };
