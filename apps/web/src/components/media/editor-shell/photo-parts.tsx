// 사진 템플릿의 편집기 부분 (실물 창작자 P1 · D16 B~D): Make it yours의 "Timelapse" / "Before & After" 묶음 · 사진 줄(장면 줄 위) · 사진 고르기 대화 상자 · 갤러리 카드 그림 · 폰 Photos 시트.
// 편집은 모두 껍데기의 edit 하나 (되돌리기 한 단계 · 자동 저장) — 규칙은 media-scene/photo-templates의 순수 함수. 영상 위 Day · Before · After 알약은 evaluate()가 그린다 (미리보기 = 내보내기)
import { ArrowLeft, ArrowRight, ArrowRightLeft, ArrowDown, ArrowUp, Crosshair, FastForward, Flag, GripVertical, Images, Info, ListOrdered, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent as RKeyboardEvent, type PointerEvent as RPointerEvent } from 'react';
import { Button, Dialog, IconButton, SegmentedControl, Switch, useToast } from '@/ui';
import { addMediaProjectBuildLog, listProjectBuildLog } from '@/actions/media-projects';
import { PhotoChooser, type ChooserPhoto } from '@/components/media/PhotoChooser';
import type { QuickFile } from '@/components/media/quick/QuickPreview';
import { useRouter } from '@/lib/navigation';
import type { T } from '@/lib/i18n';
import { PHYSICAL_CONFIG, PHYSICAL_SPEEDS, type PhysicalSpeed } from '@api/lib/media-physical-p1-config';
import { P2_CONFIG } from '@api/lib/media-physical-p2-config';
import { P3_CONFIG } from '@api/lib/media-physical-p3-config';
import {
  addPhotoAssets, assetDate, beforeAfterOf, dayLabelState, detailRevealOf, finalBrickOf, isPhotoTemplate, moveItem, moveTimelapsePhoto, oddShapes, projectPhotoIds, removeTimelapsePhoto, resolveTemplateSlug, sequenceStartFrame,
  setBeforeAfterLabels, setBeforeAfterPhoto, techniqueOf, setStepPhotos, setDetailPhoto, setFinalBrick, setTimelapseDays, setTimelapseHold, setTimelapsePhotos, setTimelapseSpeed, swapBeforeAfter, timelapseOf,
  type OpResult, type ProjectSnapshot,
} from '@api/lib/media-scene';
import { ShootTipsEntry } from '@/components/media/shoot/ShootEntries';
import { useShellContext, type Shell } from './useShell';
import '@/styles/media-physical-p1.css';

/** 지금 템플릿이 사진 템플릿인가 (Timelapse · Before & After 묶음 · 폰 탭 여섯 개 · 길이 칩 숨김) */
export const isPhotoProject = (s: Pick<ProjectSnapshot, 'templateSlug'>): boolean => isPhotoTemplate(resolveTemplateSlug(s.templateSlug));
/** 묶음 · 폰 탭의 이름: Build Timelapse → Timelapse, Before & After → Before & After */
export type PhotoGroupName = 'Timelapse' | 'Before & After' | 'Focus points' | 'Final Brick' | 'Steps';
export const photoGroupName = (s: Pick<ProjectSnapshot, 'templateSlug'>): PhotoGroupName => {
  const slug = resolveTemplateSlug(s.templateSlug);
  return slug === 'before-after' ? 'Before & After' : slug === 'detail-reveal' ? 'Focus points' : slug === 'final-brick' ? 'Final Brick' : slug === 'technique-tutorial' || slug === 'photo-carousel' ? 'Steps' : 'Timelapse';
};
/** 폰 아래 탭의 이름 (임시 — 주인이 정한다): 묶음 이름이 길면 줄인다 */
export const photoTabName = (s: Pick<ProjectSnapshot, 'templateSlug'>): 'Timelapse' | 'Before & After' | 'Focus' | 'Final' | 'Steps' => {
  const g = photoGroupName(s); return g === 'Focus points' ? 'Focus' : g === 'Final Brick' ? 'Final' : g;
};

/** 묶음 · 폰 탭의 아이콘 */
export const photoGroupIcon = (s: Pick<ProjectSnapshot, 'templateSlug'>, size: number) => {
  const g = photoGroupName(s);
  return g === 'Steps' ? <ListOrdered size={size} /> : g === 'Before & After' ? <Images size={size} /> : g === 'Focus points' ? <Crosshair size={size} /> : g === 'Final Brick' ? <Flag size={size} /> : <FastForward size={size} />;
};

const dayText = (t: T, d: string | null | undefined) => (d ? t.date(`${d}T00:00:00Z`, { month: 'short', day: 'numeric', timeZone: 'UTC' }) : '');
const urlOf = (files: Record<string, QuickFile>, id: string | null | undefined) => (id ? files[id]?.url ?? null : null);
/** 사진 한 장 · 사진 수 · 장당 시간 · 합계 한 줄: "18 photos · 0.25 s each · 4.5 s" */
const eachText = (n: number) => String(Math.round(n * 100) / 100);

/** 닫힌 머리글 한 줄: "Medium · 18 photos · day labels" · "Nov 3 → Dec 4" */
export function photoSummary(sh: Pick<Shell, 't' | 's'>): string | null {
  const { t, s } = sh;
  const tl = timelapseOf(s);
  if (tl) {
    const speed = tl.speed ? t(({ slow: 'Slow', medium: 'Medium', fast: 'Fast' } as const)[tl.speed]) : `${eachText(1 / tl.hz)} s`;
    return [speed, t.plural(tl.photos.length, 'photo'), tl.days ? t('day labels') : null].filter(Boolean).join(' · ');
  }
  const tq = techniqueOf(s);
  if (tq) return [t.plural(tq.steps.length, 'step'), tq.numberStyle === 'plain' ? '1' : tq.numberStyle === 'of' ? '1 / 5' : t('Step {n}', { n: 1 }), tq.ending === 'instructions' ? t('instructions link') : tq.ending === 'custom' ? t('own closing line') : t('free technique')].join(' · ');
  const dr = detailRevealOf(s);
  if (dr) return [t('Points · {n} of {max}', { n: dr.points.length, max: P2_CONFIG.focus.maxPoints }), t('{n} s', { n: eachText(dr.holdS) })].join(' · ');
  const fb = finalBrickOf(s);
  if (fb) return [fb.clipId ? t('{n}×', { n: fb.rate }) : null, t('{n} s', { n: Math.round((s.durationFrames / s.fps) * 10) / 10 })].filter(Boolean).join(' · ');
  const ba = beforeAfterOf(s);
  if (ba) return [ba.beforeId ? dayText(t, assetDate(s, ba.beforeId)) || t.ctx('Before', 'scene') : t.ctx('Before', 'scene'), ba.afterId ? dayText(t, assetDate(s, ba.afterId)) || t.ctx('After', 'scene') : t.ctx('After', 'scene')].join(' → ');
  return null;
}

/* ── 편집 한 번: 껍데기의 edit에 "고친 뒤 미리보기를 어디로"를 더한다 */
export function useRun() {
  const sh = useShellContext(); const { edit, play } = sh;
  /** op를 돌리고 (되돌리기 한 단계) 고친 스냅샷에서 seekTo가 정한 프레임으로 미리보기를 옮긴다 */
  return (op: (x: ProjectSnapshot) => OpResult, seekTo?: (x: ProjectSnapshot) => number | null, coalesceKey?: string) => {
    let after: ProjectSnapshot | null = null;
    edit((x) => { const r = op(x); if (r.ok) after = r.snapshot; return r; }, coalesceKey);
    if (after && seekTo) { const f = seekTo(after); if (f !== null) play.seek(f); }
  };
}
/** 고친 뒤 그 번째 사진이 처음 나오는 프레임 (장면 시작 + 사진 시작) */
const photoFrame = (index: number) => (x: ProjectSnapshot): number | null => {
  const t = timelapseOf(x); if (!t) return null;
  return t.seq.startFrame + Math.min(t.seq.durationFrames - 1, sequenceStartFrame({ hz: t.hz }, Math.max(0, Math.min(t.photos.length - 1, index)), x.fps)) + 1;
};
const seqStart = (x: ProjectSnapshot): number | null => timelapseOf(x)?.seq.startFrame ?? null;

/** 위/아래 · 앞/뒤 · 지우기 단추 줄 (사진 하나) */
function PhotoActions({ index, count, vertical, onMove, onRemove, size }: { index: number; count: number; vertical?: boolean; onMove: (to: number) => void; onRemove: () => void; size: 'md' | 'lg' }) {
  const { t } = useShellContext();
  return (
    <span className="lf-p1-acts">
      <IconButton size={size} variant="secondary" aria-label={t('Move earlier')} icon={vertical ? <ArrowUp size={16} /> : <ArrowLeft size={16} />} disabled={index <= 0} onClick={() => onMove(index - 1)} data-testid="photo-earlier" />
      <IconButton size={size} variant="secondary" aria-label={t('Move later')} icon={vertical ? <ArrowDown size={16} /> : <ArrowRight size={16} />} disabled={index >= count - 1} onClick={() => onMove(index + 1)} data-testid="photo-later" />
      <IconButton size={size} variant="secondary" aria-label={t('Remove from video')} icon={<Trash2 size={16} />} disabled={count <= 1} onClick={onRemove} data-testid="photo-remove" />
    </span>
  );
}

/* ── 끌어서 순서 바꾸기 (포인터) + 키보드 (Space로 집기 · 방향키로 한 칸 · Space로 놓기 · Esc로 취소) */
export function useReorder(count: number, axis: 'x' | 'y', onDrop: (from: number, to: number) => void, announce: (from: number, to: number) => void) {
  const t = useShellContext().t;
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  const [held, setHeld] = useState<{ from: number; to: number } | null>(null);
  const items = useRef<(HTMLElement | null)[]>([]);
  const target = (e: { clientX: number; clientY: number }) => {
    let best = 0; let dist = Infinity;
    items.current.forEach((el, i) => { if (!el) return; const r = el.getBoundingClientRect(); const c = axis === 'x' ? r.left + r.width / 2 : r.top + r.height / 2; const d = Math.abs((axis === 'x' ? e.clientX : e.clientY) - c); if (d < dist) { dist = d; best = i; } });
    return best;
  };
  /** i = 원래 번호(집은 사진), pos = 지금 보이는 자리 (끄는 동안 목록이 옮겨 보인다 — 놓일 자리는 보이는 자리로 잰다) */
  const props = (i: number, pos: number = i) => ({
    ref: (el: HTMLElement | null) => { items.current[pos] = el; },
    onPointerDown: (e: RPointerEvent<HTMLElement>) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const el = e.currentTarget; const x0 = e.clientX; const y0 = e.clientY; let moved = false;
      const move = (m: PointerEvent) => { if (!moved && Math.hypot(m.clientX - x0, m.clientY - y0) < 6) return; moved = true; setDrag({ from: i, to: target(m) }); };
      const up = (m: PointerEvent) => {
        removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
        if (moved) { const to = target(m); setDrag(null); if (to !== i) onDrop(i, to); }
      };
      addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
      void el;
    },
    onKeyDown: (e: RKeyboardEvent<HTMLElement>) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        if (held) { const h = held; setHeld(null); if (h.to !== h.from) onDrop(h.from, h.to); } else setHeld({ from: i, to: i });
        return;
      }
      if (!held) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setHeld(null); return; }
      const d = e.key === (axis === 'x' ? 'ArrowRight' : 'ArrowDown') ? 1 : e.key === (axis === 'x' ? 'ArrowLeft' : 'ArrowUp') ? -1 : 0;
      if (!d) return;
      e.preventDefault(); e.stopPropagation();
      const to = Math.max(0, Math.min(count - 1, held.to + d)); setHeld({ from: held.from, to }); announce(held.from, to);
    },
    onBlur: () => setHeld(null),
    'aria-roledescription': t('Drag to reorder'),
    'data-held': held && held.from === i ? '' : undefined,
  });
  /** 끄는 동안(또는 집은 동안) 놓일 자리 */
  const over = drag ?? held;
  return { props, over, dragging: drag };
}

/* ── 사진 한 장의 타일 (번호 · 날짜 · 모양 표시) */
function Tile({ url, n, date, odd, current, children }: { url: string | null; n: number; date?: string | null; odd?: boolean; current?: boolean; children?: React.ReactNode }) {
  const { t } = useShellContext();
  return (
    <>
      {url ? <img src={url} alt="" draggable={false} /> : null}
      <span className="lf-p1-tile__n" aria-hidden>{n}</span>
      {date ? <span className="lf-p1-tile__d" aria-hidden>{dayText(t, date)}</span> : null}
      {odd ? <span className="lf-p1-tile__odd" title={t('Different shape')} aria-label={t('Different shape')} role="img" /> : null}
      {current ? <span className="lf-p1-tile__cur" aria-hidden /> : null}
      {children}
    </>
  );
}

/** 모양이 다른 사진의 번호 (모르는 사진은 건너뛴다) */
function useOdd(ids: string[]): Set<number> {
  const { files } = useShellContext();
  return useMemo(() => new Set(oddShapes(ids.map((id) => (files[id] ? { width: files[id]!.width ?? null, height: files[id]!.height ?? null } : null)))), [ids, files]); // eslint-disable-line react-hooks/exhaustive-deps
}

/* ── Timelapse 묶음 (C1 · C3 · CM1) */
export function TimelapseBody({ onPhotos }: { onPhotos?: () => void } = {}) {
  const sh = useShellContext(); const { t, s, files } = sh;
  const run = useRun(); const [choose, setChoose] = useState(false);
  const [sel, setSel] = useState(0);
  const tl = timelapseOf(s);
  const ids = tl?.photos ?? [];
  const odd = useOdd(ids);
  useEffect(() => { if (sel > ids.length - 1) setSel(Math.max(0, ids.length - 1)); }, [ids.length, sel]);
  if (!tl) return null;
  const day = dayLabelState(s, ids);
  const total = tl.seq.durationFrames / s.fps;
  const dayWhy = day.ok ? null : day.reason === 'no-dates' ? t('Needs photos from your Build Log, which have dates.') : t('Photos are not in date order.');
  const each = 1 / tl.hz;
  return (
    <div className="lf-p1" data-testid="photos-body">
      <div className="lf-p1-sec">
        <span className="lf-mi-label" id="p1-speed">{t('Speed')}</span>
        <SegmentedControl<PhysicalSpeed> aria-label={t('Speed')} size="md" fullWidth value={tl.speed ?? 'medium'}
          options={PHYSICAL_SPEEDS.map((k) => ({ value: k, label: t(({ slow: 'Slow', medium: 'Medium', fast: 'Fast' } as const)[k]) }))}
          onValueChange={(v) => { if (v !== tl.speed) run((x) => setTimelapseSpeed(x, v), seqStart); }} />
        <span className="lf-caption" data-testid="photos-speed-line">{t('{n} photos · {each} s each · {total} s', { n: ids.length, each: eachText(each), total: eachText(total) })}</span>
      </div>
      <div className="lf-p1-sw">
        <Switch label={t('Show day labels')} checked={tl.days} disabled={!day.ok} data-testid="photos-days"
          onChange={(e) => { const on = e.currentTarget.checked; run((x) => setTimelapseDays(x, on)); }} />
        <span className="lf-caption" data-testid="photos-days-why">{dayWhy ?? t('Day 1, Day 4… counted from the first photo’s date.')}</span>
      </div>
      <div className="lf-p1-sw">
        <Switch label={t('Hold the last photo')} checked={tl.hold} data-testid="photos-hold"
          onChange={(e) => { const on = e.currentTarget.checked; run((x) => setTimelapseHold(x, on), (x) => { const f = timelapseOf(x)?.final; return f ? f.startFrame : null; }); }} />
        <span className="lf-caption">{t('The finished build stays on screen a little longer.')}</span>
      </div>
      {odd.size > 0 && <p className="lf-caption lf-mi-note" data-testid="photos-odd"><Info size={16} aria-hidden />{t('Some photos have a different shape. They won’t line up perfectly, so a dissolve is used between photos.')}</p>}
      <div className="lf-p1-sec">
        <span className="lf-p1-head">
          <span className="lf-mi-label">{t('Photos ({n})', { n: ids.length })}</span>
          <span className="lf-p1-acts--howto">
            <ShootTipsEntry slug="build-timelapse" variant="head" />
            {onPhotos
              ? <Button size="md" variant="ghost" onClick={onPhotos} data-testid="photos-open-sheet">{t('Photos ({n})', { n: ids.length })}</Button>
              : <Button size="md" variant="ghost" onClick={() => setChoose(true)} data-testid="photos-choose">{t('Choose photos')}</Button>}
          </span>
        </span>
        <ShootTipsEntry slug="build-timelapse" variant="row" />
        {!onPhotos && (
          <>
            <ul className="lf-p1-grid" aria-label={t('Photos in the video')} data-testid="photos-grid">
              {ids.map((id, i) => (
                <li key={id}>
                  <button type="button" className="lf-p1-tile" aria-pressed={sel === i} aria-label={t('Photo {n}', { n: i + 1 })} data-odd={odd.has(i) || undefined}
                    onClick={() => { setSel(i); sh.play.seek(photoFrame(i)(s) ?? sh.play.frame); }}><Tile url={urlOf(files, id)} n={i + 1} odd={odd.has(i)} /></button>
                </li>
              ))}
            </ul>
            <div className="lf-p1-sel" data-testid="photos-selected">
              <span className="lf-stack" style={{ gap: 0, minWidth: 0 }}>
                <b className="lf-clamp1">{t('Photo {n}', { n: sel + 1 })}</b>
                <span className="lf-caption">{dayText(t, assetDate(s, ids[sel] ?? ''))}</span>
              </span>
              <PhotoActions index={sel} count={ids.length} size="lg" onMove={(to) => { run((x) => moveTimelapsePhoto(x, sel, to), photoFrame(to)); setSel(to); }}
                onRemove={() => run((x) => removeTimelapsePhoto(x, sel), photoFrame(Math.min(sel, ids.length - 2)))} />
            </div>
            <span className="lf-caption">{t('Drag a photo to reorder it.')}</span>
          </>
        )}
      </div>
      {choose && <ChoosePhotosDialog onClose={() => setChoose(false)} current={ids} onDone={(next, fresh) => {
        run((x) => { const a = addPhotoAssets(x, fresh); return a.ok ? setTimelapsePhotos(a.snapshot, next) : a; }, seqStart);
      }} />}
    </div>
  );
}

/* ── Before & After 묶음 (B2 · DM1) */
export function BeforeAfterBody() {
  const sh = useShellContext(); const { t, s, files } = sh;
  const run = useRun(); const [pick, setPick] = useState<'before' | 'after' | null>(null); const [add, setAdd] = useState(false);
  const ba = beforeAfterOf(s);
  if (!ba) return null;
  const one = !ba.afterId;
  const card = (which: 'before' | 'after', id: string | null) => (
    <div className="lf-p1-ba__card" data-empty={!id || undefined} data-testid={`ba-${which}`}>
      <span className="lf-p1-ba__shot">{id && urlOf(files, id) ? <img src={urlOf(files, id)!} alt="" /> : null}</span>
      <b>{which === 'before' ? t.ctx('Before', 'scene') : t.ctx('After', 'scene')}</b>
      <span className="lf-caption">{id ? dayText(t, assetDate(s, id)) || ' ' : ' '}</span>
      {id
        ? <Button size="md" variant="secondary" fullWidth onClick={() => setPick(which)} data-testid={`ba-${which}-change`}>{t('Change')}</Button>
        : <Button size="md" variant="secondary" fullWidth onClick={() => setAdd(true)} data-testid={`ba-${which}-add`}>{t('Add')}</Button>}
    </div>
  );
  return (
    <div className="lf-p1" data-testid="photos-body">
      <div className="lf-p1-head"><span className="lf-mi-label">{t('Two photos')}</span>
        <span className="lf-p1-acts--howto">
          <ShootTipsEntry slug="before-after" variant="head" />
          <IconButton size="lg" variant="secondary" aria-label={t('Swap Before and After')} icon={<ArrowRightLeft size={16} />} disabled={one} data-testid="ba-swap"
            onClick={() => run((x) => swapBeforeAfter(x), (x) => beforeAfterOf(x)?.before.startFrame ?? null)} />
        </span></div>
      <ShootTipsEntry slug="before-after" variant="row" />
      <div className="lf-p1-ba">{card('before', ba.beforeId)}{card('after', ba.afterId)}</div>
      <div className="lf-p1-sw">
        <Switch label={t('Show Before and After labels')} checked={ba.labels} data-testid="ba-labels" onChange={(e) => { const on = e.currentTarget.checked; run((x) => setBeforeAfterLabels(x, on)); }} />
        <span className="lf-caption">{t('A small word on each photo.')}</span>
      </div>
      <p className="lf-caption lf-mi-note" data-testid="ba-info" data-warn={one || undefined}><Info size={16} aria-hidden />{one ? t('Before & After needs two photos. Add one more to finish.') : t('Before is your first photo and After is your last, until you pick others. They meet in a dissolve.')}</p>
      {pick && <SinglePhotoDialog which={pick} onClose={() => setPick(null)} onPick={(id) => run((x) => setBeforeAfterPhoto(x, pick, id), (x) => { const p = beforeAfterOf(x); return pick === 'before' ? p?.before.startFrame ?? null : p?.after.startFrame ?? null; })} />}
      {add && <ChoosePhotosDialog onClose={() => setAdd(false)} current={[ba.beforeId, ba.afterId].filter((x): x is string => !!x)} onDone={(next, fresh) => {
        const extra = next.filter((id) => id !== ba.beforeId && id !== ba.afterId);
        run((x) => { const a = addPhotoAssets(x, fresh); if (!a.ok) return a; const id = extra[extra.length - 1]; return id ? setBeforeAfterPhoto(a.snapshot, 'after', id) : a; }, (x) => beforeAfterOf(x)?.after.startFrame ?? null);
      }} />}
    </div>
  );
}

/** Before · After 사진 하나 고르기: 프로젝트의 사진 중에서 (Change) */
function SinglePhotoDialog({ which, onClose, onPick }: { which: 'before' | 'after'; onClose: () => void; onPick: (assetId: string) => void }) {
  const { t, s, files } = useShellContext();
  const ids = projectPhotoIds(s);
  const now = beforeAfterOf(s);
  const cur = which === 'before' ? now?.beforeId : now?.afterId;
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }} title={t('Choose a photo for {which}', { which: which === 'before' ? t.ctx('Before', 'scene') : t.ctx('After', 'scene') })} closeLabel={t('Close')} className="lf-p1-dialog">
      <ul className="lf-pc__grid" data-testid="ba-photo-list">
        {ids.map((id, i) => (
          <li key={id}>
            <button type="button" className="lf-pc__tile" aria-pressed={id === cur} aria-label={t('Photo {n}', { n: i + 1 })} onClick={() => { onPick(id); onClose(); }}>
              {urlOf(files, id) ? <img src={urlOf(files, id)!} alt="" loading="lazy" /> : null}
              {assetDate(s, id) ? <span className="lf-pc__date">{dayText(t, assetDate(s, id))}</span> : null}
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

/* ── Choose photos 대화 상자 (Build Log에서 · 이어진 작품이 없으면 프로젝트의 사진에서) */
type Item = ChooserPhoto & { assetId: string | null };
/** add = Steps의 "Add step" (실물 창작자 P3): 고른 사진은 지금 단계에 더해지고(미리 고른 것 없음), 한도는 남은 칸 수 — 단추는 "Add {n} steps" */
export type ChooseAdd = { have: number; room: number };
export function ChoosePhotosDialog({ onClose, current, onDone, add, cap }: { onClose: () => void; current: string[]; onDone: (next: string[], fresh: { id: string; date: string | null }[]) => void; add?: ChooseAdd; /** 고를 수 있는 사진 수의 한도 (없으면 영상의 한도) — Technique의 Change는 단계 한도 */ cap?: number }) {
  const { t, s, p, files } = useShellContext(); const { toast } = useToast(); const router = useRouter();
  const [items, setItems] = useState<Item[] | null>(null); const [picked, setPicked] = useState<string[]>([]); const [busy, setBusy] = useState(false); const [failed, setFailed] = useState(false);
  const max = add ? add.room : cap ?? PHYSICAL_CONFIG.maxPhotos;
  const load = () => {
    setFailed(false); setItems(null);
    void listProjectBuildLog(p.id).then((r) => {
      let list: Item[];
      // 이어진 작품이 없거나, 있어도 진행 글 사진이 한 장도 없으면 프로젝트가 가진 사진에서 고른다 (Done이 늘 "한 장은 있어야 해요"로 막히지 않게)
      if ('ok' in r && r.log.photos.length) list = r.log.photos.map((x) => ({ id: x.mediaId, url: x.url, date: x.date, width: x.width, height: x.height, assetId: r.have[x.mediaId] ?? null }));
      else list = projectPhotoIds(s).map((id) => ({ id, url: urlOf(files, id) ?? '', date: assetDate(s, id), assetId: id }));
      setItems(list); setPicked(add ? [] : list.filter((x) => x.assetId && current.includes(x.assetId)).map((x) => x.id));
    }, () => setFailed(true));
  };
  useEffect(load, []); // eslint-disable-line react-hooks/exhaustive-deps
  const done = async () => {
    if (!items || busy) return;
    const chosen = items.filter((x) => picked.includes(x.id));
    if (!chosen.length) { toast({ title: add ? t('Pick at least one photo.') : t('A video needs at least one photo.'), tone: 'info' }); return; }
    setBusy(true);
    try {
      const need = chosen.filter((x) => !x.assetId);
      const idOf = new Map(chosen.flatMap((x) => (x.assetId ? [[x.id, x.assetId] as const] : [])));
      const fresh: { id: string; date: string | null }[] = [];
      if (need.length) {
        const r = await addMediaProjectBuildLog(p.id, chosen.map((x) => x.id));
        if (!('ok' in r)) { toast({ title: t(r.error, { max }), tone: 'danger' }); return; }
        for (const a of r.assets) { idOf.set(a.mediaId, a.assetId); if (need.some((n) => n.id === a.mediaId)) fresh.push({ id: a.assetId, date: a.date }); }
      }
      const chosenAssets = chosen.map((x) => idOf.get(x.id)!).filter(Boolean);
      // 순서: 지금 영상의 순서에서 남는 사진은 그 자리 그대로, 새로 고른 사진은 목록(날짜) 순서로 뒤에
      const next = add ? chosenAssets : [...current.filter((id) => chosenAssets.includes(id)), ...chosenAssets.filter((id) => !current.includes(id))];
      onDone(next, fresh); onClose(); router.refresh();
    } catch { toast({ title: t('Something went wrong.'), tone: 'danger' }); } finally { setBusy(false); }
  };
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }} title={add ? t('Add steps') : t('Choose photos')} closeLabel={t('Close')} className="lf-p1-dialog"
      footer={<Button variant="primary" fullWidth onClick={() => void done()} loading={busy} disabled={!items || (!!add && !picked.length)} data-testid="choose-photos-done">{add ? (picked.length === 1 ? t('Add 1 step') : t('Add {n} steps', { n: picked.length })) : t('Done')}</Button>}>
      {failed ? (
        <div className="lf-stack" style={{ gap: 8 }}><p>{t('Couldn’t load the Build Log photos. Try again.')}</p><Button size="md" variant="secondary" onClick={load}>{t('Try again')}</Button></div>
      ) : !items ? <p role="status">{t('Loading photos…')}</p> : (
        <PhotoChooser photos={items} selected={picked} onChange={setPicked} max={max} testId="choose-photos"
          title={t('Build Log photos ({n})', { n: items.length })} note={add ? t('You have {n} steps. You can add up to {m} more. Each photo you pick becomes one step.', { n: add.have, m: add.room }) : t('Oldest first, from your progress posts. Photos from hidden posts are left out.')}
          {...(add || cap ? { limitNote: t('{max} steps is the most. Remove one to add another.', { max: P3_CONFIG.steps.max }) } : {})} />
      )}
    </Dialog>
  );
}

/* ── 사진 줄 (C2): 장면 줄 위 — 끌어서 · 단추로 순서 바꾸기 (타일 52×64) */
export function PhotoStrip() {
  const sh = useShellContext(); const { t, s, files, play, ed } = sh;
  const run = useRun(); const [say, setSay] = useState('');
  const tl = timelapseOf(s);
  const ids = tl?.photos ?? [];
  const odd = useOdd(ids);
  const ro = useReorder(ids.length, 'x', (from, to) => { run((x) => moveTimelapsePhoto(x, from, to), photoFrame(to)); setSay(t('Photo {n} moved to place {to}', { n: from + 1, to: to + 1 })); },
    (from, to) => setSay(t('Photo {n} moved to place {to}', { n: from + 1, to: to + 1 })));
  if (!tl) return null;
  const selected = ed.selection?.kind === 'scene' && ed.selection.id === tl.seq.id;
  if (!selected) return null;
  const nowIdx = Math.max(0, Math.min(ids.length - 1, Math.floor(((play.frame - tl.seq.startFrame) * tl.hz) / s.fps)));
  const inRange = play.frame >= tl.seq.startFrame && play.frame < tl.seq.startFrame + tl.seq.durationFrames;
  // 놓일 자리를 미리 보이게: 끄는 동안 목록을 옮겨 본 순서로
  const shown = ro.over ? moveItem(ids.map((_, i) => i), ro.over.from, ro.over.to) : ids.map((_, i) => i);
  return (
    <section className="lf-p1-strip" aria-label={t('Photos ({n})', { n: ids.length })} data-testid="photo-strip">
      <header><b>{t('Photos ({n})', { n: ids.length })}</b><span className="lf-caption">{t('Drag a photo to reorder it.')}</span></header>
      <ol className="lf-p1-strip__row" data-dragging={ro.dragging ? '' : undefined}>
        {shown.map((idx, pos) => {
          const id = ids[idx]!; const lifted = ro.over && idx === ro.over.from;
          return (
            <li key={id}>
              <button type="button" className="lf-p1-strip__tile" aria-label={t('Photo {n}', { n: idx + 1 })} data-lifted={lifted || undefined} aria-current={inRange && idx === nowIdx ? 'true' : undefined} data-odd={odd.has(idx) || undefined}
                {...ro.props(idx, pos)} onClick={() => play.seek(photoFrame(idx)(s) ?? play.frame)}>
                <Tile url={urlOf(files, id)} n={idx + 1} odd={odd.has(idx)} />
              </button>
            </li>
          );
        })}
      </ol>
      <span className="lf-visually-hidden" role="status" aria-live="polite">{say}</span>
    </section>
  );
}

/* ── 폰: Photos 시트 (CM2) — 한 줄에 끌기 손잡이 · 사진 · 날짜 · 위 / 아래 / 삭제 */
export function PhotosSheetBody() {
  const sh = useShellContext(); const { t, s, files } = sh;
  const run = useRun(); const [choose, setChoose] = useState(false); const [say, setSay] = useState('');
  const tl = timelapseOf(s);
  const ids = tl?.photos ?? [];
  const odd = useOdd(ids);
  const ro = useReorder(ids.length, 'y', (from, to) => { run((x) => moveTimelapsePhoto(x, from, to), photoFrame(to)); setSay(t('Photo {n} moved to place {to}', { n: from + 1, to: to + 1 })); },
    (from, to) => setSay(t('Photo {n} moved to place {to}', { n: from + 1, to: to + 1 })));
  if (!tl) return null;
  const shown = ro.over ? moveItem(ids.map((_, i) => i), ro.over.from, ro.over.to) : ids.map((_, i) => i);
  return (
    <div className="lf-p1" data-testid="photos-sheet">
      <span className="lf-p1-head"><span className="lf-caption">{t('Drag a photo to reorder it, or use the arrows.')}</span>
        <Button size="lg" variant="secondary" onClick={() => setChoose(true)} data-testid="photos-choose">{t('Choose photos')}</Button></span>
      <ol className="lf-p1-rows">
        {shown.map((idx, pos) => {
          const id = ids[idx]!;
          return (
            <li key={id} className="lf-p1-row" data-lifted={ro.over && idx === ro.over.from ? '' : undefined}>
              <button type="button" className="lf-p1-row__grip" aria-label={t('Drag to reorder')} {...ro.props(idx, pos)}><GripVertical size={16} aria-hidden /></button>
              <span className="lf-p1-row__img">{urlOf(files, id) ? <img src={urlOf(files, id)!} alt="" /> : null}{odd.has(idx) ? <span className="lf-p1-tile__odd" role="img" aria-label={t('Different shape')} /> : null}</span>
              <span className="lf-stack" style={{ gap: 0, minWidth: 0, flex: 1 }}><b className="lf-clamp1">{t('Photo {n}', { n: idx + 1 })}</b><span className="lf-caption">{dayText(t, assetDate(s, id))}</span></span>
              <PhotoActions index={idx} count={ids.length} vertical size="lg" onMove={(to) => { run((x) => moveTimelapsePhoto(x, idx, to), photoFrame(to)); setSay(t('Photo {n} moved to place {to}', { n: idx + 1, to: to + 1 })); }}
                onRemove={() => run((x) => removeTimelapsePhoto(x, idx), photoFrame(Math.min(idx, ids.length - 2)))} />
            </li>
          );
        })}
      </ol>
      <span className="lf-visually-hidden" role="status" aria-live="polite">{say}</span>
      {choose && <ChoosePhotosDialog onClose={() => setChoose(false)} current={ids} onDone={(next, fresh) => { run((x) => { const a = addPhotoAssets(x, fresh); return a.ok ? setTimelapsePhotos(a.snapshot, next) : a; }, seqStart); }} />}
    </div>
  );
}

/** 묶음의 이름표 아래 출처 줄: "<작품 이름> · 18 Build Log photos · Change" (위 카드) */
export function PhotoSourceRow() {
  const { t, s, p } = useShellContext(); const [choose, setChoose] = useState(false); const run = useRun();
  const dated = projectPhotoIds(s).filter((id) => assetDate(s, id)).length;
  const n = dated || projectPhotoIds(s).length;
  const tl = timelapseOf(s); const ba = beforeAfterOf(s); const dr = detailRevealOf(s); const fb = finalBrickOf(s); const tq = techniqueOf(s);
  if (!tl && !ba && !dr && !fb && !tq) return null;
  const current = tq ? tq.steps.flatMap((x) => (x.photo ? [x.photo] : [])) : tl ? tl.photos : fb ? [...fb.brickPhotos, ...(fb.finalPhoto ? [fb.finalPhoto] : [])] : dr ? (dr.photoId ? [dr.photoId] : []) : [ba!.beforeId, ba!.afterId].filter((x): x is string => !!x);
  return (
    <div className="lf-mi-card" data-testid="photo-source">
      <span className="lf-stack" style={{ gap: 2, minWidth: 0 }}>
        <b className="lf-clamp1">{s.work.title ?? p.title}</b>
        <span className="lf-caption">{dated ? t('{n} Build Log photos', { n }) : t.plural(n, 'photo')}</span>
      </span>
      <button type="button" className="lf-mi-card__change lf-p1-change" onClick={() => setChoose(true)} data-testid="photo-source-change">{t('Change')}</button>
      {choose && <ChoosePhotosDialog onClose={() => setChoose(false)} current={current} {...(tq ? { cap: P3_CONFIG.steps.max } : {})} onDone={(next, fresh) => {
        if (tq) run((x) => { const a = addPhotoAssets(x, fresh); return a.ok ? setStepPhotos(a.snapshot, next.slice(0, P3_CONFIG.steps.max)) : a; });
        else if (tl) run((x) => { const a = addPhotoAssets(x, fresh); return a.ok ? setTimelapsePhotos(a.snapshot, next) : a; }, seqStart);
        else if (fb) run((x) => { const a = addPhotoAssets(x, fresh); return a.ok ? setFinalBrick(a.snapshot, { photos: next }) : a; });
        else if (dr) run((x) => { const a = addPhotoAssets(x, fresh); const last = next[next.length - 1]; return a.ok && last ? setDetailPhoto(a.snapshot, last) : a; });
        else run((x) => addPhotoAssets(x, fresh));
      }} />}
    </div>
  );
}

/* ── 갤러리 카드 그림: 프로젝트의 사진을 그대로 (3D 모델이 없어도 그려진다) */
export function PhotoCardShot({ slug }: { slug: 'build-timelapse' | 'before-after' | 'detail-reveal' | 'final-brick' | 'technique-tutorial' | 'photo-carousel' }) {
  const { s, files } = useShellContext();
  const ids = projectPhotoIds(s);
  const pick = (n: number) => Array.from({ length: n }, (_, i) => ids[Math.round((i * (ids.length - 1)) / Math.max(1, n - 1))]);
  // Detail Reveal: 같은 사진 전체 + 가까이 (마지막 사진) · Final Brick: 마지막 사진 셋
  const last = ids[ids.length - 1];
  const list = slug === 'build-timelapse' || slug === 'final-brick' || slug === 'technique-tutorial' || slug === 'photo-carousel' ? pick(3) : slug === 'detail-reveal' ? [last, last] : pick(2);
  return (
    <span className="lf-p1-card" data-n={list.length} aria-hidden>
      {list.map((id, i) => <span key={i} className="lf-p1-card__cut">{id && urlOf(files, id) ? <img src={urlOf(files, id)!} alt="" loading="lazy" style={slug === 'detail-reveal' && i === 1 ? { transform: 'scale(2.2)', transformOrigin: '60% 55%' } : undefined} /> : null}</span>)}
    </span>
  );
}
