// Quick "Camera path" (편집기 D9 · ED13~ED17 데스크톱, EDM06 · EDM07 폰): Make it yours › Details의 디테일 칸 아래 · 정면 위.
// 컷 번호 칩으로 컷을 고르고, 컷마다 From(위에서 본 십자 + 높이) → To(모델 전체 · 디테일 칸). 머리 배지 = Auto · Set by you · Needs a look.
// 편집은 스냅샷 동작 하나 (되돌리기 한 단계 — media-scene camera-path-edit setCameraPath · resetCameraPath). 미리보기 · 내보내기는 같은 evaluate()가 경로를 얹는다.
// 폰은 From · To를 누르면 "Camera path · Cut n" 시트 (패널 + 고르기)
import { ArrowRight, Box, Check, ChevronDown, CircleDot, Crosshair, Flag, Info, Loader2, Lock, Pencil, RotateCcw, Route, Sparkles, TriangleAlert } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { Button, Dialog, Popover } from '@/ui';
import { useT, type T } from '@/lib/i18n';
import {
  CAMERA_HEIGHTS, CAMERA_SIDES, cameraCuts, cameraPathOf, detailSlots, groupKey, resetCameraPath, safeZoneRect, setCameraPath, setSpotOn, sortedScenes,
  type Bounds, type CameraFrom, type CameraHeight, type CameraPathView, type CameraSide, type CameraTo, type CameraToPick, type ModelFacts, type OpResult, type ProjectSnapshot,
} from '@api/lib/media-scene';
import '@/styles/media-camera.css';

const SIDE_NAME: Record<CameraSide, string> = { front: 'Front', right: 'Right', back: 'Back', left: 'Left' };
const HEIGHT_NAME: Record<CameraHeight, string> = { above: 'Above', level: 'Level', below: 'Below' };
const HEIGHT_PHRASE: Record<CameraHeight, string> = { above: 'a little above', level: 'at eye level', below: 'a little below' };

/** "Right, above" (트리거 · 미리보기 시작 표시) */
export const fromLabel = (t: T, f: CameraFrom) => t('{side}, {height}', { side: t.ctx(SIDE_NAME[f.side], 'side'), height: t.ctx(HEIGHT_NAME[f.height].toLowerCase(), 'height') });
/** 끝 묶음의 이름 (없으면 그 칸 번호 · 칸이 없으면 "Detail spot") */
export function toName(t: T, s: ProjectSnapshot, to: Extract<CameraTo, { kind: 'spot' }>): string {
  if (to.name) return to.name;
  const slot = detailSlots(s).find((x) => x.chosen && groupKey(x.chosen.targetIds) === groupKey(to.focus.targetIds));
  return slot ? t('Detail {n}', { n: slot.spot + 1 }) : t('Detail spot');
}

type Props = {
  s: ProjectSnapshot; facts: ModelFacts | null;
  /** 모델 정보의 상자 (evaluate와 같은 것) — 없으면 아직 읽는 중 */
  bounds: Bounds | null;
  /** 3D 모델이 아직 변환 · 불러오는 중 */
  loading: boolean;
  frame: number;
  apply: (r: OpResult) => void;
  onScene: (frame: number) => void;
  phone?: boolean;
};

export function CameraPath({ s, facts, bounds, loading, frame, apply, onScene, phone }: Props) {
  const t = useT();
  const uid = useId().replace(/[^A-Za-z0-9-]/g, '');
  const cuts = cameraCuts(s);
  const [picked, setPicked] = useState<string | null>(null);
  const [pick, setPick] = useState<'from' | 'to' | null>(null);
  const headId = `${uid}-head`;

  // 비어 있음 (사진 · 영상만): 겨눌 3D 모델이 없다
  if (!cuts.length) {
    return (
      <section className="lf-mcam" data-testid="camera-path" data-state="empty" aria-labelledby={headId}>
        <div className="lf-mcam__head"><h3 id={headId} className="lf-mi-label">{t('Camera path')}</h3></div>
        <p className="lf-mcam__note"><Info size={16} aria-hidden />{t('Camera paths need a 3D model. This video uses photos, so there is nothing to aim. Add a model in Fine-tune to use it.')}</p>
      </section>
    );
  }
  // 읽는 중 (변환 중 · 모델 정보를 아직 못 받았다): 모든 컷은 Auto
  if (loading || !bounds) {
    return (
      <section className="lf-mcam" data-testid="camera-path" data-state="loading" aria-labelledby={headId} aria-busy="true">
        <div className="lf-mcam__head"><h3 id={headId} className="lf-mi-label">{t('Camera path')}</h3></div>
        <div className="lf-mcam__cuts" aria-hidden>{cuts.map((c) => <span key={c.sceneId} className="lf-mcam__cut lf-mcam__cut--ghost" />)}</div>
        <p className="lf-mcam__note" role="status"><Loader2 size={16} className="lf-spin" aria-hidden />{t('Reading your model… Camera paths unlock when it is ready. Until then every cut uses Auto.')}</p>
      </section>
    );
  }

  const views = new Map(cuts.map((c) => [c.sceneId, cameraPathOf(s, c.sceneId, { bounds })]));
  const at = sortedScenes(s.scenes).find((x) => frame >= x.startFrame && frame < x.startFrame + x.durationFrames);
  const cut = cuts.find((c) => c.sceneId === picked) ?? cuts.find((c) => c.sceneId === at?.id) ?? cuts[0]!;
  const v = views.get(cut.sceneId)!;
  // 배지: 오류가 하나라도 있으면 Needs a look, 경로가 실제로 도는 컷이 있으면 Set by you, 고른 경로가 키프레임(Fine-tune)에 막힌 컷만 있으면 Locked by keyframes
  const states = [...views.values()].map((x) => (x?.state === 'keyframes' && (x.from || x.to) ? 'locked' : x?.state));
  const overall: BadgeState = states.includes('error') ? 'error' : states.includes('set') ? 'set' : states.includes('locked') ? 'locked' : 'auto';
  const edit = (patch: Parameters<typeof setCameraPath>[2]) => apply(setCameraPath(s, cut.sceneId, patch, facts));
  const choose = (c: (typeof cuts)[number]) => { setPicked(c.sceneId); const sc = s.scenes.find((x) => x.id === c.sceneId); if (sc) onScene(sc.startFrame); };

  const panel = (
    <CutPanel t={t} s={s} v={v} n={cut.n} name={t(cut.name)} uid={uid} facts={facts} pick={pick} setPick={setPick} phone={!!phone}
      onReset={() => apply(resetCameraPath(s, cut.sceneId))}
      onSpotOn={(spot) => apply(setSpotOn(s, spot, true, facts))}
      from={<FromPicker t={t} v={v} onPick={(from) => edit({ from })} />}
      to={<ToPicker t={t} s={s} v={v} facts={facts} onPick={(to) => edit({ to })} />} />
  );
  return (
    <section className="lf-mcam" data-testid="camera-path" data-state={overall} data-cut={cut.sceneId} data-cut-state={v.state} aria-labelledby={headId}>
      <div className="lf-mcam__head">
        <h3 id={headId} className="lf-mi-label">{t('Camera path')}</h3>
        <StateBadge t={t} state={overall} />
      </div>
      <div className="lf-mcam__cuts" role="group" aria-label={t('Cut to steer')}>
        {cuts.map((c) => {
          const cv = views.get(c.sceneId);
          return (
            <button key={c.sceneId} type="button" className="lf-mcam__cut" aria-pressed={c.sceneId === cut.sceneId} data-scene={c.sceneId} data-set={c.set || undefined} data-error={cv?.state === 'error' || undefined}
              aria-label={[t('Cut {n} · {name}', { n: c.n, name: t(c.name) }), c.set ? (cv?.state === 'error' ? t.ctx('Needs a look', 'camera') : t(cv?.state === 'keyframes' ? 'Locked by keyframes' : 'Set by you')) : null].filter(Boolean).join(' · ')}
              onClick={() => choose(c)}>{c.n}</button>
          );
        })}
      </div>
      {panel}
      {phone && pick && (
        <Dialog open onOpenChange={(o) => { if (!o) setPick(null); }} title={t('Camera path · Cut {n}', { n: cut.n })} closeLabel={t('Close')} className="lf-mq-sheet lf-mcam-sheet"
          footer={<Button variant="primary" fullWidth onClick={() => setPick(null)}>{t('Done')}</Button>}>
          <div className="lf-mcam lf-mcam--sheet" data-testid="camera-path-sheet">
            <div className="lf-mcam__head"><span className="lf-mi-label">{t('Camera path')}</span><StateBadge t={t} state={v.state === 'keyframes' ? (v.from || v.to ? 'locked' : 'auto') : v.state} /></div>
            <CutPanel t={t} s={s} v={v} n={cut.n} name={t(cut.name)} uid={`${uid}-sheet`} facts={facts} pick={pick} setPick={setPick} phone inSheet
              onReset={() => apply(resetCameraPath(s, cut.sceneId))} onSpotOn={(spot) => apply(setSpotOn(s, spot, true, facts))} from={null} to={null} />
            {pick === 'from' ? <FromPicker t={t} v={v} onPick={(from) => edit({ from })} /> : <ToPicker t={t} s={s} v={v} facts={facts} onPick={(to) => edit({ to })} />}
          </div>
        </Dialog>
      )}
    </section>
  );
}

type BadgeState = 'auto' | 'set' | 'error' | 'locked';
function StateBadge({ t, state }: { t: T; state: BadgeState }) {
  if (state === 'locked') return <span className="lf-mcam__badge" data-tone="locked" data-testid="camera-path-badge"><Lock size={14} aria-hidden />{t('Locked by keyframes')}</span>;
  if (state === 'error') return <span className="lf-mcam__badge" data-tone="warn" data-testid="camera-path-badge"><TriangleAlert size={14} aria-hidden />{t.ctx('Needs a look', 'camera')}</span>;
  if (state === 'set') return <span className="lf-mcam__badge" data-tone="set" data-testid="camera-path-badge"><Pencil size={14} aria-hidden />{t('Set by you')}</span>;
  return <span className="lf-mcam__badge" data-testid="camera-path-badge"><Sparkles size={14} aria-hidden />{t('Auto')}</span>;
}

/** 고른 컷: "Cut 3 · Lorry" · From → To · 안내 한 줄 · 되돌리기 (오류면 칸 켜기) */
function CutPanel({ t, s, v, n, name, uid, facts, pick, setPick, phone, inSheet, onReset, onSpotOn, from, to }: {
  t: T; s: ProjectSnapshot; v: CameraPathView; n: number; name: string; uid: string; facts: ModelFacts | null;
  pick: 'from' | 'to' | null; setPick: (p: 'from' | 'to' | null) => void; phone: boolean; inSheet?: boolean;
  onReset: () => void; onSpotOn: (spot: number) => void; from: ReactNode; to: ReactNode;
}) {
  const locked = v.state === 'keyframes';
  const err = v.state === 'error' ? v.problem : null;
  const toErr = err === 'spot-off' || err === 'spot-gone';
  const spotTo = v.to?.kind === 'spot' ? v.to : null;
  const spotName = spotTo ? toName(t, s, spotTo) : '';
  const fromText = v.from ? fromLabel(t, v.from) : t('Auto');
  const toText = !v.to ? t('Auto') : v.to.kind === 'model' ? t('Whole model') : err === 'spot-off' ? t('{name}, off', { name: spotName }) : spotName;
  const offSlot = err === 'spot-off' && spotTo ? detailSlots(s).find((x) => x.chosen && groupKey(x.chosen.targetIds) === groupKey(spotTo.focus.targetIds) && !x.on) ?? null : null;
  // own = 스스로 여닫는다 (폰 시트). 팝오버 안이면 여닫기 · aria는 Popover가 붙인다
  const trigger = (which: 'from' | 'to', text: string, bad: boolean, own: boolean) => (
    <button type="button" className="lf-mcam__select" id={`${uid}-${which}`} aria-labelledby={`${uid}-${which}-l ${uid}-${which}`}
      data-testid={`camera-${which}`} data-bad={bad || undefined} disabled={locked}
      {...(own ? { 'aria-haspopup': 'dialog' as const, 'aria-expanded': pick === which, onClick: () => setPick(pick === which && !inSheet ? null : which) } : {})}>
      <span className="lf-clamp1">{text}</span><ChevronDown size={16} aria-hidden />
    </button>
  );
  // 데스크톱: 트리거에 붙는 팝오버, 폰: 시트 (CameraPath가 띄운다)
  const field = (which: 'from' | 'to', text: string, bad: boolean, body: ReactNode) => (
    <div className="lf-mcam__field">
      <span className="lf-mcam__lab" id={`${uid}-${which}-l`}>{which === 'from' ? t('From') : t('To')}</span>
      {phone || inSheet || !body ? trigger(which, text, bad, true) : (
        <Popover trigger={trigger(which, text, bad, false)} open={pick === which} onOpenChange={(o) => setPick(o ? which : null)} width={300} placement="bottom-start"
          aria-label={which === 'from' ? t.ctx('Start from', 'camera') : t('End on')} className="lf-mcam-pop">{body}</Popover>
      )}
    </div>
  );
  let note: ReactNode;
  if (locked) note = <><Info size={16} aria-hidden />{t('This cut has camera keyframes from Fine-tune. They decide the camera here.')}</>;
  else if (err) note = <><TriangleAlert size={16} aria-hidden className="lf-mcam__warn" />{
    err === 'spot-off' ? t('{name} is turned off in Detail spots, so this cut uses Auto for now. Turn {name} on, or pick another end.', { name: spotName })
      : err === 'spot-gone' ? t('{name} isn’t in Detail spots anymore, so this cut uses Auto for now. Pick another end.', { name: spotName })
        : err === 'inside-model' ? t('From here the camera would go inside the model, so this cut uses Auto for now. Pick another start or height.')
          : t('With this path the model would leave the frame, so this cut uses Auto for now. Pick another start or end.')}</>;
  else if (v.state === 'set') {
    const start = v.from ? t('Starts from the {side}, {height}.', { side: t.ctx(v.from.side, 'where'), height: t(HEIGHT_PHRASE[v.from.height]) }) : t('Auto picks where it starts.');
    const end = !v.to ? t('Auto picks where it ends.') : v.to.kind === 'model' ? t('Ends on the whole model.') : t('Ends close on {name}.', { name: spotName });
    note = <><Route size={16} aria-hidden />{`${start} ${end} ${t('The dotted path in the preview shows the move.')}`}</>;
  } else note = <><Sparkles size={16} aria-hidden />{t('Auto picks where the camera starts and where it ends for this cut. Set From and To only if you want to steer it.')}</>;
  return (
    <div className="lf-mcam__panel">
      <p className="lf-mcam__cutname" data-testid="camera-cut-name">{t('Cut {n} · {name}', { n, name })}</p>
      <div className="lf-mcam__pair">
        {field('from', fromText, err === 'inside-model', from)}
        <ArrowRight size={16} aria-hidden className="lf-mcam__arrow" />
        {field('to', toText, toErr, to)}
      </div>
      <p className="lf-mcam__note" data-testid="camera-path-note" {...(err ? { role: 'alert' } : {})}>{note}</p>
      <div className="lf-mcam__actions">
        {offSlot && facts && <Button size={phone ? 'lg' : 'md'} variant="secondary" onClick={() => onSpotOn(offSlot.spot)} data-testid="camera-spot-on">{t('Turn {name} on', { name: spotName })}</Button>}
        <Button size={phone ? 'lg' : 'md'} variant={v.state === 'auto' ? 'ghost' : 'secondary'} leadingIcon={<RotateCcw size={14} />} disabled={v.state === 'auto' || locked}
          onClick={onReset} data-testid="camera-reset">{t('Reset to auto')}</Button>
      </div>
    </div>
  );
}

/** From (ED15 · EDM07): 위에서 본 십자 (뒤 · 왼쪽 · 오른쪽 · 앞) + 높이 + Use auto */
function FromPicker({ t, v, onPick }: { t: T; v: CameraPathView; onPick: (from: CameraFrom | null) => void }) {
  const now = v.from;
  return (
    <div className="lf-mcam-pick" data-testid="camera-from-picker">
      <div className="lf-stack" style={{ gap: 4 }}>
        <b className="lf-mcam-pick__t">{t.ctx('Start from', 'camera')}</b>
        <span className="lf-caption">{t('Where the camera begins, looking at the model from above.')}</span>
      </div>
      <div className="lf-mcam-cross" role="group" aria-label={t.ctx('Start from', 'camera')}>
        {CAMERA_SIDES.map((side) => (
          <button key={side} type="button" className="lf-mcam-cross__b" data-side={side} aria-pressed={now?.side === side}
            onClick={() => onPick({ side, height: now?.height ?? v.suggested.height })}>
            {now?.side === side && <Check size={16} aria-hidden />}{t.ctx(SIDE_NAME[side], 'side')}
          </button>
        ))}
        <span className="lf-mcam-cross__model" aria-hidden><Box size={18} /></span>
      </div>
      <span className="lf-mi-label">{t('Height')}</span>
      <div className="lf-mcam-seg" role="group" aria-label={t('Height')}>
        {CAMERA_HEIGHTS.map((h) => (
          <button key={h} type="button" aria-pressed={now?.height === h} data-height={h} onClick={() => onPick({ side: now?.side ?? v.suggested.side, height: h })}>{t.ctx(HEIGHT_NAME[h], 'height')}</button>
        ))}
      </div>
      <div className="lf-mcam-pick__foot">
        <Button size="md" variant="ghost" leadingIcon={<Sparkles size={14} />} aria-pressed={!now} onClick={() => onPick(null)} data-testid="camera-from-auto">{t('Use auto')}</Button>
        <span className="lf-caption">{t('Changes apply right away')}</span>
      </div>
    </div>
  );
}

/** To (ED16): 모델 전체 · 디테일 칸들 (꺼진 칸도 — 고르면 오류 상태) + Use auto · 제안 */
function ToPicker({ t, s, v, facts, onPick }: { t: T; s: ProjectSnapshot; v: CameraPathView; facts: ModelFacts | null; onPick: (to: CameraToPick | null) => void }) {
  const slots = detailSlots(s).filter((x) => x.chosen);
  const nowKey = v.to?.kind === 'spot' ? groupKey(v.to.focus.targetIds) : null;
  const sug = v.suggested.to;
  const sugName = sug.kind === 'model' ? t('Whole model') : sug.name ?? t('Detail spot');
  return (
    <div className="lf-mcam-pick" data-testid="camera-to-picker">
      <div className="lf-stack" style={{ gap: 4 }}>
        <b className="lf-mcam-pick__t">{t('End on')}</b>
        <span className="lf-caption">{t('Where the camera finishes. Details come from Detail spots.')}</span>
      </div>
      <ul className="lf-mcam-ends" aria-label={t('End on')}>
        <li><button type="button" className="lf-mcam-end" aria-pressed={v.to?.kind === 'model'} data-end="model" onClick={() => onPick({ kind: 'model' })}>
          <span className="lf-mcam-end__icon" aria-hidden><Box size={18} /></span><span className="lf-clamp1">{t('Whole model')}</span>{v.to?.kind === 'model' && <Check size={16} aria-hidden />}
        </button></li>
        {slots.map((x) => {
          const key = groupKey(x.chosen!.targetIds);
          const name = x.chosen!.name ?? t('Detail {n}', { n: x.spot + 1 });
          return (
            <li key={x.spot}><button type="button" className="lf-mcam-end" aria-pressed={nowKey === key} data-end={key} disabled={!facts} onClick={() => onPick({ kind: 'spot', key })}>
              <span className="lf-mcam-end__icon" aria-hidden><Crosshair size={18} /></span>
              <span className="lf-stack" style={{ gap: 0, minWidth: 0 }}><span className="lf-clamp1">{name}</span><span className="lf-caption">{x.on ? t('Detail spot') : t('Detail spot · off')}</span></span>
              {nowKey === key && <Check size={16} aria-hidden />}
            </button></li>
          );
        })}
      </ul>
      <div className="lf-mcam-pick__foot">
        <Button size="md" variant="ghost" leadingIcon={<Sparkles size={14} />} aria-pressed={!v.to} onClick={() => onPick(null)} data-testid="camera-to-auto">{t('Use auto')}</Button>
        <span className="lf-caption">{t('Suggested: {name}', { name: sugName })}</span>
      </div>
    </div>
  );
}

/**
 * 미리보기 위의 카메라 경로 (ED13 · ED14): Auto면 "Camera: Auto" 칩, 고른 경로가 돌면 위에서 본 방향 지도(시작 점 · 도는 점선) ·
 * "Start · right, above" · 끝 대상의 점선 상자와 "End · Lorry" · 둘을 잇는 점선. 화면에만 있다 (내보내기에는 없다).
 * endBox = 이 프레임에서 끝 대상(디테일 묶음 · 모델)이 놓인 자리 (0..1). 키프레임이 이기는 컷 · 모델이 아닌 장면은 아무것도 없다
 */
export function CameraGuide({ s, sceneId, bounds, endBox }: { s: ProjectSnapshot; sceneId: string; bounds: Bounds; endBox: (kind: 'spot' | 'model') => { x: number; y: number; w: number; h: number } | null }) {
  const t = useT();
  const v = cameraPathOf(s, sceneId, { bounds });
  if (!v || v.state === 'keyframes') return null;
  const z = safeZoneRect(s.aspect);
  const pct = (n: number) => `${(n * 100).toFixed(3)}%`;
  if (v.state !== 'set') {
    return (
      <div className="lf-mcam-guide" data-testid="camera-guide" data-state={v.state} aria-hidden>
        <span className="lf-mcam-chip" style={{ left: pct(z.x + 0.02), top: pct(z.y + 0.015) }}><Sparkles size={14} />{t('Camera: Auto')}</span>
      </div>
    );
  }
  const end = v.to ? endBox(v.to.kind) : null;
  const endName = v.to?.kind === 'spot' ? toName(t, s, v.to) : t('Whole model');
  const start = v.from ? { x: z.x + 0.04, y: z.y + z.h * 0.86 } : null;
  // 지도 (64px): 앞 = 아래, 오른쪽 = 오른쪽 (위에서 본 모습 — 방위각 0 = 정면)
  const R = 18, C = 32;
  const pt = (deg: number) => { const a = (deg * Math.PI) / 180; return [C + R * Math.sin(a), C + R * Math.cos(a)] as const; };
  const steps = Math.max(2, Math.ceil(Math.abs(v.map.sweepDeg) / 5) + 1);
  const arc = Array.from({ length: steps }, (_, i) => pt(v.map.startDeg + (v.map.sweepDeg * i) / (steps - 1)).map((n) => n.toFixed(2)).join(',')).join(' ');
  const [sx, sy] = pt(v.map.startDeg); const [ex, ey] = pt(v.map.startDeg + v.map.sweepDeg);
  // 끝 표시는 끝 상자의 오른쪽 아래 모서리에 오른쪽을 맞춘다 (ED14) — 시작 표시(왼쪽 아래)와 겹치지 않게. 안전영역 밖으로 나가지 않게 붙잡는다
  const endTag = end ? { x: Math.min(Math.max(end.x + end.w, z.x + 0.3), z.x + z.w), y: Math.min(end.y + end.h + 0.01, z.y + z.h * 0.78) } : null;
  return (
    <div className="lf-mcam-guide" data-testid="camera-guide" data-state="set" data-start-deg={v.map.startDeg.toFixed(1)} data-sweep-deg={v.map.sweepDeg.toFixed(1)} aria-hidden>
      <span className="lf-mcam-map" style={{ left: pct(z.x + 0.02), top: pct(z.y + 0.015) }} data-testid="camera-map">
        <svg viewBox="0 0 64 64">
          <circle cx={C} cy={C} r={R} fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="1" />
          <rect x={C - 3.5} y={C - 3.5} width="7" height="7" rx="1.5" fill="rgba(255,255,255,0.8)" />
          <text x={C} y="9" textAnchor="middle">{t.ctx('B', 'map')}</text>
          <text x={C} y="62" textAnchor="middle">{t.ctx('F', 'map')}</text>
          <text x="5" y={C + 3} textAnchor="middle">{t.ctx('L', 'map')}</text>
          <text x="59" y={C + 3} textAnchor="middle">{t.ctx('R', 'map')}</text>
          {Math.abs(v.map.sweepDeg) > 0.5 && <polyline points={arc} fill="none" stroke="var(--lefa-orange-400, #f28c38)" strokeWidth="1.5" strokeDasharray="3 2" />}
          <circle cx={ex} cy={ey} r="2.5" fill="none" stroke="var(--lefa-orange-400, #f28c38)" strokeWidth="1.5" />
          <circle cx={sx} cy={sy} r="3.5" fill="var(--lefa-orange-400, #f28c38)" />
        </svg>
      </span>
      {start && end && (
        <svg className="lf-mcam-line" viewBox="0 0 100 100" preserveAspectRatio="none">
          <path d={`M ${start.x * 100} ${start.y * 100} Q ${start.x * 100} ${(end.y + end.h) * 100} ${(end.x + end.w / 2) * 100} ${(end.y + end.h / 2) * 100}`}
            fill="none" stroke="var(--lefa-orange-400, #f28c38)" strokeWidth="1.5" strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />
        </svg>
      )}
      {end && <span className="lf-mcam-end-box" data-testid="camera-end-box" style={{ left: pct(end.x), top: pct(end.y), width: pct(end.w), height: pct(end.h) }} />}
      {end && endTag && <span className="lf-mcam-tag" style={{ left: pct(endTag.x), top: pct(endTag.y), transform: 'translateX(-100%)' }} data-testid="camera-end-tag"><Flag size={12} />{t('End · {name}', { name: endName })}</span>}
      {start && v.from && <span className="lf-mcam-tag" style={{ left: pct(start.x), top: pct(start.y) }} data-testid="camera-start-tag"><CircleDot size={12} />{t('Start · {where}', { where: fromLabel(t, v.from).toLowerCase() })}</span>}
    </div>
  );
}
