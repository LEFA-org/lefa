// 글자 모양 (슬라이스 C — FT-C01 · C02): 글꼴 고르기 · Looks(한 번에 고르는 모양) · 글자 줄의 자리와 배경 상자의 자리.
// 순수 · 잎 모듈. 미리보기(PreviewText)와 내보내기(scene-render paintOverlay)가 같은 layoutText()의 결과를 그린다 — 줄 나누기 · 줄 높이 · 배경 상자가 한 곳에서 정해진다
import { FONT_FALLBACK, TEXT_FONTS, DEFAULT_FONT_ID, TEXT_LOOKS, TEXT_LOOK_IDS, TEXT_STYLE_CONFIG, type TextFont, type TextLookId } from '../media-text-style-config';
import { LINE_HEIGHT, wrapText } from '../media-export/render-plan';
import type { TextStyle } from './schema';

// ── 글꼴 ──
export const fontById = (id: string | undefined | null): TextFont => TEXT_FONTS.find((f) => f.id === id) ?? TEXT_FONTS.find((f) => f.id === DEFAULT_FONT_ID)!;
/** 글꼴이 가진 굵기 중 가장 가까운 것 (같은 거리면 가는 쪽) — 굵기가 하나뿐인 글꼴을 억지로 굵게 그리지 않는다 */
export function resolveFontWeight(font: Pick<TextFont, 'weights'>, weight: number): 400 | 500 | 700 {
  let best = font.weights[0]!;
  for (const w of font.weights) if (Math.abs(w - weight) < Math.abs(best - weight)) best = w;
  return best;
}
const quote = (n: string) => `"${n}"`;
/** CSS font-family (캔버스 · DOM 같이). 고른 글꼴이 앞, 뒤에 기본 글꼴 · 시스템 글꼴 */
export function fontStack(id: string | undefined | null): string {
  const f = fontById(id);
  return [...f.css, ...FONT_FALLBACK.filter((n) => !f.css.includes(n))].map((n) => (n.includes(' ') ? quote(n) : n)).join(', ');
}
/** 글자 스타일 → 그릴 굵기 (글꼴에 맞춰) */
export const drawWeight = (st: Pick<TextStyle, 'weight' | 'family'>): 400 | 500 | 700 => resolveFontWeight(fontById(st.family), st.weight);
/** 캔버스 font 속성 · DOM fontWeight/fontFamily가 같은 값을 쓰게 */
export const canvasFont = (st: Pick<TextStyle, 'weight' | 'family'>, px: number): string => `${drawWeight(st)} ${px}px ${fontStack(st.family)}`;

// ── Looks ──
const lc = (x: string) => x.toLowerCase();
/** 칸 하나씩 견준다 — JSON.stringify는 키 순서에 기대는데 저장소(jsonb)가 키를 다시 늘어놓는다 */
const sameStroke = (a: TextStyle['stroke'], b: TextStyle['stroke']) => (!a && !b) || (!!a && !!b && a.width === b.width && lc(a.color) === lc(b.color));
const sameShadow = (a: TextStyle['shadow'], b: TextStyle['shadow']) => (!a && !b) || (!!a && !!b && lc(a.color) === lc(b.color) && a.blur === b.blur && a.dx === b.dx && a.dy === b.dy);
const sameBox = (a: TextStyle['background'], b: TextStyle['background']) => (!a && !b) || (!!a && !!b && lc(a.color) === lc(b.color) && a.opacity === b.opacity && a.corners === b.corners);
/** 스타일이 어느 Look과 같은가 (외곽선 · 그림자 · 배경 상자 — 그 Look이 색도 정하면 글자 색도). 아무것도 아니면 'custom' (편집한 뒤) */
export function lookOf(st: TextStyle): TextLookId | 'custom' {
  for (const id of TEXT_LOOK_IDS) {
    const L = TEXT_LOOKS[id];
    if (sameStroke(st.stroke, L.stroke) && sameShadow(st.shadow, L.shadow) && sameBox(st.background, L.background) && (!L.color || lc(st.color) === lc(L.color))) return id;
  }
  return 'custom';
}
/** Look을 입힌 스타일: 전 Look의 외곽선 · 그림자 · 배경 상자는 지우고 새로 정한다. 글꼴 · 크기 · 굵기 · 정렬은 그대로 */
export function applyLook(st: TextStyle, id: TextLookId): TextStyle {
  const { stroke: _s, shadow: _h, background: _b, ...base } = st; void _s; void _h; void _b;
  const L = TEXT_LOOKS[id];
  return { ...base, ...(L.color ? { color: L.color } : {}), ...(L.stroke ? { stroke: { ...L.stroke } } : {}), ...(L.shadow ? { shadow: { ...L.shadow } } : {}), ...(L.background ? { background: { ...L.background } } : {}) };
}

// ── 줄의 자리 ──
export type LaidLine = {
  text: string;
  /** 줄 글자의 왼쪽 끝 · 줄 상자의 위 (상자 왼쪽 위가 0, 출력 px) · 글자 넓이 · 이 줄 첫 글자가 전체 글자(줄 순서대로)에서 몇 번째인가 */
  x: number; y: number; w: number; first: number; count: number;
};
export type TextLayout = {
  lines: LaidLine[]; chars: number;
  /** 배경 상자 (상자 왼쪽 위 기준, 출력 px) — 글자 줄을 감싼다. 없으면 null */
  bg: { x: number; y: number; w: number; h: number; r: number } | null;
  /** 움직임(크기 · 기울기)의 기준점 — 글자 덩어리의 가운데 */
  origin: { x: number; y: number };
};
const chars = (s: string) => Array.from(s).length;

/**
 * 글자 상자(폭 w · 높이 h, 출력 px) 안에 글자 줄을 놓는다. 줄 나누기 · 줄 높이 · 최대 줄 수는 내보내기가 늘 쓰던 그대로 (render-plan wrapText · LINE_HEIGHT).
 * 배경 상자가 있으면 글자는 양옆으로 padX만큼 안쪽에 놓이고 배경은 글자 줄을 감싼다 — 글자 상자 밖으로 나가지 않는다 (자리 · 안전영역 계산이 그대로)
 * measure는 이미 그 글꼴 · 크기로 맞춘 글자 넓이 함수
 */
export function layoutText(text: string, box: { w: number; h: number }, st: Pick<TextStyle, 'align' | 'background'>, px: number, measure: (s: string) => number): TextLayout {
  const B = TEXT_STYLE_CONFIG.background; const pad = st.background ? B.padX * px : 0;
  const inner = Math.max(1, box.w - 2 * pad);
  const maxLines = Math.max(1, Math.floor(box.h / (px * LINE_HEIGHT) + 0.5)) || 1;
  let n = 0;
  const lines = wrapText(text, inner, measure, maxLines).map((t, i): LaidLine => {
    const w = measure(t); const free = inner - w;
    const x = pad + (st.align === 'center' ? free / 2 : st.align === 'right' ? free : 0);
    const l = { text: t, x, y: i * px * LINE_HEIGHT, w, first: n, count: chars(t) }; n += l.count; return l;
  });
  const left = Math.min(...lines.map((l) => l.x)); const right = Math.max(...lines.map((l) => l.x + l.w)); const h = lines.length * px * LINE_HEIGHT;
  const bg = st.background
    ? { x: Math.max(0, left - pad), y: 0, w: Math.min(box.w, right - left + 2 * pad), h, r: st.background.corners === 'square' ? 0 : st.background.corners === 'pill' ? h / 2 : B.radiusEm * px } : null;
  return { lines, chars: n, bg, origin: bg ? { x: bg.x + bg.w / 2, y: h / 2 } : { x: (left + right) / 2, y: h / 2 } };
}

/** 그려진 글자(배경 상자가 있으면 그 상자)가 차지한 자리 — 상자 왼쪽 위 기준 px. 선택 상자가 글자에 맞는다 (selection-geometry hugBox) */
export function layoutExtent(lay: TextLayout, px: number): { x: number; y: number; w: number; h: number } | null {
  if (lay.bg) return { x: lay.bg.x, y: lay.bg.y, w: lay.bg.w, h: lay.bg.h };
  const lines = lay.lines.filter((l) => l.text); if (!lines.length) return null;
  const x = Math.min(...lines.map((l) => l.x)); const right = Math.max(...lines.map((l) => l.x + l.w));
  return { x, y: 0, w: right - x, h: lay.lines.length * px * LINE_HEIGHT };
}

/** 줄 글자를 그리는 y (줄 상자의 위에서 — baseline top으로 그릴 때). 줄 높이의 남는 몫을 위아래로 나눈다 */
export const lineTextY = (line: Pick<LaidLine, 'y'>, px: number): number => line.y + ((LINE_HEIGHT - 1) / 2) * px;

/** 외곽선 두께 · 그림자 · 거리를 출력 px로 (1080 기준 → 짧은 변) */
export const lookPx = (v: number, shortSide: number): number => (v * shortSide) / 1080;

/** #rrggbb(aa) + 곱할 투명도 → rgba() (캔버스 · CSS 같이). 모르는 모양은 그대로 */
export function cssColor(hex: string, alpha = 1): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})?$/i.exec(hex.trim()); if (!m) return hex;
  const a = (m[4] ? parseInt(m[4], 16) / 255 : 1) * Math.max(0, Math.min(1, alpha));
  return `rgba(${parseInt(m[1]!, 16)}, ${parseInt(m[2]!, 16)}, ${parseInt(m[3]!, 16)}, ${Number(a.toFixed(4))})`;
}

/**
 * 그림자 거리를 캔버스용으로: 캔버스의 shadowOffset은 현재 변환(회전 · 크기)을 따르지 않지만 CSS text-shadow는 글자와 함께 돌고 커진다.
 * 그래서 (dx, dy)를 돌린 각도(도, 시계 방향 — 요소 회전 + 움직임 회전)만큼 돌리고 크기 배율을 곱한다 (출력 px)
 */
export function shadowOffset(dx: number, dy: number, rotationDeg: number, scale = 1): { x: number; y: number } {
  const a = (rotationDeg * Math.PI) / 180; const cos = Math.cos(a), sin = Math.sin(a);
  return { x: (dx * cos - dy * sin) * scale, y: (dx * sin + dy * cos) * scale };
}
