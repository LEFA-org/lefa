// 대체 부품 승인 (09-09): 계획은 원래 번호 · 색으로 사는 것을 기본으로 하고, 더 싸거나 구하기 쉬운 대체를 줄마다 "제안(alts)"으로 낸다.
// 사용자가 줄마다 승인한 것만 계획에 적용하고(= BrickLink 내보내기에도 들어간다), 승인하지 않은 것은 쓰지 않는다. 원래 Wanted List 줄 · BOM은 그대로.
// 파일 · 네트워크를 읽지 않는 순수 함수
import type { AltKind } from './sub-diff';
import { reviewOf, type Alt, type Buy, type BuyCore, type Plan, type PlanLine } from './optimize';

export type Approval = { part: string; color: number; hidden: boolean; altId: string };
export const slotKey = (part: string, color: number, hidden: boolean) => `${part.toLowerCase()}:${color}:${hidden ? 'h' : 'v'}`;
const coreOf = (b: Buy | Alt): BuyCore => ({ itemId: b.itemId, ldraw: b.ldraw, blColor: b.blColor, color: b.color, colorName: b.colorName, condition: b.condition, unit: b.unit, maxPrice: b.maxPrice, supply: b.supply, lots: b.lots, rarity: b.rarity, checkedAt: b.checkedAt });

const round = (n: number) => Math.round(n * 100) / 100;

/** 승인한 대체를 계획에 적용한다 (새 계획을 돌려준다 — 저장된 계획은 그대로). 합계 · 절감 · 먼저 볼 줄도 다시 센다 */
export function applyApprovals(plan: Plan, approvals: Approval[]): Plan {
  if (!approvals.length) return plan;
  const ok = new Map(approvals.map((a) => [slotKey(a.part, a.color, a.hidden), a.altId]));
  const add = { mould: 0, hiddenColor: 0 }; let any = false;
  const lines: PlanLine[] = plan.lines.map((l) => {
    const buys = l.buys.map((b): Buy => {
      const alt = b.alts.find((x) => x.id === ok.get(slotKey(l.part, l.color, b.hidden)));
      if (!alt) return b;
      any = true;
      const naiveUnit = l.naive !== null && l.need > 0 ? l.naive / l.need : null; const prev = b.unit ?? naiveUnit;
      if (prev !== null && alt.unit !== null) add[alt.kind === 'colour' ? 'hiddenColor' : 'mould'] += (prev - alt.unit) * b.qty;
      return {
        ...coreOf(alt), qty: b.qty, hidden: b.hidden, alts: b.alts, sub: { altId: alt.id, kind: alt.kind, diff: alt.diff, from: coreOf(b) },
        reasons: [...b.reasons.filter((r) => r.kind === 'check'), { kind: 'substitute', text: describe(alt, b) }, ...alt.reasons],
      };
    });
    const cost = buys.every((b) => b.unit !== null) ? buys.reduce((s, b) => s + b.unit! * b.qty, 0) : null;
    return { ...l, buys, cost };
  });
  if (!any) return plan;
  const priced = lines.filter((l) => l.cost !== null);
  const cost = priced.length ? priced.reduce((s, l) => s + l.cost!, 0) : null;
  return {
    ...plan, lines, review: reviewOf(lines),
    totals: { ...plan.totals, cost: cost === null ? null : round(cost), priced: priced.length, unpriced: lines.length - priced.length },
    savings: { ...plan.savings, mould: round(plan.savings.mould + add.mould), hiddenColor: round(plan.savings.hiddenColor + add.hiddenColor) },
  };
}

/** BrickLink 줄의 REMARKS에도 남는 이유 */
function describe(alt: Alt, orig: Buy): string {
  const d = alt.diff; const parts: string[] = [];
  if (d.shape !== 'same') parts.push(`${d.shape === 'alias' ? 'renamed' : 'other mould'} ${alt.itemId} instead of ${orig.itemId}`);
  if (d.colourChanged) parts.push(`${alt.colorName} instead of ${orig.colorName}`);
  return `You approved a substitute: ${parts.join(', ')}`;
}

/** 이 종류의 제안을 한꺼번에 승인할 때: 제안이 있는 자리마다 그 종류 제안 하나 */
export function approvalsForKind(plan: Plan, kind: AltKind): Approval[] {
  return plan.lines.flatMap((l) => l.buys.flatMap((b) => { const a = b.alts.find((x) => x.kind === kind); return a ? [{ part: l.part, color: l.color, hidden: b.hidden, altId: a.id }] : []; }));
}

export type SubSummary = Record<AltKind, { offered: number; approved: number; saving: number }>;
/** 제안 요약: 종류마다 몇 자리에 제안이 있고 몇 개를 승인했는지 · 승인하면 얼마나 줄어드는지(시세를 아는 것만) */
export function substituteSummary(plan: Plan): SubSummary {
  const zero = () => ({ offered: 0, approved: 0, saving: 0 });
  const out: SubSummary = { mould: zero(), alias: zero(), colour: zero() };
  for (const l of plan.lines) for (const b of l.buys) for (const a of b.alts) {
    const o = out[a.kind]; o.offered++;
    if (b.sub?.altId === a.id) o.approved++; else if (a.saving && a.saving > 0 && !b.sub) o.saving += a.saving;
  }
  for (const k of Object.keys(out) as AltKind[]) out[k].saving = round(out[k].saving);
  return out;
}
