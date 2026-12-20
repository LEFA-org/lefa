// 대체 부품 제안 (09-09): 무엇이 다른지. 카탈로그(LDraw 이름 · 색 · 옮겨 간 번호)에 있는 것만 말한다 — 연결 · 안전은 카탈로그에 없으면 "모른다"고 한다.
// 순수 함수 (파일 · 네트워크 없음)
import type { Catalog } from '@lefa/pipeline/catalog';
import { partInfo } from './lookup';

/** mould: 같은 계열의 다른 몰드(3023 ↔ 3023b) · alias: LDraw에서 번호가 옮겨 간 같은 부품 · colour: 안 보이는 자리의 다른 색 */
export type AltKind = 'mould' | 'alias' | 'colour';
export type SubDiff = {
  /** same: 같은 LDraw 부품 · mould: 같은 계열의 다른 몰드 · alias: 번호만 바뀐 같은 부품 */
  shape: 'same' | 'mould' | 'alias';
  fromId: string; toId: string; fromName: string; toName: string;
  /** LDraw 이름이 같은가 — 같으면 모양 이름으로는 구별되지 않는다 */
  sameName: boolean;
  colourChanged: boolean; fromColour: string; toColour: string;
  /** 안 보이는 자리라서 색이 달라도 된다 */
  hidden: boolean;
};

/** LDraw에서 옮겨 간 부품이면 그 끝 번호 (~Moved to). 아니면 null */
export function movedTo(cat: Catalog, id: string): string | null {
  let cur = id.toLowerCase(); let moved = false;
  for (let i = 0; i < 4; i++) {
    const p = cat.parts[cur]; const next = p?.[2];
    if (!next || next === cur) break;
    cur = next; moved = true;
  }
  const end = cat.parts[cur];
  return moved && end && !end[0].startsWith('~') ? cur : null;
}

export function describeDiff(cat: Catalog, from: { ldraw: string; colour: string }, to: { ldraw: string; colour: string }, via: 'base' | 'mould' | 'alias', hidden: boolean): SubDiff {
  const fn = partInfo(cat, from.ldraw).name; const tn = partInfo(cat, to.ldraw).name;
  return {
    shape: from.ldraw.toLowerCase() === to.ldraw.toLowerCase() ? 'same' : via === 'alias' ? 'alias' : 'mould',
    fromId: from.ldraw.toLowerCase(), toId: to.ldraw.toLowerCase(), fromName: fn, toName: tn, sameName: fn.toLowerCase() === tn.toLowerCase(),
    colourChanged: from.colour !== to.colour, fromColour: from.colour, toColour: to.colour, hidden,
  };
}

/** BrickLink 줄의 REMARKS에도 남는 "승인한 대체" 이유 (계획에 승인을 적용한 줄 — substitutes · optimize가 같은 문장을 쓴다) */
export function describeSubstitute(d: SubDiff, to: { itemId: string; colorName: string }, from: { itemId: string; colorName: string }): string {
  const parts: string[] = [];
  if (d.shape !== 'same') parts.push(`${d.shape === 'alias' ? 'renamed' : 'other mould'} ${to.itemId} instead of ${from.itemId}`);
  if (d.colourChanged) parts.push(`${to.colorName} instead of ${from.colorName}`);
  return `You approved a substitute: ${parts.join(', ')}`;
}
