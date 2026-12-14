// 미리보기에서 직접 조작하는 기하 (슬라이스 B — FT-B01~B08): 돌린 상자의 모서리 · 손잡이 자리, 누른 곳 찾기(겹침 고르기), 모서리 · 변으로 크기 조절(비율 · 최소 · 최대),
// 회전 각도 붙기, 가운데 · 안전영역 · 가장자리 붙기, 키보드 한 걸음. 순수 · 잎 모듈 — 미리보기의 손잡이(E/SelectionLayer)와 단위 테스트가 같이 쓴다.
// 좌표는 미리보기 상자 안의 px (왼쪽 위가 0, 아래 · 오른쪽이 +), 각도는 도 · 시계 방향, 0° = 위. 상자(Box)는 출력 화면 기준 0..1
import { DIRECT_CONFIG } from '../media-direct-config';
import type { Box } from './schema';
import { normalizeDeg } from './schema';

export type Pt = { x: number; y: number };
export type Dim = { width: number; height: number };
export type Corner = 'nw' | 'ne' | 'se' | 'sw';
export type Side = 'e' | 'w';
export type HandleId = Corner | Side | 'rotate';
const DEG = Math.PI / 180;

export const rotatePoint = (p: Pt, c: Pt, deg: number): Pt => {
  const a = deg * DEG; const cos = Math.cos(a), sin = Math.sin(a); const dx = p.x - c.x, dy = p.y - c.y;
  return { x: c.x + dx * cos - dy * sin, y: c.y + dx * sin + dy * cos };
};
/** 상자 → px 가운데 · 폭 · 높이 */
export const boxPx = (b: Box, d: Dim) => ({ cx: (b.x + b.w / 2) * d.width, cy: (b.y + b.h / 2) * d.height, w: b.w * d.width, h: b.h * d.height });
/** 가운데 · 폭 · 높이(px) → 상자 */
export const boxFromPx = (cx: number, cy: number, w: number, h: number, d: Dim): Box => ({ x: (cx - w / 2) / d.width, y: (cy - h / 2) / d.height, w: w / d.width, h: h / d.height });

const SIGN: Record<Corner, [number, number]> = { nw: [-1, -1], ne: [1, -1], se: [1, 1], sw: [-1, 1] };
const OPPOSITE: Record<Corner, Corner> = { nw: 'se', ne: 'sw', se: 'nw', sw: 'ne' };

/** 손잡이들의 자리 (돌린 뒤의 px): 모서리 넷 · 변 가운데(오른쪽 · 왼쪽) · 회전 손잡이(위 변 가운데에서 gap만큼 위) */
export function handlePoints(box: Box, d: Dim, rotationDeg = 0, rotateGap: number = DIRECT_CONFIG.handle.rotateGapPx, rotateSide: 'top' | 'bottom' = 'top'): Record<HandleId, Pt> {
  const { cx, cy, w, h } = boxPx(box, d); const c = { x: cx, y: cy };
  const at = (dx: number, dy: number) => rotatePoint({ x: cx + dx, y: cy + dy }, c, rotationDeg);
  return { nw: at(-w / 2, -h / 2), ne: at(w / 2, -h / 2), se: at(w / 2, h / 2), sw: at(-w / 2, h / 2), e: at(w / 2, 0), w: at(-w / 2, 0), rotate: at(0, rotateSide === 'top' ? -h / 2 - rotateGap : h / 2 + rotateGap) };
}
/** 회전 손잡이를 위에 두면 미리보기 밖으로 잘리나 (손잡이 중심이 margin px 안쪽에 못 든다) — 그러면 상자 아래로 뒤집는다 */
export function rotateSideFor(box: Box, d: Dim, rotationDeg = 0, margin = 14): 'top' | 'bottom' {
  const p = handlePoints(box, d, rotationDeg).rotate;
  return p.x < margin || p.y < margin || p.x > d.width - margin || p.y > d.height - margin ? 'bottom' : 'top';
}

/** 점이 돌린 상자 안인가 (상자를 거꾸로 돌려 맞춘다). pad = 누르는 자리를 넓히는 px */
export function hitBox(p: Pt, box: Box, d: Dim, rotationDeg = 0, pad = 0): boolean {
  const { cx, cy, w, h } = boxPx(box, d); const q = rotatePoint(p, { x: cx, y: cy }, -rotationDeg);
  return Math.abs(q.x - cx) <= w / 2 + pad && Math.abs(q.y - cy) <= h / 2 + pad;
}

/**
 * 글자가 상자 안에 실제로 그려진 자리 (상자 왼쪽 위에서 잰 px, 돌리기 전): 왼쪽 정렬 글자는 상자(보통 화면 폭의 93%)보다 훨씬 좁다.
 * 선택 상자 · 누르는 자리는 이 자리에 맞춘다 (hugBox) — 그러지 않으면 글자를 오른쪽으로 옮길 때 상자만 미리보기 밖으로 나가 잘린다. 데이터(Clip.box)는 그대로 — 줄바꿈 폭이다
 */
export type TextExtent = { x: number; y: number; w: number; h: number };
/** 글자 자리 가운데가 상자 가운데에서 떨어진 만큼 (px, 돌리기 전) */
const hugOffset = (box: Box, d: Dim, ext: TextExtent): Pt => { const { w, h } = boxPx(box, d); return { x: ext.x + ext.w / 2 - w / 2, y: ext.y + ext.h / 2 - h / 2 }; };
/** 글자 자리에 맞춘 선택 상자 (같은 돌린 각도로 자기 가운데를 기준으로 돈다 — 손잡이 · 누르는 자리 · 붙기가 그대로 쓴다). ext가 없으면(글자가 아니거나 비었으면) 상자 그대로 */
export function hugBox(box: Box, d: Dim, rotationDeg: number, ext: TextExtent | null): Box {
  if (!ext) return box;
  const { cx, cy } = boxPx(box, d); const o = hugOffset(box, d, ext); const c = rotatePoint({ x: cx + o.x, y: cy + o.y }, { x: cx, y: cy }, rotationDeg);
  return boxFromPx(c.x, c.y, ext.w, ext.h, d);
}
/**
 * 줄바꿈 폭(저장하는 상자)이 가로 범위 range(px, 보통 안전영역)를 넘어가면, 그려진 글자는 그 자리에 둔 채 범위 안으로 좁힌다 — 선택 상자는 글자에 맞는데 품질 점검 · 안전영역 · 내보내기 전 확인은
 * 저장한 상자로 판단하므로, 넓은 빈 상자만 밖으로 나가 "안전영역 밖"으로 잡히고 고침이 글자를 되돌리지 않게. 범위 안이면 상자는 그대로다 (스타일을 바꾼 뒤 줄바꿈이 달라지지 않게 — 필요할 때만 좁힌다).
 * 글자가 범위 밖이면 범위를 글자 + marginPx까지 넓혀 본다. 가장 긴 줄 + marginPx가 하한이라 줄바꿈은 바뀌지 않는다 (좁히기 전 줄은 모두 새 폭에 들고, 들어가지 않던 낱말은 더 좁아도 들어가지 않는다).
 * 정렬이 가운데 · 오른쪽이어도 글자 자리를 지키며 상자를 옮겨 맞춘다. 돌린 상자는 좁히지 않는다. extAt = 그 상자에서 글자가 그려진 자리를 다시 잰다. 세로는 건드리지 않는다 (줄 수 = 상자 높이)
 */
export function fitBoxToText(box: Box, d: Dim, rotationDeg: number, ext: TextExtent | null, extAt: (b: Box) => TextExtent | null, marginPx: number, range: { x0: number; x1: number }): { box: Box; ext: TextExtent | null } {
  if (!ext || rotationDeg) return { box, ext };
  const hug = boxPx(hugBox(box, d, 0, ext), d); const lo = Math.min(range.x0, hug.cx - hug.w / 2 - marginPx), hi = Math.max(range.x1, hug.cx + hug.w / 2 + marginPx);
  const within = (b: Box) => b.x * d.width >= lo - 1e-6 && (b.x + b.w) * d.width <= hi + 1e-6;
  if (within(box)) return { box, ext };
  // 글자 자리(가운데)를 지키는 폭 w의 상자
  const keep = (w: number): { box: Box; ext: TextExtent } | null => {
    const nb = { ...box, w }; const e2 = extAt(nb); if (!e2) return null;
    const c = boxPx(hugBox(nb, d, 0, e2), d); return { box: { ...nb, x: nb.x + (hug.cx - c.cx) / d.width }, ext: e2 };
  };
  const minW = (ext.w + marginPx) / d.width; let best = keep(minW); if (!best) return { box, ext };
  let a = minW, b = box.w; // 들어가는 가장 넓은 폭 (이분)
  for (let i = 0; i < 14; i++) { const m = (a + b) / 2; const r = keep(m); if (r && within(r.box)) { best = r; a = m; } else b = m; }
  return best;
}
/** 옮기거나 키운 뒤의 글자 상자: 그려진 글자가 미리보기 안에 남게 밀고, 저장한 상자가 안전영역(range)을 넘으면 글자 자리를 지키며 좁힌다 (Quick · Fine-tune 공통) */
export function settleText(box: Box, d: Dim, rotationDeg: number, ext: TextExtent | null, extAt: (b: Box) => TextExtent | null, marginPx: number, range: { x0: number; x1: number }): Box {
  return fitBoxToText(shiftInside(box, d, rotationDeg, ext), d, rotationDeg, ext, extAt, marginPx, range).box;
}
/** 그려진 글자(돌렸으면 돌린 채)가 미리보기 안에 들도록 상자를 민다 */
export function shiftInside(box: Box, d: Dim, rotationDeg: number, ext: TextExtent | null): Box {
  const s = insideShift(hugBox(box, d, rotationDeg, ext), d, rotationDeg);
  return { ...box, x: box.x + s.x / d.width, y: box.y + s.y / d.height };
}

/** 돌린 상자의 네 모서리가 미리보기(0..d) 밖으로 나간 만큼 되돌리는 이동 (px). 화면보다 크면 왼쪽 · 위를 맞춘다 */
export function insideShift(box: Box, d: Dim, rotationDeg = 0): Pt {
  const p = handlePoints(box, d, rotationDeg); const xs = [p.nw.x, p.ne.x, p.se.x, p.sw.x], ys = [p.nw.y, p.ne.y, p.se.y, p.sw.y];
  const fit = (lo: number, hi: number, size: number) => (lo < 0 ? -lo : hi > size ? size - hi : 0);
  return { x: fit(Math.min(...xs), Math.max(...xs), d.width), y: fit(Math.min(...ys), Math.max(...ys), d.height) };
}
/** 세계 좌표의 anchor(px)를 고정하고 비율 그대로 k배 — 글자 크기를 글자 자리의 모서리 기준으로 키우고 줄일 때 (상자도 같은 점을 지난다) */
export function scaleBoxAbout(box: Box, d: Dim, anchor: Pt, k: number): Box {
  const { cx, cy, w, h } = boxPx(box, d); return boxFromPx(anchor.x + k * (cx - anchor.x), anchor.y + k * (cy - anchor.y), w * k, h * k, d);
}

export type Pickable = { id: string; box: Box; rotationDeg?: number; z: number };
/**
 * 누른 곳의 클립: 위에 있는 것(z가 큰 것)이 먼저. 이미 고른 것이 그 자리에 있으면 그것을 먼저 (끌기 — 고른 것을 그대로 끌 수 있게).
 * cycle = true면(같은 자리를 다시 누를 때) 고른 것 바로 아래 것 (맨 아래면 맨 위로 돌아간다). 없으면 null (빈 곳 → 장면)
 */
export function pickAt(p: Pt, items: readonly Pickable[], d: Dim, o: { current?: string | null; cycle?: boolean; pad?: number } = {}): string | null {
  const under = [...items].filter((i) => hitBox(p, i.box, d, i.rotationDeg ?? 0, o.pad ?? 0)).sort((a, b) => b.z - a.z);
  if (!under.length) return null;
  const cur = o.current ? under.findIndex((i) => i.id === o.current) : -1;
  if (o.cycle && DIRECT_CONFIG.cycleOverlaps && cur >= 0 && under.length > 1) return under[(cur + 1) % under.length]!.id;
  return (cur >= 0 ? under[cur] : under[0])!.id;
}

export type Limited = 'min' | 'max' | null;
export type Limits = { minW: number; maxW: number; minH: number; maxH: number };
/** 모서리 · 변을 끈 결과: 새 상자와 한도에 걸렸는지 (읽기값이 이유를 말한다 — 에러 상자 없음) */
export type Resized = { box: Box; limited: Limited; scale: number };
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** 반대쪽 모서리(anchor)를 세계 좌표에 고정하고 새 폭 · 높이로 놓은 상자 */
function placeFromCorner(box: Box, d: Dim, rot: number, corner: Corner, w2: number, h2: number): Box {
  const { cx, cy, w, h } = boxPx(box, d); const c = { x: cx, y: cy }; const [sx, sy] = SIGN[corner]; const op = SIGN[OPPOSITE[corner]];
  const anchor = rotatePoint({ x: cx + (op[0] * w) / 2, y: cy + (op[1] * h) / 2 }, c, rot);
  // 새 가운데: anchor에서 (돌린) 상자 안쪽 방향으로 폭 · 높이의 절반씩
  const center = rotatePoint({ x: anchor.x + (sx * w2) / 2, y: anchor.y + (sy * h2) / 2 }, anchor, rot);
  return boxFromPx(center.x, center.y, w2, h2, d);
}
/** 모서리 손잡이를 pointer(px)까지 끈다. keepRatio면 비율 그대로(더 많이 늘어난 쪽을 따른다). 한도(Limits)에서 멈추고 그것을 알린다 */
export function resizeCorner(o: { box: Box; d: Dim; rotationDeg?: number; corner: Corner; pointer: Pt; keepRatio: boolean; limits: Limits }): Resized {
  const rot = o.rotationDeg ?? 0; const { cx, cy, w, h } = boxPx(o.box, o.d); const c = { x: cx, y: cy };
  const [sx, sy] = SIGN[o.corner]; const op = SIGN[OPPOSITE[o.corner]];
  const anchor = rotatePoint({ x: cx + (op[0] * w) / 2, y: cy + (op[1] * h) / 2 }, c, rot);
  const v = rotatePoint(o.pointer, anchor, -rot); // anchor에서 본 (상자 방향) 끌린 자리
  const wantW = Math.max(1, sx * (v.x - anchor.x)), wantH = Math.max(1, sy * (v.y - anchor.y));
  const L = o.limits; let w2: number, h2: number; let limited: Limited = null;
  if (o.keepRatio) {
    // 비율 그대로: 끈 자리를 상자 대각선에 비춘 만큼 (세로로 몇 px만 끌어도 납작한 상자가 몇 배로 뛰지 않는다)
    let k = Math.max(0, ((v.x - anchor.x) * sx * w + (v.y - anchor.y) * sy * h) / (w * w + h * h));
    const lo = Math.max(L.minW / w, L.minH / h), hi = Math.min(L.maxW / w, L.maxH / h);
    if (k < lo) { k = lo; limited = 'min'; } else if (k > hi) { k = hi; limited = 'max'; }
    w2 = w * k; h2 = h * k;
  } else {
    w2 = clamp(wantW, L.minW, L.maxW); h2 = clamp(wantH, L.minH, L.maxH);
    limited = wantW < L.minW || wantH < L.minH ? 'min' : wantW > L.maxW || wantH > L.maxH ? 'max' : null;
  }
  return { box: placeFromCorner(o.box, o.d, rot, o.corner, w2, h2), limited, scale: w2 / w };
}
/** 비율 그대로 k배 (k는 이미 한도 안): 키보드 · 글자 크기를 정수 px로 맞춘 뒤 */
export function scaleFromCorner(box: Box, d: Dim, rot: number, corner: Corner, k: number): Box {
  const { w, h } = boxPx(box, d); return placeFromCorner(box, d, rot, corner, w * k, h * k);
}

/** 변 손잡이(오른쪽 · 왼쪽)로 폭만 바꾼다 (글자: 줄바꿈이 달라진다). 반대쪽 변이 그대로 */
export function resizeSide(o: { box: Box; d: Dim; rotationDeg?: number; side: Side; pointer: Pt; minW: number; maxW: number }): Resized {
  const rot = o.rotationDeg ?? 0; const { cx, cy, w, h } = boxPx(o.box, o.d); const c = { x: cx, y: cy }; const s = o.side === 'e' ? 1 : -1;
  const anchor = rotatePoint({ x: cx - (s * w) / 2, y: cy }, c, rot);
  const v = rotatePoint(o.pointer, anchor, -rot);
  const want = Math.max(1, s * (v.x - anchor.x)); const w2 = clamp(want, o.minW, o.maxW);
  const center = rotatePoint({ x: anchor.x + (s * w2) / 2, y: anchor.y }, anchor, rot);
  return { box: boxFromPx(center.x, center.y, w2, h, o.d), limited: want < o.minW ? 'min' : want > o.maxW ? 'max' : null, scale: w2 / w };
}

/** 가운데에서 pointer를 향한 각도 (도, 0 = 위, 시계 방향) */
export const angleFromPointer = (center: Pt, p: Pt): number => normalizeDeg((Math.atan2(p.x - center.x, -(p.y - center.y)) * 180) / Math.PI);
/** step도 단위로 붙는다 (free면 그대로 — Alt). 0° 부근은 늘 0으로 붙는다 */
export function snapAngle(deg: number, step: number = DIRECT_CONFIG.rotation.snapDeg, free = false): { deg: number; snapped: boolean } {
  const n = normalizeDeg(deg);
  if (free || step <= 0) return { deg: Math.round(n * 10) / 10, snapped: false };
  const r = normalizeDeg(Math.round(n / step) * step);
  return { deg: r === 0 ? 0 : r, snapped: true };
}
/** 키보드 한 걸음 (dir = ±1) — [ ] 는 1°, Shift는 15° */
export const stepRotation = (deg: number, dir: 1 | -1, big: boolean): number => {
  const k = big ? DIRECT_CONFIG.rotation.keyBigDeg : DIRECT_CONFIG.rotation.keyDeg;
  return normalizeDeg(Math.round((deg + dir * k) / k) * k);
};

export type GuideLabel = 'Centre' | 'Safe zone' | 'Edge';
export type Guide = { axis: 'x' | 'y'; at: number; label: GuideLabel };
/**
 * 옮기는 상자를 가운데선 · 안전영역선 · 화면 가장자리에 붙인다 (tolPx 안에서, 가장 가까운 것 하나씩 — 가로 · 세로 따로). enabled = false면(Ctrl · ⌘) 그대로.
 * 상자의 왼쪽 · 가운데 · 오른쪽(위 · 가운데 · 아래)이 대상선에 닿는다. 돌린 상자는 돌리기 전 상자로 본다
 */
export function snapMove(box: Box, d: Dim, safe: Box, o: { tolPx?: number; enabled?: boolean } = {}): { box: Box; guides: Guide[] } {
  if (o.enabled === false) return { box, guides: [] };
  const tol = o.tolPx ?? DIRECT_CONFIG.snapPx;
  const targets = (axis: 'x' | 'y'): { at: number; label: GuideLabel }[] => {
    const s = axis === 'x' ? { a: safe.x, b: safe.x + safe.w } : { a: safe.y, b: safe.y + safe.h };
    return [{ at: 0.5, label: 'Centre' }, { at: s.a, label: 'Safe zone' }, { at: s.b, label: 'Safe zone' }, { at: 0, label: 'Edge' }, { at: 1, label: 'Edge' }];
  };
  const one = (axis: 'x' | 'y'): { shift: number; guide: Guide | null } => {
    const size = axis === 'x' ? d.width : d.height; const start = axis === 'x' ? box.x : box.y; const len = axis === 'x' ? box.w : box.h;
    let best: { shift: number; guide: Guide } | null = null;
    for (const mine of [start, start + len / 2, start + len]) for (const t of targets(axis)) {
      const delta = t.at - mine;
      if (Math.abs(delta) * size <= tol && (!best || Math.abs(delta) < Math.abs(best.shift))) best = { shift: delta, guide: { axis, at: t.at, label: t.label } };
    }
    return best ?? { shift: 0, guide: null };
  };
  const x = one('x'), y = one('y');
  return { box: { ...box, x: box.x + x.shift, y: box.y + y.shift }, guides: [x.guide, y.guide].filter((g): g is Guide => !!g) };
}

/**
 * 모서리 크기 조절의 한도를 클립 종류별로: 글자는 크기(px) 한도를 비율로, 요소는 짧은 변 비율을 px로.
 * frame = 끄는 상자 (글자 자리에 맞춘 선택 상자 — 기본은 box 자신). 한도는 배율로 정해 frame의 크기에 곱한다: 글자 크기 한도와 box가 화면을 넘지 않는 한도 중 먼저 닿는 쪽
 */
export function textLimits(box: Box, d: Dim, size: number, minSize: number, maxSize: number, frame: Box = box): Limits {
  const b = boxPx(box, d), f = boxPx(frame, d); const lo = minSize / size, hi = maxSize / size;
  // 한도: 글자 크기 최대 · 그리고 화면 안 (폭 · 높이가 화면을 넘지 않는다 — 저장 검증은 0..2 · 화면 밖으로 사라지지도 않게)
  return { minW: f.w * lo, maxW: f.w * Math.min(hi, d.width / b.w), minH: f.h * lo, maxH: f.h * Math.min(hi, d.height / b.h) };
}
/** 키보드로 글자 크기를 키울 때의 상한: 글자 크기 최대와, 상자 폭이 화면 폭을 넘지 않는 크기 중 작은 것 */
export const textSizeCap = (box: Box, d: Dim, size: number, maxSize: number): number => Math.max(1, Math.min(maxSize, Math.floor((size * d.width) / Math.max(1, boxPx(box, d).w))));
export function elementLimits(d: Dim, min: number = DIRECT_CONFIG.element.min, max: number = DIRECT_CONFIG.element.max): Limits {
  const short = Math.min(d.width, d.height); return { minW: min * short, maxW: max * short, minH: min * short, maxH: max * short };
}
