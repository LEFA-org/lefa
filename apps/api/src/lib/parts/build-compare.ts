// Build this: BOM 줄마다 내 부품과 견준다. 사용자가 고른 색(09-06)은 견줄 때만 바꿔 쓴다 — BOM 줄 자체는 그대로
import { compare, summarize, type CompareRow, type CompareSummary, type Have, type Status } from './compare';
import { lineKey, type ColourIssue } from './colour-choice';

export type BomNeedLine = { part: string; color: number; qty: number; issue: ColourIssue | null };
/** 줄 하나의 결과. color는 견준 색(고른 색이 있으면 그 색), lineColor는 BOM의 원래 색 */
export type LineRow = CompareRow & { lineColor: number; chosen: boolean };

/** lines: BOM 줄(부품 · 원래 색 · 개수 · 색 문제). choices: 줄 키(lineKey) → 고른 LDraw 색. 키는 원래 줄 키 */
export function compareLines(lines: BomNeedLine[], have: Have[], choices: Map<string, number> = new Map()): { rows: Map<string, LineRow>; summary: CompareSummary } {
  const eff = lines.map((l) => { const c = choices.get(lineKey(l.part, l.color)); return { l, color: c ?? l.color, chosen: c !== undefined, colour: c !== undefined ? null : l.issue }; });
  // 같은 부품 · 같은 (고른) 색은 한 묶음으로 견준다 — 고른 색이 이미 있는 줄과 같아질 수 있다
  const grouped = compare(eff.map((e) => ({ part: e.l.part, color: e.color, qty: e.l.qty, colour: e.colour })), have);
  const group = new Map(grouped.rows.map((r) => [lineKey(r.part, r.color), r]));
  // 묶음이 가진 수를 줄에 앞에서부터 나눠 준다: 줄마다 모자란 수가 맞는다
  const left = new Map(grouped.rows.map((r) => [lineKey(r.part, r.color), r.have]));
  // 가진 것은 BOM에 원래 그 색으로 있던 줄이 먼저 가져간다 — 내가 고른 색 줄은 남는 것을 받는다
  const share = new Map<(typeof eff)[number], number>();
  for (const e of [...eff].sort((a, b) => Number(a.chosen) - Number(b.chosen))) {
    const gk = lineKey(e.l.part, e.color);
    const have = e.colour === 'unknown' ? 0 : Math.min(left.get(gk) ?? 0, e.l.qty);
    left.set(gk, (left.get(gk) ?? 0) - have); share.set(e, have);
  }
  const rows = new Map<string, LineRow>();
  for (const e of eff) {
    const g = group.get(lineKey(e.l.part, e.color))!; const have = share.get(e)!;
    const missing = e.l.qty - have; const similar = Math.min(missing, g.similar);
    const status: Status = e.colour === 'unknown' ? 'check' : missing === 0 ? 'have' : similar > 0 || e.colour === 'nomatch' ? 'check' : 'missing';
    const k = lineKey(e.l.part, e.l.color);
    // 같은 키의 줄이 둘이면(같은 부품 · 같은 색이 BOM에 두 줄) 합친다
    const prev = rows.get(k);
    if (prev) { prev.need += e.l.qty; prev.have += have; prev.missing += missing; prev.similar = Math.min(prev.missing, prev.similar + similar); if (status !== 'have') prev.status = prev.status === 'check' || status === 'check' ? 'check' : 'missing'; continue; }
    rows.set(k, { part: e.l.part.toLowerCase(), color: e.color, need: e.l.qty, have, missing, similar, status, colour: e.colour, lineColor: e.l.color, chosen: e.chosen });
  }
  return { rows, summary: summarize([...rows.values()]) };
}
