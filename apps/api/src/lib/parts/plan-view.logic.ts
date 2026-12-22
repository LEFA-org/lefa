// 구매 계획 화면 (D38 S2)의 순수 계산: 금액 내역 · 표 줄 · 내려받을 파일과의 대조. 파일 · 네트워크를 읽지 않고 타입만 가져온다 — 웹도 이 파일을 쓴다.
// 미리보기(화면)와 내보내기(XML)는 같은 plan을 읽는다: 표의 줄 키는 planItems가 같은 품목을 합치는 키와 같아서, 표의 종 수 = 파일의 품목 수다.
import type { Buy, Cond, Plan, PlanLine } from './optimize';
import { PLAN_VIEW } from './plan-view-config';

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * 금액이 달라진 이유. whole + own + changes + price = total 이 화면에 보이는 자릿수에서도 정확히 맞는다.
 * digits: 화면 금액의 소수 자릿수 (원 · 엔 0, 그 밖 2). 단계마다 이 자릿수로 먼저 맞춘 뒤 차를 구해서, 보이는 줄을 더하면 합계가 된다.
 * 단계 값은 같은 시세로 다시 계산한 것이라 서로 모순이 없어야 한다 (아래). 맞지 않으면 null — 분해가 안 되는 차액은 절약으로 세지 않는다.
 * price(시세 갱신)는 한 계획 안에서는 늘 0이다 (계획 사이의 시세 변화는 공통 상태 "시세 변경"의 몫) — 화면은 0인 단계 줄을 숨긴다.
 */
export type Breakdown = { whole: number; own: number; changes: number; price: number; total: number };
export function breakdownOf(plan: Plan, digits = 2): Breakdown | null {
  const s = plan.steps; const total = plan.totals.cost;
  if (!s || s.whole === null || s.afterOwn === null || total === null || !plan.totals.complete) return null;
  const f = 10 ** digits; const r = (n: number) => Math.round(n * f) / f; const tol = 1 / f;
  // 단계 값(whole · afterOwn)은 같은 시세로 다시 계산한 것이다. 서로 모순이면 보이지 않는다.
  // (작품 전체를 줄마다 새것 시세 하나로 곱한 값 totals.naive와는 견주지 않는다: 많이 사면 값이 올라가고 안 보이는 색은 더 싸서 어느 쪽으로도 어긋난다.)
  // 내 부품은 금액을 늘릴 수 없고, 가진 부품이 없으면 줄일 것도 없고, 전체 금액보다 더 줄일 수도 없다
  const owned = plan.totals.ownedPieces;
  if (s.afterOwn > s.whole + tol || s.afterOwn < -tol) return null;
  if (owned <= 0 && Math.abs(s.afterOwn - s.whole) >= tol) return null;
  const whole = r(s.whole); const afterOwn = r(s.afterOwn); const end = r(total);
  return { whole, own: r(afterOwn - whole), changes: r(end - afterOwn), price: 0, total: end };
}

/** 표의 한 줄 = BrickLink 한 품목(번호 · 색 · 상태). 보이는 자리와 안 보이는 자리의 같은 품목은 한 줄로 합친다 (파일과 같은 키) */
export type PlanRow = {
  key: string; lineIndex: number; buyIndexes: number[];
  part: string; color: number; itemId: string; name: string; colourName: string; blColor: number | null;
  qty: number; unit: number | null; subtotal: number | null; cond: Cond | 'X';
  /** 이 줄만 새것/중고를 직접 골랐다 (Studio · Wanted List) */
  ownChoice: boolean;
  /** 이 부품·색 한 줄(plan line)의 수량: 전체 · 보유 · 살 수량 */
  need: number; owned: number; buy: number;
  check: boolean; short: number; unconfirmed: number; noPrice: boolean; unavailable: boolean;
  /** 해결할 것이 있다 (표에서 먼저 보인다) */
  unresolved: boolean;
  /** BrickLink 번호와 색이 확정된 줄 — 줄을 눌러 BrickLink로 갈 수 있다. 번호가 LDraw 것이거나 확인이 필요한 줄은 아니다 */
  linkable: boolean;
};
const condName = (c: Cond | 'X') => (c === 'N' ? 'new' : c === 'U' ? 'used' : 'any');
export const rowKey = (b: Pick<Buy, 'itemId' | 'blColor' | 'condition'>) => `${b.itemId.toLowerCase()}:${b.blColor}:${condName(b.condition)}`;
const costOf = (b: Buy) => b.cost !== undefined ? b.cost : b.unit !== null ? b.unit * b.qty : null;

export function rowsOf(plan: Plan): PlanRow[] {
  const map = new Map<string, PlanRow>();
  plan.lines.forEach((l, li) => l.buys.forEach((b, bi) => {
    const k = rowKey(b); const had = map.get(k);
    const own = b.reasons.some((r) => r.kind === 'condition' && /^You chose (used|new) for this line/.test(r.text));
    const c = costOf(b);
    if (had) {
      had.qty += b.qty; had.buyIndexes.push(bi);
      if (c !== null) had.subtotal = (had.subtotal ?? 0) + c;
      had.short += b.short ?? 0; had.unconfirmed += b.unconfirmed ?? 0; had.ownChoice ||= own; had.unavailable ||= b.rarity === 'unavailable';
      if (b.unit === null) had.noPrice = true;
      return;
    }
    map.set(k, {
      key: k, lineIndex: li, buyIndexes: [bi], part: l.part, color: l.color, itemId: b.itemId, name: l.name, colourName: b.colorName, blColor: b.blColor, qty: b.qty, unit: null, subtotal: c, cond: b.condition, ownChoice: own,
      need: l.need, owned: l.ownSame + l.ownOther.reduce((n, x) => n + x.qty, 0), buy: l.buys.reduce((n, x) => n + x.qty, 0),
      check: l.confidence === 'check', short: b.short ?? 0, unconfirmed: b.unconfirmed ?? 0, noPrice: b.unit === null, unavailable: b.rarity === 'unavailable', unresolved: false, linkable: l.confidence !== 'check' && b.blColor !== null,
    });
  }));
  const rows = [...map.values()].map((x) => {
    const priced = x.qty - x.short - x.unconfirmed;
    // 단가 = 소계 ÷ 확인한 수량 (소계는 확인한 수량의 금액이다)
    const unit = x.subtotal !== null && priced > 0 ? x.subtotal / priced : null;
    return { ...x, unit, unresolved: x.check || x.short > 0 || x.unconfirmed > 0 || x.noPrice || x.unavailable };
  });
  // 해결할 줄이 먼저, 그다음 소계가 큰 순 (소계를 모르는 줄은 맨 끝)
  return rows.sort((a, b) => Number(b.unresolved) - Number(a.unresolved) || (b.subtotal ?? -1) - (a.subtotal ?? -1) || a.name.localeCompare(b.name));
}

/** 작품 전체(내 부품을 빼지 않은) 줄: 내 재고를 못 읽었을 때 · 내 부품 사용을 끈 계획 — 줄마다 필요 수량과 원래 번호 · 새것 시세 */
export function wholeRowsOf(plan: Plan): PlanRow[] {
  const rows = plan.lines.map((l, li): PlanRow => {
    const b = l.buys[0];
    return {
      key: `${l.part}:${l.color}`, lineIndex: li, buyIndexes: l.buys.map((_, i) => i), part: l.part, color: l.color, itemId: b?.itemId ?? l.part, name: l.name, colourName: l.colorName, blColor: b?.blColor ?? null,
      qty: l.need, unit: l.naive !== null && l.need > 0 ? l.naive / l.need : null, subtotal: l.naive, cond: 'N', ownChoice: false, need: l.need, owned: 0, buy: l.need,
      check: l.confidence === 'check', short: 0, unconfirmed: 0, noPrice: l.naive === null, unavailable: false, unresolved: l.confidence === 'check' || l.naive === null,
      linkable: !!b && l.confidence !== 'check' && b.blColor !== null,
    };
  });
  return rows.sort((a, b) => Number(b.unresolved) - Number(a.unresolved) || (b.subtotal ?? -1) - (a.subtotal ?? -1) || a.name.localeCompare(b.name));
}

/** 화면의 모양: own = 내 부품을 뺀 살 부품, whole = 작품 전체 (내 부품 끔 · 재고 확인 실패), none = 이미 전부 보유 */
export type PlanMode = 'own' | 'whole' | 'none';
export function modeOf(plan: Plan, o: { useMyParts: boolean; stockFailed: boolean }): PlanMode {
  if (o.stockFailed || !o.useMyParts) return 'whole';
  return plan.totals.buyPieces === 0 && plan.totals.pieces > 0 ? 'none' : 'own';
}

/** 요약의 금액: 이미 전부 보유 = 0원. 재고를 못 읽어 작품 전체로 보일 때 내 부품을 뺀 계획이면 줄마다 새것 시세의 전체값(하나라도 모르면 null). 아니면 계획의 합계 (일부만 확인했으면 확인한 만큼) */
export function amountOf(plan: Plan, mode: PlanMode, o: { useMyParts: boolean }): number | null {
  if (mode === 'none') return 0;
  if (mode === 'whole' && o.useMyParts && plan.totals.ownedPieces > 0) return plan.lines.length && plan.lines.every((l) => l.naive !== null) ? plan.totals.naive : null;
  return plan.totals.cost;
}

/** 내려받을 "내 구매 목록"이 화면의 값과 같은가: 품목 수(표의 종) · 총수량(살 부품 개수) */
export function reconcile(plan: Plan, file: { items: number; qty: number }): { kinds: number; pieces: number; matches: boolean } {
  const kinds = rowsOf(plan).length; const pieces = plan.totals.buyPieces;
  return { kinds, pieces, matches: file.items === kinds && file.qty === pieces };
}

/** "내 부품 N개를 사용해 …원 줄었어요" — 금액 내역이 맞을 때만 */
export function ownEffect(plan: Plan, b: Breakdown | null): { pieces: number; amount: number } | null {
  if (!b || b.own >= 0 || plan.totals.ownedPieces <= 0) return null;
  return { pieces: plan.totals.ownedPieces, amount: -b.own };
}

export type LineSummary = Pick<PlanLine, 'need' | 'part' | 'color'>;
