// 부품 확인 (S3 · PT01 · PT02) — 파일을 읽지 않는 순수 함수. 모델의 줄(LDraw 부품 · 색)이 BrickLink 번호 · 색에 확실히 맞는지,
// 아니면 왜 확인이 필요한지, 고를 수 있는 후보는 무엇인지. 창작자가 고른 것(part_overrides)이 있으면 그것이 이긴다 — 모델 파일은 그대로
import type { Catalog } from '@lefa/pipeline/catalog';
import { LDRAW_TO_BRICKLINK } from './colors';
import { EDGE_COLOUR, MAIN_COLOUR, palette } from './colour-choice';
import { family } from './compare';

/** 확인이 필요한 이유: 색을 모른다(본색 · 외곽선색) · 색에 BrickLink 짝이 없다 · 부품에 BrickLink 번호가 없다 · LDraw에서 이름이 바뀐 부품 · LDraw 목록에 없다 */
export type CheckReason = 'colour-unknown' | 'colour-nomatch' | 'no-number' | 'renamed' | 'not-in-library';
/** matched: 카탈로그로 확실히 맞췄다 · check: 번호나 색이 불확실 · missing: BrickLink 번호를 찾지 못했다 · checked: 창작자가 정했다 */
export type CheckStatus = 'matched' | 'check' | 'missing' | 'checked';
export type Override = { item: string; blColor: number; originalItem: string | null; originalColor: number | null; decidedAt: string };
export type Resolved = { item: string | null; blColor: number | null; status: CheckStatus; reasons: CheckReason[] };

/** BrickLink 번호로 받는 글자 (BrickLink 품목 번호: 문자 · 숫자 · . _ - , 40자까지) */
export const BL_ITEM = /^[A-Za-z0-9][\w.-]{0,39}$/;
/** 우리가 아는 BrickLink 색 번호 (LDraw 색과 짝이 있는 것만 고를 수 있다) */
export const BL_COLOURS: ReadonlySet<number> = new Set(Object.values(LDRAW_TO_BRICKLINK));

/** 카탈로그만으로 맞춘 결과 — lookup.toBrickLink와 같은 규칙이고, 이유를 글이 아니라 코드로 돌려준다 */
export function catalogMatch(cat: Catalog, part: string, color: number): Omit<Resolved, 'status'> & { status: Exclude<CheckStatus, 'checked'> } {
  const id = part.toLowerCase(); const p = cat.parts[id]; const reasons: CheckReason[] = [];
  const blColor = LDRAW_TO_BRICKLINK[color] ?? null;
  if (color === MAIN_COLOUR || color === EDGE_COLOUR) reasons.push('colour-unknown');
  else if (blColor === null) reasons.push('colour-nomatch');
  if (!p) return { item: null, blColor, status: 'missing', reasons: ['not-in-library', ...reasons] };
  if (!p[1] && !/^\d+$/.test(id)) reasons.unshift('no-number');
  if (p[0].startsWith('~')) reasons.unshift('renamed');
  return { item: p[1] ?? id, blColor, status: reasons.length ? 'check' : 'matched', reasons };
}

/** 창작자가 고른 것이 있으면 그것 (이유는 남겨 둔다 — 왜 확인했는지 보여 줄 때) */
export function resolveLine(cat: Catalog, part: string, color: number, o?: Override | null): Resolved {
  const m = catalogMatch(cat, part, color);
  return o ? { item: o.item, blColor: o.blColor, status: 'checked', reasons: m.reasons } : m;
}

/** 카탈로그가 아는 BrickLink 번호: LDraw가 적어 둔 번호, 없으면 숫자로만 된 LDraw 번호(BrickLink와 같다 — toBrickLink와 같은 규칙) */
const blNumber = (cat: Catalog, ldraw: string) => { const p = cat.parts[ldraw]; return p ? p[1] ?? (/^\d+$/.test(ldraw) && !p[0].startsWith('~') ? ldraw : null) : null; };
const families = new WeakMap<Catalog, Map<string, string[]>>();
function familyIndex(cat: Catalog): Map<string, string[]> {
  let f = families.get(cat); if (f) return f;
  f = new Map();
  for (const [id, [name]] of Object.entries(cat.parts)) if (blNumber(cat, id) && !name.startsWith('~')) { const k = family(id); f.set(k, [...(f.get(k) ?? []), id]); }
  families.set(cat, f); return f;
}

export type PartOption = { item: string; name: string; likely: boolean };
/**
 * 이 줄에 고를 수 있는 BrickLink 번호: 카탈로그가 맞춘 번호(가장 그럴듯함) → 이름이 바뀐 부품의 새 번호 → 같은 계열의 변형(3648a · 3648b), 4개까지.
 * 지어내지 않는다 — 카탈로그에 있는 번호만
 */
export function partOptions(cat: Catalog, part: string): PartOption[] {
  const id = part.toLowerCase(); const out = new Map<string, PartOption>();
  const add = (ldraw: string, likely = false) => { const item = blNumber(cat, ldraw); if (item && !out.has(item)) out.set(item, { item, name: cat.parts[ldraw]![0].replace(/^~/, ''), likely }); };
  const own = cat.parts[id];
  if (own && !own[0].startsWith('~')) add(id, true);
  let cur = id; let p = own;
  for (let i = 0; i < 4 && p?.[2]; i++) { cur = p[2]; p = cat.parts[cur]; }
  if (cur !== id) add(cur, out.size === 0);
  for (const sib of (familyIndex(cat).get(family(id)) ?? []).sort()) add(sib);
  return [...out.values()].slice(0, 4);
}

export type BlColour = { id: number; ldraw: number; name: string; rgb: string };
/** 색 고르기: LDraw 색 이름 · 색으로 BrickLink 색 번호를 고른다 (흔한 색 먼저) */
export function blColours(cat: Catalog): BlColour[] {
  return palette(cat).filter((c) => LDRAW_TO_BRICKLINK[c.code] !== undefined).map((c) => ({ id: LDRAW_TO_BRICKLINK[c.code]!, ldraw: c.code, name: c.name, rgb: c.rgb }));
}
