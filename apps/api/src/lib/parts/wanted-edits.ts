// Wanted List 화면(계획 전 편집 · 09-10)이 읽는 것: 줄마다 편집 · 계획에 들어가는 수량 · 내 부품이 덮는 수량, 지금의 입력 요약, 캐시 시세만의 어림값(09-11)
import type { WantedLineRow, WantedSummary } from '../queries/parts';
import { isCurrency, preferredCurrency, quickEstimate } from './estimate';
import { latestPlan } from './plan';
import { PRICE_BASIS } from './estimate-basis-config';
import { currentSnapshot, effectiveLine, lineEdits, planHashExtra, type LineEdit } from './snapshot';

export type LineState = {
  edit: LineEdit | null;
  /** 계획에 들어가는 수량 (편집 · 받은 수량 반영) */
  planQty: number; left: 'excluded' | 'received' | null;
  /** 내 부품(같은 색, 확인이 된 것)이 덮는 수량 — 계획이 이만큼은 사지 않는다. 목록이 이미 내 부품을 뺀 것이면 0 */
  covered: number;
};

export async function wantedPlanState(userId: string, l: WantedSummary & { lines: WantedLineRow[] }) {
  const [edits, snap, plan] = await Promise.all([lineEdits(l.id), currentSnapshot(l.id, userId), latestPlan(l.id)]);
  const subtracted = snap.ownedSubtracted;
  const lines: Record<string, LineState> = {}; const buy: { part: string; color: number; qty: number; cond: LineEdit['condition']; bl?: { itemId: string; color: number | null } }[] = [];
  const inherited = new Map(snap.lines.map((s) => [`${s.part}:${s.color}`, s])); // Studio에서 이어 받은 줄별 상태 · 확인한 번호 (계획과 같은 값으로 어림한다)
  for (const x of l.lines) {
    const k = `${x.part}:${x.color}`; const e = edits.get(k) ?? null;
    const eff = effectiveLine({ part: x.part, color: x.color, qty: x.qty, received: x.received }, e);
    const planQty = eff.left ? 0 : eff.qty;
    const covered = subtracted || eff.left ? 0 : Math.min(x.haveNow, planQty);
    lines[k] = { edit: e, planQty, left: eff.left, covered };
    if (!eff.left && planQty - covered > 0) { const h = inherited.get(k); buy.push({ part: x.part, color: x.color, qty: planQty - covered, cond: eff.cond ?? h?.cond ?? null, ...(h?.bl ? { bl: h.bl } : {}) }); }
  }
  const currency = isCurrency(plan?.currency) ? plan.currency : await preferredCurrency(userId);
  return {
    lines, edited: edits.size, ownedSubtracted: subtracted, currency,
    input: { lines: snap.lines.length, pieces: snap.lines.reduce((n, x) => n + x.qty, 0), left: snap.left.length, leftPieces: snap.left.reduce((n, x) => n + x.qty, 0) },
    // 계획은 이만큼 사려 한다 (내 부품이 덮는 것을 뺀 어림값 — 숨은 자리의 남는 부품은 계획이 더 줄인다)
    toBuy: { lines: buy.length, pieces: buy.reduce((n, x) => n + x.qty, 0) },
    estimate: await quickEstimate(buy, currency, snap.basis ?? PRICE_BASIS.default, { scope: 'plan', ownedQty: 0, hashExtra: planHashExtra(snap) }),
    latest: plan ? { status: plan.status, takenAt: plan.snapshot?.takenAt ?? plan.createdAt.toISOString(), stale: plan.snapshot ? plan.snapshot.hash !== snap.hash : null } : null,
  };
}
