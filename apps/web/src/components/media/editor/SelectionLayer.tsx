// 미리보기 위의 선택 층 (슬라이스 B — FT-B01~B08 · BM01~BM04): 글자 · 로고 · 이미지 · 도형을 눌러 고르고, 고른 것에는 선택 상자 + 모서리 크기 손잡이 + (글자) 변 폭 손잡이 + 회전 손잡이 + 떠 있는 툴바.
// 끌기(옮기기 · 크기 · 회전)는 모두 한 번 끄는 것이 되돌리기 한 단계이고, 키보드로도 같은 일을 한다 (화살표 = 옮기기, [ ] = 돌리기, Alt+↑↓ = 크기, 손잡이에서 화살표).
// 안전영역은 안내일 뿐 막지 않는다 — 밖이면 "Move inside"만. 잠긴 클립은 점선 상자 + 자물쇠 (손잡이 없음), 숨긴 줄의 클립은 점선 자리표시만.
// 기하(돌린 상자의 손잡이 · 크기 조절 한도 · 붙기)는 순수 함수 @api/lib/media-scene/selection-geometry (단위 테스트), 숫자는 media-direct-config (TBD)
import { Lock, RotateCw, TriangleAlert, EyeOff } from 'lucide-react';
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as RPointerEvent } from 'react';
import { Button } from 'ultima-ds';
import { DIRECT_CONFIG } from '@api/lib/media-direct-config';
import { TEXT_EDIT_CONFIG } from '@api/lib/media-editor-text-config';
import type { Size } from '@api/lib/media-layout';
import {
  angleFromPointer, boxPx, elementLimits, fitInSafeZone, handlePoints, fitBoxToText, hugBox, pickAt, rotateSideFor, textSizeCap, resizeCorner, resizeSide, resolveText, safeZoneEdges, safeZoneRect, scaleBoxAbout, scaleFromCorner, shiftInside, snapAngle, snapMove, stepRotation, textLimits,
  type Box, type Clip, type Corner, type Guide, type Limits, type OverlayState, type ProjectSnapshot, type Resized, type Side, type TextExtent, type TextStyle, type Track,
} from '@api/lib/media-scene';
import { clampBoxOnScreen, moveTextBox } from '@api/lib/media-scene/text-edit';
import { useT } from '@/lib/i18n';
import { SelectionToolbar } from './SelectionToolbar';
import { textExtentIn, type PreviewEdit } from './TextLayer';
import '@/styles/media-editor-text.css';
import '@/styles/media-direct.css';

const DEFAULT_STYLE: TextStyle = { size: 48, weight: 700, color: '#ffffff', align: 'left' };
type Kind = 'text' | 'image' | 'shape';
type Mode = 'move' | 'corner' | 'side' | 'rotate';
type Drag = {
  mode: Mode; id: string; trackId: string; box0: Box; rot0: number; size0: number; style0: TextStyle | null; kind: Kind; corner?: Corner; side?: Side;
  /** 이 클립의 미리보기 상태 · 글자가 상자 안에 그려진 자리 (없으면 상자 그대로) */ ov: OverlayState; ext: TextExtent | null;
  x0: number; y0: number; key: string; moved: boolean; wasSelected: boolean; locked: boolean;
};
type Readout = { text: string; note?: string; limited?: boolean; hint?: string };

/** [ ] 키: 물리 키(code)가 먼저 — 한글 · 일본어 입력기가 켜져도 같다. 조합 중(isComposing)이면 아무것도 하지 않는다 */
function bracketDir(e: { code?: string; key: string; isComposing?: boolean; nativeEvent?: { isComposing?: boolean } }): 1 | -1 | 0 {
  if (e.isComposing || e.nativeEvent?.isComposing) return 0;
  return e.code === 'BracketLeft' ? -1 : e.code === 'BracketRight' ? 1 : e.key === '[' ? -1 : e.key === ']' ? 1 : 0;
}
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const OPPOSITE: Record<Corner, Corner> = { nw: 'se', ne: 'sw', se: 'nw', sw: 'ne' };
const pct = (n: number) => `${Math.round(n * 1000) / 10} %`;

export function SelectionLayer({ snapshot: s, overlays, box: d, frame, edit, compact, dock = false }: {
  snapshot: ProjectSnapshot; overlays: OverlayState[]; box: Size; frame: number; edit: PreviewEdit; compact?: boolean;
  /** true면 툴바를 그리지 않는다 (폰 — 아래에 붙는 툴바를 편집기 껍데기가 그린다) */ dock?: boolean;
}) {
  const t = useT();
  const root = useRef<HTMLDivElement>(null); const tb = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  /** 마지막으로 끌지 않고 누른 자리 — 같은 자리를 또 눌러야 겹친 것 중 아래 것으로 간다 (처음 누르는 것은 그냥 그것을 고른다) */
  const lastClick = useRef<{ x: number; y: number; id: string } | null>(null);
  const [live, setLive] = useState<{ id: string; box: Box; rot: number } | null>(null); // 끄는 동안 상자 (원래 상자는 점선)
  const [readout, setReadout] = useState<Readout | null>(null); const [guides, setGuides] = useState<Guide[]>([]); const [dragging, setDragging] = useState(false);
  const [tbSize, setTbSize] = useState({ w: 0, h: 0 });
  const touch = compact ? DIRECT_CONFIG.handle.phoneTouchPx : DIRECT_CONFIG.handle.touchPx;
  const safe = safeZoneRect(s.aspect);
  const sel = edit.selection;

  const where = (id: string) => { for (const tr of s.tracks) { const c = tr.clips.find((x) => x.id === id); if (c) return { c, tr }; } return null; };
  // 글자의 선택 상자 · 누르는 자리는 그려진 글자에 맞춘다 (상자는 줄바꿈 폭이라 왼쪽 정렬 글자보다 훨씬 넓다) — 글꼴이 늦게 오면 다시 잰다
  const [, setFontStamp] = useState(0);
  useEffect(() => { const f = typeof document === 'undefined' ? undefined : document.fonts; if (!f) return; const bump = () => setFontStamp((n) => n + 1); f.addEventListener('loadingdone', bump); return () => f.removeEventListener('loadingdone', bump); }, []);
  const extOf = (o: OverlayState, box: Box) => textExtentIn(o, box, d);
  const items = overlays.filter((o) => o.box).map((o) => ({ o, hit: where(o.clipId), ext: extOf(o, o.box!) })).filter((x): x is { o: OverlayState; hit: { c: Clip; tr: Track }; ext: TextExtent | null } => !!x.hit);
  /** 누르는 자리: 그려진 글자에 맞추되 너무 작으면(한두 낱말) 가운데를 지켜 최소 크기까지 넓힌다 */
  const hitOf = (x: { o: OverlayState; ext: TextExtent | null }): Box => {
    const b = hugBox(x.o.box!, d, x.o.rotationDeg ?? 0, x.ext); if (!x.ext) return b;
    const min = compact ? DIRECT_CONFIG.text.phoneHitMinPx : DIRECT_CONFIG.text.hitMinPx; const w = Math.max(b.w, min / d.width), h = Math.max(b.h, min / d.height);
    return { x: b.x - (w - b.w) / 2, y: b.y - (h - b.h) / 2, w, h };
  };
  const pickables = () => items.map((x) => ({ id: x.o.clipId, box: hitOf(x), rotationDeg: x.o.rotationDeg ?? 0, z: x.o.zIndex }));
  /** 저장한 글자 상자가 안전영역을 넘으면 글자 자리를 지키며 안전영역 안으로 좁힌다 (품질 점검 · 안전영역이 보는 상자가 글자와 맞는다 — fitBoxToText). 글자가 아니면 그대로 */
  const fitOf = (o: Pick<OverlayState, 'kind' | 'text' | 'textStyle'>, box: Box, rot: number) => fitBoxToText(box, d, rot, textExtentIn(o, box, d), (b) => textExtentIn(o, b, d), DIRECT_CONFIG.text.fitMarginPx, { x0: safe.x * d.width, x1: (safe.x + safe.w) * d.width });
  /** 키운 · 줄인 뒤: 좁히고, 그려진 글자가 미리보기 안에 남게 민다 */
  const settle = (o: Pick<OverlayState, 'kind' | 'text' | 'textStyle'>, box: Box, rot: number): Box => { const f = fitOf(o, box, rot); return shiftInside(f.box, d, rot, f.ext); };
  /** 상자를 (dx, dy)(출력 화면 비율)만큼 옮긴 결과: 글자는 그려진 글자가 붙고(snap) 미리보기 안에 남게, 그 밖은 화면 밖으로 사라지지만 않게. 상자 크기 · 돌린 각도는 그대로 (글자는 안전영역을 넘는 줄바꿈 폭만 좁힌다) */
  const moveTo = (o: OverlayState, box: Box, rot: number, dx: number, dy: number, snap: boolean): { box: Box; guides: Guide[] } => {
    const ext = extOf(o, box);
    if (!ext) { const s0 = snapMove(moveTextBox(s.aspect, box, box.x + dx, box.y + dy), d, safe, { enabled: snap }); return { box: clampBoxOnScreen(s0.box), guides: s0.guides }; }
    const raw = { ...box, x: box.x + dx, y: box.y + dy }; const h = hugBox(raw, d, rot, ext); const sn = snapMove(h, d, safe, { enabled: snap });
    const b = fitOf(o, shiftInside({ ...raw, x: raw.x + sn.box.x - h.x, y: raw.y + sn.box.y - h.y }, d, rot, ext), rot).box; // 자리를 정한 뒤 안전영역을 넘는 폭만 좁힌다 (글자 자리는 그대로)
    return { box: { ...b, x: clamp(b.x, -1, 2), y: clamp(b.y, -1, 2) }, guides: sn.guides }; // 저장 검증 범위 (-1..2)
  };
  /** 글자 상자의 폭(줄바꿈 폭)을 바꿔 그려진 글자(선택 상자)의 폭이 w2(0..1)가 되게 한다 — 반대쪽 변은 제자리. 정렬이 가운데 · 오른쪽이어도 선택 상자가 튀지 않는다 */
  const widen = (o: OverlayState, box: Box, rot: number, side: Side, w2: number): Box => {
    const far = side === 'e' ? 'w' : 'e'; const keep = handlePoints(hugBox(box, d, rot, extOf(o, box)), d, rot)[far];
    const nb = { ...box, w: w2 }; const now = handlePoints(hugBox(nb, d, rot, extOf(o, nb)), d, rot)[far];
    return { ...nb, x: nb.x + (keep.x - now.x) / d.width, y: nb.y + (keep.y - now.y) / d.height };
  };
  const kindOf = (o: OverlayState): Kind => o.kind;
  const nameOf = (o: OverlayState, tr: Track) => (o.kind === 'text' ? o.text ?? t('Text') : t(tr.name || 'Element'));
  const selectedId = sel?.kind === 'clip' ? sel.id : null;
  const scene = [...s.scenes].sort((a, b) => a.order - b.order).find((x) => frame < x.startFrame + x.durationFrames) ?? s.scenes[s.scenes.length - 1] ?? null;
  const toScene = () => { if (scene) edit.select({ kind: 'scene', id: scene.id }); };
  const report = (r: Parameters<NonNullable<PreviewEdit['report']>>[0]) => { edit.report?.(r); };

  const rect = () => root.current!.getBoundingClientRect();
  const pt = (e: { clientX: number; clientY: number }) => { const r = rect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const apply = (id: string, patch: Partial<Clip>, key?: string) => report(edit.dispatch({ type: 'update-clip', clipId: id, patch, ...(key ? { coalesceKey: key } : {}) }));

  // ── 끌기 시작 · 진행 · 끝
  const begin = (e: RPointerEvent, mode: Mode, o: OverlayState, hit: { c: Clip; tr: Track }, extra: { corner?: Corner; side?: Side } = {}) => {
    if (e.button !== 0) return;
    const c = hit.c; if (!c.box) return;
    const locked = hit.tr.locked || c.locked;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const p = pt(e); const rot0 = c.rotationDeg ?? 0; const ext = extOf(o, c.box);
    drag.current = {
      mode, id: c.id, trackId: hit.tr.id, box0: c.box, rot0, size0: c.textStyle?.size ?? DEFAULT_STYLE.size, style0: c.textStyle, kind: kindOf(o), ...extra, ov: o, ext,
      x0: p.x, y0: p.y, key: `direct:${mode}:${c.id}:${Date.now()}`, moved: false, wasSelected: selectedId === c.id, locked,
    };
  };
  const onDown = (e: RPointerEvent, o: OverlayState, hit: { c: Clip; tr: Track }) => {
    if (e.button !== 0) return;
    // 겹친 곳: 고른 것이 그 자리에 있으면 그것 (끌 수 있게), 아니면 위에 있는 것 (DOM 맨 위가 받았어도 z순서로 다시 정한다)
    const p = pt(e);
    const pick = pickAt(p, pickables(), d, { current: selectedId }) ?? o.clipId;
    const chosen = items.find((x) => x.o.clipId === pick) ?? { o, hit };
    edit.select({ kind: 'clip', id: chosen.hit.c.id, trackId: chosen.hit.tr.id });
    if (chosen.hit.tr.locked || chosen.hit.c.locked) { drag.current = null; return; }
    begin(e, 'move', chosen.o, chosen.hit);
  };

  const move = (e: RPointerEvent) => {
    const g = drag.current; if (!g || g.locked) return;
    const p = pt(e);
    if (!g.moved && Math.hypot(p.x - g.x0, p.y - g.y0) < DIRECT_CONFIG.dragThresholdPx) return;
    if (!g.moved) { g.moved = true; setDragging(true); }
    const free = e.altKey; const shift = e.shiftKey; const noSnap = e.ctrlKey || e.metaKey;
    const textLike = g.kind === 'text';
    if (g.mode === 'move') {
      const { box: b, guides: gs } = moveTo(g.ov, g.box0, g.rot0, (p.x - g.x0) / d.width, (p.y - g.y0) / d.height, !noSnap);
      setGuides(gs); setLive({ id: g.id, box: b, rot: g.rot0 });
      setReadout({ text: t('X {x} · Y {y}', { x: pct(b.x), y: pct(b.y) }), ...(gs[0] ? { note: t(gs[0].label) } : {}) });
      apply(g.id, { box: b, ...(textLike ? { moved: true } : {}) }, g.key);
    } else if (g.mode === 'rotate') {
      // 돌리는 중심은 상자 가운데 (패널의 Rotation · 내보내기와 같다). 손잡이는 그려진 글자 위에 있어 가운데 바로 위가 아니니, 끌기 시작한 자리에서 얼마나 돌았는지로 잰다
      const c0 = boxPx(g.box0, d); const ctr = { x: c0.cx, y: c0.cy };
      const a = snapAngle(g.rot0 + angleFromPointer(ctr, p) - angleFromPointer(ctr, { x: g.x0, y: g.y0 }), DIRECT_CONFIG.rotation.snapDeg, free);
      setLive({ id: g.id, box: g.box0, rot: a.deg });
      setReadout({ text: `${a.deg}°`, hint: free ? undefined : t('Snaps every {n}° · hold Alt to turn freely', { n: DIRECT_CONFIG.rotation.snapDeg }) });
      apply(g.id, { rotationDeg: a.deg === 0 ? undefined : a.deg }, g.key);
    } else if (g.mode === 'corner' && g.corner) {
      const keepRatio = g.kind === 'text' ? true : g.kind === 'image' ? !shift : shift;
      const frame = hugBox(g.box0, d, g.rot0, g.ext); // 글자는 그려진 글자의 모서리를 끈다 — 반대쪽 모서리가 제자리
      const lim: Limits = g.kind === 'text' ? textLimits(g.box0, d, g.size0, DIRECT_CONFIG.text.minSize, DIRECT_CONFIG.text.maxSize, frame) : elementLimits(d);
      const r: Resized = resizeCorner({ box: frame, d, rotationDeg: g.rot0, corner: g.corner, pointer: p, keepRatio, limits: lim });
      if (g.kind === 'text') {
        const size = clamp(Math.round(g.size0 * r.scale), DIRECT_CONFIG.text.minSize, DIRECT_CONFIG.text.maxSize);
        // 한도(textLimits)가 화면 안으로 막는다 — 다시 밀면 돌린 상자의 고정 모서리가 움직인다. 키운 뒤 줄바꿈 폭을 좁히고 글자가 미리보기 안에 남게 민다
        const b = settle({ ...g.ov, textStyle: { ...(g.style0 ?? DEFAULT_STYLE), size } }, scaleBoxAbout(g.box0, d, handlePoints(frame, d, g.rot0)[OPPOSITE[g.corner]], size / g.size0), g.rot0);
        setLive({ id: g.id, box: b, rot: g.rot0 });
        const limited = r.limited === 'min' ? t('Smallest size · {n} px', { n: DIRECT_CONFIG.text.minSize }) : r.limited === 'max' ? t('Largest size · {n} px', { n: DIRECT_CONFIG.text.maxSize }) : undefined;
        setReadout({ text: `${size} px · ${Math.round((size / g.size0) * 100)} %`, ...(limited ? { note: limited, limited: true } : {}) });
        apply(g.id, { textStyle: { ...(g.style0 ?? DEFAULT_STYLE), size }, box: b, moved: true }, g.key);
      } else {
        const b = r.box; setLive({ id: g.id, box: b, rot: g.rot0 });
        const short = Math.min(d.width, d.height); const px = boxPx(b, d);
        const limited = r.limited === 'min' ? t('Smallest size · {n} %', { n: Math.round(DIRECT_CONFIG.element.min * 100) }) : r.limited === 'max' ? t('Largest size · {n} %', { n: Math.round(DIRECT_CONFIG.element.max * 100) }) : undefined;
        setReadout({ text: t('{w} × {h} %', { w: Math.round((px.w / short) * 100), h: Math.round((px.h / short) * 100) }), ...(limited ? { note: limited, limited: true } : {}) });
        apply(g.id, { box: b }, g.key);
      }
    } else if (g.mode === 'side' && g.side) {
      // 끄는 것은 선택 상자(그려진 글자)의 변이다: 그 폭만큼 줄바꿈 폭을 정한다
      const r = resizeSide({ box: hugBox(g.box0, d, g.rot0, g.ext), d, rotationDeg: g.rot0, side: g.side, pointer: p, minW: d.width * DIRECT_CONFIG.text.minWidth, maxW: d.width });
      const b = widen(g.ov, g.box0, g.rot0, g.side, r.box.w);
      setLive({ id: g.id, box: b, rot: g.rot0 });
      setReadout({ text: t('Width {n} %', { n: Math.round(r.box.w * 100) }), ...(r.limited ? { note: r.limited === 'min' ? t('Narrowest') : t('Widest'), limited: true } : {}) });
      apply(g.id, { box: b, moved: true }, g.key);
    }
  };
  const up = (e: RPointerEvent) => {
    const g = drag.current; drag.current = null;
    setDragging(false); setLive(null); setReadout(null); setGuides([]);
    // 끌지 않고 같은 자리를 다시 누르면: 그 자리에 겹친 것 중 바로 아래 것 (TBD). 처음 누르는 것은 그것을 고르기만 한다
    if (g && !g.moved && g.mode === 'move') {
      const p = pt(e); const prev = lastClick.current;
      const again = !!prev && prev.id === g.id && Math.hypot(p.x - prev.x, p.y - prev.y) <= DIRECT_CONFIG.dragThresholdPx + 1;
      let id = g.id;
      if (again) {
        const next = pickAt(p, pickables(), d, { current: g.id, cycle: true });
        const hit = next && next !== g.id ? where(next) : null;
        if (hit) { id = hit.c.id; edit.select({ kind: 'clip', id: hit.c.id, trackId: hit.tr.id }); }
      }
      lastClick.current = { x: p.x, y: p.y, id };
    } else if (g?.moved) lastClick.current = null;
  };

  // ── 키보드: 화살표 = 옮기기 (Shift 5배), [ ] = 돌리기 (Shift 15°), Alt+↑↓ = 크기, Esc = 한 단계 위(장면)
  const keyOn = (e: KeyboardEvent, o: OverlayState, hit: { c: Clip; tr: Track }) => {
    const c = hit.c; const locked = hit.tr.locked || c.locked;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); toScene(); return; }
    if (!c.box || locked) return;
    const textLike = o.kind === 'text';
    if (e.ctrlKey || e.metaKey) return; // ⌘C · ⌘D · ⌘Z 같은 전역 단축키는 그대로 지나간다
    const br = bracketDir(e);
    if (br) {
      e.preventDefault(); e.stopPropagation();
      const r = stepRotation(c.rotationDeg ?? 0, br, e.shiftKey);
      apply(c.id, { rotationDeg: r === 0 ? undefined : r }, `direct-key:rot:${c.id}`); return;
    }
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault(); e.stopPropagation();
      keySize(c, hit.tr, o, e.key === 'ArrowUp' ? 1 : -1, e.shiftKey); return;
    }
    if (e.altKey) return; // Alt+← → 는 타임라인의 클립 옮기기 (shortcut-table) — 여기서 가로채지 않는다
    const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!dir) return;
    e.preventDefault(); e.stopPropagation(); // 재생 헤드를 옮기지 않는다
    const k = (TEXT_EDIT_CONFIG.nudgePct / 100) * (e.shiftKey ? 5 : 1);
    apply(c.id, { box: moveTo(o, c.box, c.rotationDeg ?? 0, dir[0]! * k, dir[1]! * k, false).box, ...(textLike ? { moved: true } : {}) }, `text-nudge:${c.id}`);
  };
  /** 키보드로 크기 한 걸음 (가운데 기준): 글자 = 글자 크기 ±, 요소 = 짧은 변 비율 ± (한도 안에서) */
  const keySize = (c: Clip, tr: Track, o: OverlayState, dir: 1 | -1, big: boolean) => {
    if (!c.box) return;
    const rot = c.rotationDeg ?? 0;
    if (o.kind === 'text') {
      const st = c.textStyle ?? DEFAULT_STYLE; const step = big ? DIRECT_CONFIG.text.keySizeBigStep : DIRECT_CONFIG.text.keySizeStep;
      const size = clamp(st.size + dir * step, DIRECT_CONFIG.text.minSize, Math.max(st.size, textSizeCap(c.box, d, st.size, DIRECT_CONFIG.text.maxSize))); if (size === st.size) return;
      // 그려진 글자의 왼쪽 위 모서리가 제자리 (오른쪽 · 아래로 큰다) — 키운 뒤 좁히고 미리보기 안에 남게 민다
      const grown = scaleBoxAbout(c.box, d, handlePoints(hugBox(c.box, d, rot, extOf(o, c.box)), d, rot).nw, size / st.size);
      apply(c.id, { textStyle: { ...st, size }, box: settle({ ...o, textStyle: { ...st, size } }, grown, rot), moved: true }, `direct-key:size:${c.id}`);
    } else {
      const lim = elementLimits(d); const px = boxPx(c.box, d);
      const k0 = 1 + dir * (big ? DIRECT_CONFIG.element.keyBigStep : DIRECT_CONFIG.element.keyStep) * Math.min(d.width, d.height) / Math.max(px.w, px.h);
      const k = clamp(k0, Math.max(lim.minW / px.w, lim.minH / px.h), Math.min(lim.maxW / px.w, lim.maxH / px.h));
      if (Math.abs(k - 1) < 1e-6) return;
      apply(c.id, { box: scaleFromCorner(c.box, d, rot, 'nw', k) }, `direct-key:size:${c.id}`);
    }
    void tr;
  };
  /** 손잡이에서 키보드: 모서리 = ↑ → 키우기 / ↓ ← 줄이기, 회전 손잡이 = ← → (Shift 15°) */
  const keyOnHandle = (e: KeyboardEvent, o: OverlayState, hit: { c: Clip; tr: Track }, h: 'corner' | 'side' | 'rotate') => {
    const c = hit.c; if (!c.box || hit.tr.locked || c.locked || e.ctrlKey || e.metaKey) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); toScene(); return; }
    if (h === 'rotate' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault(); e.stopPropagation();
      const r = stepRotation(c.rotationDeg ?? 0, e.key === 'ArrowRight' ? 1 : -1, e.shiftKey); apply(c.id, { rotationDeg: r === 0 ? undefined : r }, `direct-key:rot:${c.id}`); return;
    }
    if (h === 'corner' && (e.key === 'ArrowUp' || e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'ArrowLeft')) {
      e.preventDefault(); e.stopPropagation(); keySize(c, hit.tr, o, e.key === 'ArrowUp' || e.key === 'ArrowRight' ? 1 : -1, e.shiftKey); return;
    }
    if (h === 'side' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault(); e.stopPropagation();
      const w = clamp(c.box.w + (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 0.05 : 0.01), DIRECT_CONFIG.text.minWidth, 1);
      apply(c.id, { box: widen(o, c.box, c.rotationDeg ?? 0, 'e', w), moved: true }, `direct-key:width:${c.id}`);
    }
  };

  // ── 선택한 것의 자리 · 툴바 자리
  const cur = items.find((x) => x.o.clipId === selectedId) ?? null;
  const curBox = cur ? (live && live.id === cur.o.clipId ? live.box : cur.o.box!) : null; // 글자 상자 (줄바꿈 폭)
  const shownRot = cur ? (live && live.id === cur.o.clipId ? live.rot : cur.o.rotationDeg ?? 0) : 0;
  const curExt = cur && curBox ? (live && live.id === cur.o.clipId ? extOf(cur.o, curBox) : cur.ext) : null;
  const shownBox = curBox ? hugBox(curBox, d, shownRot, curExt) : null; // 선택 상자 = 그려진 글자 (글자가 아니면 상자)
  const flip = shownBox ? rotateSideFor(shownBox, d, shownRot) : 'top';
  const pts = shownBox ? handlePoints(shownBox, d, shownRot, DIRECT_CONFIG.handle.rotateGapPx, flip) : null;
  const lockedSel = !!cur && (cur.hit.tr.locked || cur.hit.c.locked);
  const outside = !!cur && !!curBox && safeZoneEdges(s.aspect, curBox).length > 0; // 품질 점검 · 내보내기 전 확인과 같은 상자(저장한 글자 상자)로 본다
  const selName = cur ? nameOf(cur.o, cur.hit.tr) : scene ? t(scene.name) : '';
  useLayoutEffect(() => { const el = tb.current?.firstElementChild as HTMLElement | null; if (el) setTbSize((z) => (z.w === el.offsetWidth && z.h === el.offsetHeight ? z : { w: el.offsetWidth, h: el.offsetHeight })); });
  // 툴바 자리: 회전 손잡이 위(가운데 맞춤), 위가 모자라면 상자 아래로 (FT-B01 · B05) — 미리보기 안에 머문다
  let tbStyle: CSSProperties | undefined;
  if (pts && shownBox) {
    const xs = [pts.nw.x, pts.ne.x, pts.se.x, pts.sw.x]; const ys = [pts.nw.y, pts.ne.y, pts.se.y, pts.sw.y];
    const topY = Math.min(pts.rotate.y, ...ys); const bottomY = Math.max(...ys);
    const above = topY - 12 - tbSize.h >= 0;
    const cx = clamp((Math.min(...xs) + Math.max(...xs)) / 2, tbSize.w / 2 + 4, d.width - tbSize.w / 2 - 4);
    tbStyle = { left: cx, top: above ? topY - 12 - tbSize.h : Math.min(d.height - tbSize.h - 4, bottomY + 12) };
  } else if (sel?.kind === 'scene') {
    tbStyle = { left: d.width / 2, top: 8 };
  }
  const showToolbar = !dock && !dragging && (!!cur || sel?.kind === 'scene');

  // 숨긴 줄의 고른 클립: 그려지지 않으니 점선 자리표시만
  const hiddenSel = (() => {
    if (!selectedId || cur) return null; const w = where(selectedId);
    return w && w.tr.hidden && w.c.box && frame >= w.c.startFrame && frame < w.c.startFrame + w.c.durationFrames ? w : null;
  })();

  // 숨긴 줄의 글자도 선택 상자와 같은 모양 (글자에 맞춤) — 그려지지 않으니 이 프레임의 글을 지금 작품 정보로 풀어 잰다
  const hiddenExt = hiddenSel && hiddenSel.c.type === 'text' && hiddenSel.c.text && hiddenSel.c.box
    ? textExtentIn({ kind: 'text', text: resolveText(hiddenSel.c.text, s.work, { assembled: 0.5 }), textStyle: hiddenSel.c.textStyle }, hiddenSel.c.box, d) : null;
  const frameStyle = (b: Box, rot: number): CSSProperties => ({ left: b.x * d.width, top: b.y * d.height, width: b.w * d.width, height: b.h * d.height, ...(rot ? { transform: `rotate(${rot}deg)` } : {}), ['--touch' as string]: `${touch}px` });
  const corners: { id: Corner; label: string; cls: string }[] = [
    { id: 'nw', label: t('top left'), cls: 'nw' }, { id: 'ne', label: t('top right'), cls: 'ne' }, { id: 'se', label: t('bottom right'), cls: 'se' }, { id: 'sw', label: t('bottom left'), cls: 'sw' },
  ];

  return (
    <div ref={root} className="lf-mle-txt-handles lf-mle-sel-root" style={{ width: d.width, height: d.height, ['--touch' as string]: `${touch}px`, ['--gap' as string]: `${DIRECT_CONFIG.handle.rotateGapPx}px`, ['--rotate' as string]: `${DIRECT_CONFIG.handle.rotateVisualPx}px` }} data-compact={compact || undefined} data-dragging={dragging || undefined} data-testid="selection-layer">
      {sel?.kind === 'scene' && <div className="lf-mle-sel-scene" aria-hidden data-testid="scene-selected" />}
      {outside && !dragging && <div className="lf-mle-sel-tint" aria-hidden data-testid="safe-tint"><div style={{ left: safe.x * d.width, top: safe.y * d.height, width: safe.w * d.width, height: safe.h * d.height }} /></div>}
      {items.map(({ o, hit, ext }) => {
        const isSel = o.clipId === selectedId; const locked = hit.tr.locked || hit.c.locked; const text = o.kind === 'text';
        const label = text ? t('Move text: {text}', { text: o.text ?? '' }) : t('Move {name}', { name: nameOf(o, hit.tr) });
        const rot = o.rotationDeg ?? 0; const hb = hitOf({ o, ext });
        return (
          <Fragment key={o.clipId}>
            <button type="button" className="lf-mle-txt-handle" data-selected={isSel || undefined} data-locked={locked || undefined} data-kind={o.kind} data-testid={text ? 'text-handle' : 'element-handle'} data-clip={o.clipId}
              aria-label={label} aria-pressed={isSel} aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown BracketLeft BracketRight Alt+ArrowUp Alt+ArrowDown Escape"
              title={locked ? t('Locked. Unlock it to move or resize.') : undefined}
              style={{ left: `${hb.x * 100}%`, top: `${hb.y * 100}%`, width: `${hb.w * 100}%`, height: `${hb.h * 100}%`, ...(rot ? { transform: `rotate(${rot}deg)` } : {}), ...(locked ? { cursor: 'not-allowed' } : {}) }}
              onPointerDown={(e) => onDown(e, o, hit)} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
              onKeyDown={(e) => keyOn(e, o, hit)}
              onClick={(e) => { if (e.detail === 0) edit.select({ kind: 'clip', id: o.clipId, trackId: hit.tr.id }); }} /* 키보드(Enter · Space)로만 — 마우스는 pointerdown · up이 겹침을 가려 이미 골랐다 */ />
            {isSel && shownBox && (
              <div className="lf-mle-sel" style={frameStyle(shownBox, shownRot)} data-locked={locked || undefined} data-short={shownBox.h * d.height < touch * 2 || undefined} data-flip={flip === 'bottom' || undefined} data-testid="selection-frame">
                {locked ? (
                  <span className="lf-mle-sel__lock" title={t('Locked. Unlock it to move or resize.')} role="img" aria-label={t('Locked. Unlock it to move or resize.')} data-testid="selection-locked"><Lock size={12} aria-hidden /></span>
                ) : (
                  <>
                    <span className="lf-mle-sel__stem" aria-hidden />
                    {text && (['w', 'e'] as Side[]).map((sd) => (
                      <button key={sd} type="button" className={`lf-mle-sel__h lf-mle-sel__h--${sd}`} data-testid={`handle-${sd}`} data-handle="side"
                        aria-label={sd === 'e' ? t('Make the text box wider or narrower from the right') : t('Make the text box wider or narrower from the left')}
                        onPointerDown={(e) => { e.stopPropagation(); begin(e, 'side', o, hit, { side: sd }); }} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={(e) => keyOnHandle(e, o, hit, 'side')}><i className="lf-mle-sel__dot lf-mle-sel__dot--side" /></button>
                    ))}
                    {corners.map((c) => (
                      <button key={c.id} type="button" className={`lf-mle-sel__h lf-mle-sel__h--${c.cls}`} data-testid={`handle-${c.id}`} data-handle="corner"
                        aria-label={text ? t('Resize text from the {corner} corner', { corner: c.label }) : t('Resize {name} from the {corner} corner', { name: nameOf(o, hit.tr), corner: c.label })}
                        onPointerDown={(e) => { e.stopPropagation(); begin(e, 'corner', o, hit, { corner: c.id }); }} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={(e) => keyOnHandle(e, o, hit, 'corner')}><i className="lf-mle-sel__dot" /></button>
                    ))}
                    <button type="button" className="lf-mle-sel__h lf-mle-sel__h--rotate" data-testid="handle-rotate" data-handle="rotate" aria-label={t('Turn {name}', { name: selName })} aria-keyshortcuts="ArrowLeft ArrowRight"
                      onPointerDown={(e) => { e.stopPropagation(); begin(e, 'rotate', o, hit); }} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={(e) => keyOnHandle(e, o, hit, 'rotate')}><i className="lf-mle-sel__turn"><RotateCw size={14} aria-hidden /></i></button>
                  </>
                )}
              </div>
            )}
          </Fragment>
        );
      })}
      {dragging && live && drag.current && drag.current.mode !== 'move' && <DragGhost box={hugBox(drag.current.box0, d, drag.current.rot0, drag.current.ext)} rot={drag.current.rot0} d={d} />}
      {guides.map((g) => (
        <div key={`${g.axis}${g.at}`} className="lf-mle-sel-guide" data-axis={g.axis} aria-hidden style={g.axis === 'x' ? { left: g.at * d.width } : { top: g.at * d.height }}><span>{t(g.label)}</span></div>
      ))}
      {hiddenSel && (
        <div className="lf-mle-sel lf-mle-sel--hidden" style={frameStyle(hugBox(hiddenSel.c.box!, d, hiddenSel.c.rotationDeg ?? 0, hiddenExt), hiddenSel.c.rotationDeg ?? 0)} data-testid="selection-hidden"><span className="lf-mle-sel__note"><EyeOff size={12} aria-hidden />{t('Hidden track · not in the video')}</span></div>
      )}
      {readout && cur && shownBox && (
        <div className="lf-mle-sel-readout" aria-hidden data-limited={readout.limited || undefined} style={{ left: clamp((pts!.nw.x + pts!.se.x) / 2, 60, d.width - 60), top: Math.min(d.height - 28, Math.max(pts!.nw.y, pts!.se.y, pts!.ne.y, pts!.sw.y) + 10) }} data-testid="selection-readout">
          <b>{readout.text}</b>{readout.note ? <span>{readout.note}</span> : null}{readout.hint ? <span>{readout.hint}</span> : null}
        </div>
      )}
      <span className="lf-visually-hidden" role="status" data-testid="selection-limit">{readout?.limited ? readout.note : ''}</span>
      {outside && !dragging && cur && !lockedSel && shownBox && (
        <div className="lf-mle-sel-note" role="note" data-testid="safe-note" style={{ left: clamp((pts!.nw.x + pts!.se.x) / 2, 120, d.width - 120), top: Math.min(d.height - 48, Math.max(pts!.nw.y, pts!.se.y, pts!.ne.y, pts!.sw.y) + 10) }}>
          <TriangleAlert size={14} aria-hidden /><span>{t('Outside the safe zone. Some apps may cover it.')}</span>
          <Button size="sm" variant="ghost" data-testid="safe-note-move" onClick={() => apply(cur.hit.c.id, { box: fitInSafeZone(s.aspect, fitOf(cur.o, curBox!, shownRot).box), ...(cur.o.kind === 'text' ? { moved: true } : {}) }, `direct-safe:${cur.hit.c.id}`)}>{t('Move inside')}</Button>
        </div>
      )}
      <div ref={tb} className="lf-mle-sel-tbwrap" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
        {showToolbar && tbStyle && <div className="lf-mle-sel-tbpos" style={tbStyle}><SelectionToolbar snapshot={s} frame={frame} edit={edit} variant="float" name={selName} /></div>}
      </div>
    </div>
  );
}

/** 끄는 동안 처음 상자 (점선 — FT-B02) */
function DragGhost({ box, rot, d }: { box: Box; rot: number; d: Size }) {
  return <div className="lf-mle-sel lf-mle-sel--ghost" aria-hidden style={{ left: box.x * d.width, top: box.y * d.height, width: box.w * d.width, height: box.h * d.height, ...(rot ? { transform: `rotate(${rot}deg)` } : {}) }} />;
}
