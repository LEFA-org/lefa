// Quick "Camera" (편집기 D10 · CAM01~07 데스크톱, CAMM01~04 폰): "Camera path"(D9)를 바꾼다. 카메라는 3D 프로그램처럼 미리보기를 직접 돌려서 정한다 (three.js OrbitControls와 같은 몸짓 — media-scene/camera-orbit) — 수치 · 슬라이더 · 안내문은 두지 않는다.
//  - CameraPanel: Make it yours › Details 안. 컷 그림 줄 → "Cut 3 · Lorry · 3 s" → 시작 · 끝 시점 그림(Auto · Custom 배지) → Reset to auto · Open in Fine-tune (Needs a look · Keyframes일 때만 그 까닭 한 줄)
//  - CameraEditor: 시점 편집 (오른쪽 칸 전체 — ‹ 뒤로 + Done, 폰은 미리보기 아래 시트). Start · End 탭 · (있으면) 디테일 확대 · Reset to auto
//  - CameraStage: 미리보기 위 끌기 층 — 왼쪽 끌기 = 돌리기, 오른쪽 끌기 · Shift · Ctrl · Cmd + 끌기 = 옮기기, 휠 · 가운데 끌기 = 확대, 두 번 누르기 = 모델 맞추기. 손가락은 하나 = 돌리기, 둘 = 확대 · 옮기기. 화살표 · +/− · Home은 같은 일
// 편집은 모두 자동 저장 (Set 단추 없음) — 한 몸짓(끌기 · 휠 · 키, 놓은 뒤 관성까지) = 되돌리기 한 단계. 미리보기 · 내보내기는 같은 evaluate()가 시점을 얹는다
import { ArrowRight, ChevronLeft, ExternalLink, Info, Loader2, Lock, Maximize, Pencil, RotateCcw, Sparkles, TriangleAlert, Undo2, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent as RKeyboardEvent, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import { Button, IconButton } from '@/ui';
import { useT, type T } from '@/lib/i18n';
import { renderSceneThumb } from '@/lib/media/thumbs';
import { textFormatter } from '@/lib/media/text-format';
import { CAMERA_ORBIT_CONFIG } from '@api/lib/media-direction-config';
import {
  NO_MOVE, aspectRatio, cameraCutState, cameraCuts, detailSlots, dampen, groupKey, keyMove, orbitAdd, orbitRested, orbitSum, orbitStart, orbitView, panMove, pickViewDetail, pinchMove, resetCameraPath, rotateMove, safeZoneRect,
  setCameraView, setSpotOn, sideAt, sortedScenes, useQuickCamera, viewSizeFor, wheelMove,
  type Bounds, type CameraCutState, type CameraViewSide, type ModelFacts, type OpResult, type OrbitBase, type OrbitPending, type OrbitState, type ProjectSnapshot,
} from '@api/lib/media-scene';
import type { QuickFile } from './QuickPreview';
import '@/styles/media-cameraview.css';

/** 편집 중인 시점 (껍데기가 가진다) */
export type CameraEditTarget = { sceneId: string; side: CameraViewSide };
/** 편집 하나 (되돌리기 이력 — 같은 key는 한 단계) */
export type CameraApply = (op: (s: ProjectSnapshot) => OpResult, key?: string) => void;

/** 디테일 이름 (없으면 디테일 칸 버튼과 같은 "Detail {n}") */
const detailName = (t: T, d: { name: string | null; spot: number | null }) => d.name ?? (d.spot !== null ? t('Detail {n}', { n: d.spot + 1 }) : t('Detail spot'));
const sideName = (t: T, side: CameraViewSide) => (side === 'start' ? t('Start view') : t('End view'));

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

  // 까닭을 말하는 것은 둘뿐: Fine-tune 키프레임이 이기는 컷, 정한 시점을 쓰지 못하는 컷 (그 컷은 Auto로 돈다). 나머지는 말하지 않는다
  let note: ReactNode = null;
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

  const viewCard = (side: CameraViewSide) => {
    const v = side === 'start' ? st.start : st.end;
    const bad = !!err && errView === side;
    const url = thumbs[`${side}:${st.sceneId}`];
    const tone = locked ? 'locked' : bad ? 'error' : v.custom ? 'set' : 'auto';
    return (
      <div className="lf-mcv__view" data-side={side} data-tone={tone}>
        <button type="button" className="lf-mcv__shot" style={{ aspectRatio: `${aspectRatio(s.aspect)}` }} disabled={locked} data-testid={`camera-${side}`}
          aria-label={`${t('Edit the {view}', { view: sideName(t, side).toLowerCase() })} · ${tagText(t, tone)}`} onClick={() => onEdit({ sceneId: st.sceneId, side })}>
          {url ? <img src={url} alt="" /> : <span className="lf-mcv__ghost" />}
          <span className="lf-mcv__corner" aria-hidden>{locked ? <Lock size={16} /> : <Pencil size={16} />}</span>
          <span className="lf-mcv__tag" data-tone={tone} aria-hidden>{tagIcon(tone)}{tagText(t, tone)}</span>
        </button>
        <b className="lf-mcv__vname">{sideName(t, side)}</b>
      </div>
    );
  };

  return (
    <section ref={root} className="lf-mcv" data-testid="camera" data-state={badge} data-cut={st.sceneId} data-cut-state={st.state} aria-labelledby={headId}>
      <div className="lf-mcv__head">
        <h3 id={headId} className="lf-mi-label">{t('Camera')}</h3>
        <Badge t={t} state={badge} />
      </div>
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
      {note && <p className="lf-mcv__note" data-testid="camera-note" {...(err ? { role: 'alert' } : {})}>{note}</p>}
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

type BadgeState = CameraCutState['state'];
function Badge({ t, state }: { t: T; state: BadgeState }) {
  const tone = state === 'error' ? 'error' : state === 'custom' ? 'set' : state === 'keyframes' ? 'locked' : 'auto';
  return <span className="lf-mcv__badge" data-tone={tone} data-testid="camera-badge">{tagIcon(tone)}{tagText(t, tone)}</span>;
}
const tagIcon = (tone: string) => (tone === 'error' ? <TriangleAlert size={14} aria-hidden /> : tone === 'set' ? <Pencil size={14} aria-hidden /> : tone === 'locked' ? <Lock size={14} aria-hidden /> : <Sparkles size={14} aria-hidden />);
const tagText = (t: T, tone: string) => (tone === 'error' ? t.ctx('Needs a look', 'camera') : tone === 'set' ? t.ctx('Custom', 'camera') : tone === 'locked' ? t('Keyframes') : t('Auto'));

// ── 시점 편집 (CAM02 · CAM03 · CAM05 오른쪽 칸, CAMM02 · CAMM03 폰 시트) ──
// 카메라는 미리보기를 직접 돌려 정한다 — 이 칸에는 어느 시점인지(Start · End), 디테일로 바로 가기, 자동으로 되돌리기만 둔다. 각도 · 거리 같은 수치는 보이지 않는다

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
  const fps = s.fps; const from = Math.round((st.startFrame / fps) * 10) / 10; const to = Math.round(((st.startFrame + st.durationFrames) / fps) * 10) / 10;
  const slots = detailSlots(s).filter((x) => x.chosen && (x.on || groupKey(x.chosen.targetIds) === v.detail?.key));
  const tab = (sd: CameraViewSide) => {
    const url = thumbs[`${sd}:${id}`];
    return (
      <button key={sd} type="button" role="tab" aria-selected={sd === side} className="lf-mcv-ed__tab" onClick={() => onSide(sd)} data-testid={`camera-tab-${sd}`} id={`${uid}-tab-${sd}`} aria-controls={`${uid}-panel`}>
        {!phone && <span className="lf-mcv-ed__mini" style={{ aspectRatio: `${aspectRatio(s.aspect)}` }} aria-hidden>{url ? <img src={url} alt="" /> : null}</span>}
        <b className="lf-clamp1">{sideName(t, sd)}</b>
      </button>
    );
  };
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
      </div>
      <div className="lf-mcv-ed__foot">
        <Button size={phone ? 'lg' : 'md'} variant="ghost" leadingIcon={<RotateCcw size={14} />} disabled={!v.custom} onClick={() => apply((x) => setCameraView(x, id, side, null, bounds))} data-testid="camera-view-reset">{t('Reset to auto')}</Button>
        <Button size={phone ? 'lg' : 'md'} variant="ghost" leadingIcon={<ExternalLink size={14} />} onClick={() => onFineTune(id)}>{t('Open in Fine-tune')}</Button>
      </div>
    </div>
  );
}

// ── 미리보기 위: 끌기 층 (OrbitControls) ──

type StageProps = {
  s: ProjectSnapshot; bounds: Bounds | null; frame: number; playing: boolean;
  /** 지금 편집 중인 시점 (없으면 보기만 — 데스크톱은 끌면 편집 시작) */
  target: CameraEditTarget | null;
  apply: CameraApply; onEdit: (target: CameraEditTarget) => void; phone?: boolean;
};
/** 마우스 왼쪽 = 돌리기, Shift · Ctrl · Cmd 또는 오른쪽 = 옮기기, 가운데 = 확대. 손가락 · 펜은 돌리기 (둘이면 확대 + 옮기기) */
type DragMode = 'rotate' | 'pan' | 'zoom';
/**
 * 한 몸짓 = 되돌리기 한 단계: 누를 때부터 (끌기 · 휠 · 키) 놓은 뒤 관성이 멎을 때까지. 포인터 · 휠 · 키는 pending에 움직임을 모으고,
 * 프레임마다 dampen이 그중 일부를 state에 더해 시점으로 저장한다 (OrbitControls의 update()). 몸짓을 시작할 때 한 번 읽은 base · state에서 이어 가고 매번 다시 읽지 않는다
 */
type Burst = {
  key: string; target: CameraEditTarget; base: OrbitBase; state: OrbitState; pending: OrbitPending;
  pointers: Map<number, { x: number; y: number; mode: DragMode }>;
  /** 한 손가락 끌기가 보기 상태에서 편집을 열려면 이만큼(px) 움직여야 한다 — 누른 자리 */
  down: { x: number; y: number } | null; started: boolean;
  raf: number; t: number; last: string; reduced: boolean;
};
let burstId = 0;
const OPEN_SLOP_PX = 4;
const MODIFIER_KEYS = new Set(['Shift', 'Control', 'Alt', 'Meta']);
const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export function CameraStage({ s, bounds, frame, playing, target, apply, onEdit, phone }: StageProps) {
  const t = useT();
  const helpId = useId().replace(/[^A-Za-z0-9-]/g, '') + '-keys';
  const layer = useRef<HTMLDivElement>(null);
  const burst = useRef<Burst | null>(null);
  // 프레임마다 도는 루프 · 휠 리스너 · 바깥 입력 리스너가 늘 지금 값을 읽게
  const live = useRef({ s, bounds, apply, onEdit, target });
  live.current = { s, bounds, apply, onEdit, target };
  const wheelRef = useRef<(e: WheelEvent) => void>(() => undefined);
  const stopRef = useRef<(e: Event) => void>(() => undefined);
  // 휠은 화면 스크롤을 막아야 해서 passive가 아닌 리스너로 (React onWheel은 막지 못한다)
  useEffect(() => {
    const el = layer.current; if (!el) return;
    const f = (e: WheelEvent) => wheelRef.current(e);
    el.addEventListener('wheel', f, { passive: false }); return () => el.removeEventListener('wheel', f);
  });
  // 층 밖의 입력(Reset · 디테일 · Start/End · 되돌리기 …)은 그 편집이 이기게 — 아직 남은 관성은 거기서 멈춘다. 언마운트하면 루프도 멈춘다
  useEffect(() => {
    const f = (e: Event) => stopRef.current(e);
    addEventListener('pointerdown', f, true); addEventListener('keydown', f, true);
    return () => { removeEventListener('pointerdown', f, true); removeEventListener('keydown', f, true); if (burst.current) cancelAnimationFrame(burst.current.raf); burst.current = null; };
  }, []);
  const sc = sortedScenes(s.scenes).find((x) => frame >= x.startFrame && frame < x.startFrame + x.durationFrames) ?? null;
  const editScene = target ? s.scenes.find((x) => x.id === target.sceneId) ?? null : null;
  const scene = editScene ?? sc;
  // 재생 중 · 폰(편집 아닐 때)은 아무것도 없다 — 끌기는 Edit camera에서만 (화면 스크롤과 다투지 않게), 재생 중에는 프레임마다 다시 구하지 않는다
  const idle = !target && (playing || !!phone);
  const sceneId = scene && scene.kind === 'model' && scene.cameraTrack.preset ? scene.id : null;
  const st = useMemo(() => (!idle && sceneId && bounds ? cameraCutState(s, sceneId, bounds) : null), [idle, sceneId, s, bounds]);
  if (!st || !bounds) return null;
  const locked = st.state === 'keyframes';

  const rect = () => layer.current!.getBoundingClientRect();
  const stop = () => { const b = burst.current; if (b) { cancelAnimationFrame(b.raf); burst.current = null; } };
  stopRef.current = (e) => {
    const b = burst.current; if (!b) return;
    // 층 안의 포인터는 몸짓의 일부, 층에서 우리가 다루는 키도 (화살표 · +/− · Home), 보조 키(Shift · Ctrl · Alt · Cmd)만 눌러도 그대로. 그 밖(Ctrl+Z 같은 단축키 포함)은 몸짓을 멈춘다
    if (e instanceof KeyboardEvent && MODIFIER_KEYS.has(e.key)) return;
    if (layer.current?.contains(e.target as Node) && (e.type === 'pointerdown' || (e instanceof KeyboardEvent && !e.ctrlKey && !e.metaKey && !e.altKey && (keyMove(e.key, e.shiftKey) || e.key === 'Home')))) return;
    stop();
  };
  /** 프레임 루프: 남은 움직임에서 한 몫을 덜어 시점에 쓰고, 끄는 중이거나 남은 것이 있으면 다음 프레임 */
  const tick = (now: number) => {
    const b = burst.current; if (!b) return;
    const L = live.current; if (!L.bounds) { stop(); return; }
    const { step, rest } = dampen(b.pending, Math.min(64, now - b.t), b.reduced ? 1 : CAMERA_ORBIT_CONFIG.damping);
    b.t = now; b.pending = rest;
    if (step.az || step.el || step.zoom || step.pan[0] || step.pan[1]) {
      const out = orbitView(b.base, orbitAdd(b.state, step)); b.state = out.state;
      const sig = JSON.stringify(out.view);
      if (sig !== b.last) { b.last = sig; const { sceneId: sid, side } = b.target; const bd = L.bounds; L.apply((x) => setCameraView(x, sid, side, out.view, bd), b.key); }
    }
    if (b.pointers.size || !orbitRested(b.pending)) b.raf = requestAnimationFrame(tick); else burst.current = null;
  };
  const kick = (b: Burst) => { if (!b.raf) { b.t = performance.now(); b.raf = requestAnimationFrame(tick); } };
  /** 이 시점의 몸짓 (이어 가는 것이 있으면 그것) */
  const grab = (tg: CameraEditTarget): Burst | null => {
    const cur = burst.current;
    if (cur && cur.target.sceneId === tg.sceneId && cur.target.side === tg.side) return cur;
    stop();
    const o = orbitStart(live.current.s, tg.sceneId, tg.side, bounds); if (!o) return null;
    const b: Burst = { key: `camera-orbit:${tg.sceneId}:${tg.side}:${++burstId}`, target: tg, base: o.base, state: o.state, pending: NO_MOVE, pointers: new Map(), down: null, started: !!live.current.target, raf: 0, t: 0, last: '', reduced: reducedMotion() };
    burst.current = b; return b;
  };
  const push = (b: Burst, m: OrbitPending) => { b.pending = orbitSum(b.pending, m); kick(b); };

  const begin = (e: RPointerEvent<HTMLDivElement>) => {
    const mouse = e.pointerType === 'mouse';
    // 보기 상태에서는 왼쪽 단추 · 손가락만 편집을 연다 (오른쪽 단추는 브라우저 메뉴 그대로)
    if (locked || (mouse && (target ? e.button > 2 : e.button !== 0))) return;
    const tg = target ?? { sceneId: st.sceneId, side: sideAt(st, frame) };
    const b = grab(tg); if (!b) return;
    const mode: DragMode = !mouse ? 'rotate' : e.button === 2 || e.shiftKey || e.ctrlKey || e.metaKey ? 'pan' : e.button === 1 ? 'zoom' : 'rotate';
    b.pending = NO_MOVE; // 붙잡으면 남은 관성은 멈춘다
    b.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, mode });
    if (b.pointers.size === 1) b.down = { x: e.clientX, y: e.clientY };
    // 보기 상태에서 두 손가락으로 시작해도 편집을 연다
    if (b.pointers.size === 2 && !b.started) { b.started = true; live.current.onEdit(tg); }
    layer.current?.setPointerCapture(e.pointerId);
    if (mouse && e.button === 1) e.preventDefault(); // 가운데 단추의 자동 스크롤
    if (target) layer.current?.focus({ preventScroll: true }); // 키보드로도 이어서 (포인터 이벤트의 preventDefault는 포커스를 옮기지 않는다)
    kick(b);
  };
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    const b = burst.current; const p = b?.pointers.get(e.pointerId); if (!b || !p) return;
    const r = rect();
    if (b.pointers.size >= 2) {
      // 두 손가락: 사이가 벌어지면 가까이, 가운데가 움직이면 옮기기
      const read = () => { const [a, c] = [...b.pointers.values()]; return a && c ? { d: Math.hypot(a.x - c.x, a.y - c.y), x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 } : null; };
      const before = read(); p.x = e.clientX; p.y = e.clientY; const after = read(); if (!before || !after) return;
      push(b, orbitSum(pinchMove(after.d, before.d), panMove((after.x - before.x) / r.width, (after.y - before.y) / r.height)));
      return;
    }
    if (!b.started) {
      if (!b.down || Math.hypot(e.clientX - b.down.x, e.clientY - b.down.y) < OPEN_SLOP_PX) return;
      b.started = true; live.current.onEdit(b.target); // 미리보기를 끌면 편집 시작 (재생 위치가 컷 앞 절반이면 시작 시점, 뒤 절반이면 끝)
    }
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    push(b, p.mode === 'pan' ? panMove(dx / r.width, dy / r.height) : p.mode === 'zoom' ? wheelMove(dy) : rotateMove(dx, dy, r.height));
  };
  const end = (e: RPointerEvent<HTMLDivElement>) => {
    const b = burst.current; if (!b || !b.pointers.delete(e.pointerId)) return;
    if (!b.pointers.size) b.down = null; // 남은 관성은 루프가 마저 쓴다
  };
  wheelRef.current = (e: WheelEvent) => {
    if (!target || locked) return;
    e.preventDefault();
    // 줄 · 쪽 단위(deltaMode 1 · 2)는 px로
    const px = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
    const b = grab(target); if (b) push(b, wheelMove(px, e.ctrlKey));
  };
  const fit = () => {
    if (!target || locked) return;
    stop();
    apply((x) => setCameraView(x, target.sceneId, target.side, { size: viewSizeFor(x, target.sceneId, target.side, 'fit', bounds), pan: [0, 0] }, bounds));
  };
  const keys = (e: RKeyboardEvent<HTMLDivElement>) => {
    if (!target || locked || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Home') { e.preventDefault(); e.stopPropagation(); fit(); return; }
    const m = keyMove(e.key, e.shiftKey); if (!m) return;
    e.preventDefault(); e.stopPropagation(); // 화살표가 재생 위치 · 스크롤로도 가지 않게
    const b = grab(target); if (b) push(b, m);
  };

  // 끌기 층은 보기 · 편집 모두 같은 자리의 같은 요소 — 끌어서 편집을 시작해도 잡은 포인터가 이어진다. 글자는 그 위의 글자 층이 먼저 받는다 (빈 곳을 끌면 카메라).
  // 편집 중에는 키보드로도 같은 일을 한다 (화살표 = 돌리기, Shift + 화살표 = 옮기기, + − = 확대, Home = 맞추기)
  const editing = !!target && !locked;
  return <>
    <div ref={layer} className="lf-mcv-stage__hit" data-editing={target ? '' : undefined} data-side={target?.side} data-locked={locked || undefined} data-testid="camera-drag"
      {...(editing
        ? { role: 'application', tabIndex: 0, 'aria-label': t('Camera view'), 'aria-describedby': helpId, 'aria-keyshortcuts': 'ArrowLeft ArrowRight ArrowUp ArrowDown Shift+ArrowLeft Shift+ArrowRight Shift+ArrowUp Shift+ArrowDown + - Home' }
        : { 'aria-hidden': true })}
      onPointerDown={begin} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end} onDoubleClick={fit} onKeyDown={keys} onContextMenu={(e) => { if (target) e.preventDefault(); }} />
    {editing && <span id={helpId} className="lf-visually-hidden">{t('Arrow keys turn the camera around the model. Shift and arrow keys move it. Plus and minus zoom. Home fits the model.')}</span>}
    {!target && st.state === 'error' && <NeedsLook t={t} s={s} />}
  </>;
}

/** 편집하지 않을 때, 정한 시점을 쓰지 못하는 컷(그 컷은 Auto로 돈다)이면 미리보기 위 작은 이름표 하나 — 그 밖의 상태는 말하지 않는다 */
function NeedsLook({ t, s }: { t: T; s: ProjectSnapshot }) {
  const z = safeZoneRect(s.aspect);
  return (
    <div className="lf-mcv-guide" data-testid="camera-guide" data-state="error" aria-hidden>
      <span className="lf-mcv-pill" data-tone="warn" style={{ position: 'absolute', left: `${(z.x + 0.02) * 100}%`, top: `${z.y * 0.45 * 100}%` }}><TriangleAlert size={12} />{t('Camera: Needs a look')}</span>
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
