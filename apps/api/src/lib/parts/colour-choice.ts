// 색을 정해야 하는 BOM 줄 (09-04 · 09-06) — 파일을 읽지 않는 순수 함수
import type { Catalog } from '@lefa/pipeline/catalog';
import { LDRAW_TO_BRICKLINK } from './colors';

/** LDraw "Main colour": 부품이 놓인 자리의 색을 따른다는 뜻이라 실제 색을 알 수 없다. 24는 외곽선 색 */
export const MAIN_COLOUR = 16;
export const EDGE_COLOUR = 24;

/** unknown: 색을 모른다(16 · 24 · 카탈로그에 없는 코드) — 가진 것과 견줄 수 없다. nomatch: 진짜 색이지만 BrickLink에 짝이 없다 — 살 때 색을 골라야 한다 */
export type ColourIssue = 'unknown' | 'nomatch';

/** bom()은 parts.json에 없는 색 코드를 "Colour 123"으로 채운다 — 그 이름이면 모르는 색 */
const FALLBACK_NAME = /^Colour \d+$/;

/** 이 BOM 색이 색 결정이 필요한가. cat이 비어 있어도(카탈로그를 못 읽어도) BOM 파일이 이름을 아는 색은 아는 색으로 본다 */
export function colourIssue(code: number, name: string, cat?: Catalog | null): ColourIssue | null {
  if (code === MAIN_COLOUR || code === EDGE_COLOUR) return 'unknown';
  if (!cat?.colors[String(code)] && FALLBACK_NAME.test(name)) return 'unknown';
  return LDRAW_TO_BRICKLINK[code] === undefined ? 'nomatch' : null;
}

// 사람들이 가장 많이 고르는 색: 검정 · 흰색 · 빨강 · 파랑 · 노랑 · 초록 · 회색들 · 갈색 · 주황 · 탄(LDraw 코드)
const COMMON_FIRST = [0, 15, 4, 1, 14, 2, 71, 72, 70, 19, 25, 5, 6, 10, 320, 272, 484, 26, 27];

export type PaletteColour = { code: number; name: string; rgb: string };
/** 색 고르기 목록: 흔한 색 → BrickLink와 짝이 있는 색(이름순) → 나머지(이름순). 16 · 24는 뺀다 — 고를 수 있는 건 진짜 색뿐 */
export function palette(cat: Catalog): PaletteColour[] {
  const rank = (code: number) => { const i = COMMON_FIRST.indexOf(code); return i >= 0 ? i : LDRAW_TO_BRICKLINK[code] !== undefined ? 100 : 200; };
  return Object.entries(cat.colors).map(([code, [name, rgb]]) => ({ code: Number(code), name, rgb })).filter((c) => c.code !== MAIN_COLOUR && c.code !== EDGE_COLOUR && cat.colors[String(c.code)])
    .sort((a, b) => rank(a.code) - rank(b.code) || a.name.localeCompare(b.name));
}

/** 줄 키: 부품 번호(소문자) + 원래 색. 비교 · 표 · 저장이 모두 같은 키를 쓴다 */
export const lineKey = (part: string, color: number) => `${part.toLowerCase()}:${color}`;
