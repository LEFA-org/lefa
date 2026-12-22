// 절약 제안 (D38 S3 · PRD R4): 승인하면 구매 목록이 얼마나 싸지는지를 "같은 시세로 계획을 다시 계산한 차이"로 말한다.
//  - 재료는 이미 있는 계산이다: 숨은 부품 색 변경(colour) · 번호만 옮겨 간 같은 부품(alias) · 보이는 자리를 중고로(condition). optimize가 승인한 변경(Change)을 받아 그 자리만 바꿔 채운다.
//  - 어느 것도 자동으로 적용하지 않는다. 승인한 것(approved)만 계획에 들어가고, 거두면 원래대로 돌아온다.
//  - 절감액 = (지금 계획의 금액) − (이 변경까지 반영한 계획의 금액). 두 계획은 같은 입력 · 같은 시세 · 같은 환율이다 (market-snap). 같은 부품의 절약은 한 번만 센다:
//    다른 제안을 승인한 뒤에는 그 상태를 기준으로 다시 계산하므로 독립 절감액을 더하지 않는다 (T14).
//  - 양쪽 전량의 단가를 확인한 때만 전체 절감액 · 비율을 말한다. 아니면 두 계획 모두 전량을 확인한 줄만 견주고 "비교 가능한 N종"이라고 쓴다. 금액이 늘면 절약이 아니다 (제안하지 않는다).
// 파일 · 네트워크를 읽지 않는 순수 함수 — 웹도 타입을 쓴다
import { changeKey, optimize, type Change, type Cond, type Market, type Plan, type PlanInput, type PlanLine } from './optimize';
import { SAVINGS } from './savings-config';

export type ProposalKind = 'colour' | 'condition' | 'alias';
export type ProposalSide = { itemId: string; color: number | null; colorName: string; condition: Cond | 'X' };
export type Proposal = {
  id: string; kind: ProposalKind; status: 'offered' | 'applied' | 'kept';
  /** 승인 기록에 남는 값: 대체 = 품목:색, 중고 = 'used' */
  target: string;
  /** 바뀌는 자리: 줄(부품 · 색) × 보이는 · 안 보이는 */
  part: string; color: number; hidden: boolean;
  /** 부품 이름 (카탈로그) · 바뀌는 개수 */
  name: string; qty: number;
  from: ProposalSide; to: ProposalSide;
  /** 절감액 (계획의 통화, 화면 자릿수로 맞춤). 비교할 수 없으면 null. scope full = 양쪽 전량 확인 · partial = 전량 확인한 줄만 견줬다 (kinds = 견준 종 수) */
  saving: number | null; scope: 'full' | 'partial' | null; kinds: number;
  /** 지금 금액 대비 비율 (full이고 금액이 0보다 클 때만) */
  ratio: number | null;
  /** 3D에서 바뀌는 부품 (모델에 이어진 목록일 때만 · 바뀌는 개수만큼) */
  instances: string[];
  /** 외관: hidden = 겉에서 안 보여요, same = 모양이 같아요 / 조립: none = 영향 없어요 (이 세 가지는 연결이 바뀌지 않는다) */
  look: 'hidden' | 'same'; build: 'none';
};
export type SavingsView = {
  /** 승인한 변경을 반영한 지금의 계획 (steps는 저장된 계획에서) */
  plan: Plan;
  proposals: Proposal[];
  /** 아직 적용하지 않은 제안을 모두 적용하면 더 줄어드는 금액 (같은 자리를 겹치는 제안은 절감액이 큰 하나만) — 두 자리 이상이고 양쪽 전량을 확인한 때만. count = 합산에 든 제안 수 */
  combined: { saving: number; count: number } | null;
  /** 지금 계획에 걸려 있는 승인의 수 (카드가 없어도 — 시세가 바뀌어 제안이 사라졌어도 — 되돌릴 수 있어야 한다) */
  approved: number;
};

type Cand = { id: string; kind: ProposalKind; part: string; color: number; hidden: boolean; change: Change; target: string; est: number };
/** 같은 자리(부품 · 색 · 보이는 여부)를 겹쳐 바꾸는 제안은 절감액이 큰 하나만 남긴다 (한꺼번에 적용해도 한 자리는 한 번만 바뀐다) */
export function bestPerSlot(list: readonly Proposal[]): Proposal[] {
  const bySlot = new Map<string, Proposal>();
  for (const p of list) { const k = changeKey(p); const had = bySlot.get(k); if (!had || (p.saving ?? -Infinity) > (had.saving ?? -Infinity)) bySlot.set(k, p); }
  return [...bySlot.values()];
}
export const proposalId = (kind: ProposalKind, part: string, color: number, hidden: boolean, target: string) => `${kind}:${changeKey({ part, color, hidden })}:${target}`;
const whole = (l: PlanLine) => l.cost !== null && !l.short && !l.unconfirmed;

/** 승인한 변경을 반영해 계획을 다시 계산한다. 승인한 자리는 원래 제안(alts)을 그대로 보여 준다 (거두면 같은 제안이 보이게) */
export function planWith(input: PlanInput, market: Market, base: Plan, changes: Change[], opts: { noUsed?: boolean } = {}): Plan {
  if (!changes.length) return base;
  const p = optimize({ ...input, changes }, market, opts);
  p.lines.forEach((l, i) => { const bl = base.lines[i]; if (!bl || bl.part !== l.part || bl.color !== l.color) return; for (const b of l.buys) if (b.sub || b.reasons.some((r) => r.kind === 'approved')) b.alts = bl.buys.find((x) => x.hidden === b.hidden && x.alts.length)?.alts ?? []; });
  return p;
}

/**
 * 두 계획(같은 입력 · 시세)의 차이. 보이는 자릿수(digits)로 먼저 맞춘 뒤 빼서, 단계마다의 절감액을 더하면 화면의 금액 차이와 정확히 같다.
 * 구매 수량이 달라졌으면 견줄 수 없다 (null). saving이 음수면 비용이 늘었다 (적용한 변경은 그대로 보이고 "추가 비용"이라 말한다)
 * kinds = 양쪽 전량을 확인해 견준 줄(종) 수 — "비교 가능한 N종"의 N. full이면 모든 줄이다
 */
export function compare(before: Plan, after: Plan, digits = 2): { scope: 'full' | 'partial'; saving: number; kinds: number; ratio: number | null } | null {
  const f = 10 ** digits; const r = (n: number) => Math.round(n * f) / f;
  if (before.totals.buyPieces !== after.totals.buyPieces || before.lines.length !== after.lines.length) return null;
  if (before.totals.complete && after.totals.complete && before.totals.cost !== null && after.totals.cost !== null) {
    const b = r(before.totals.cost); const saving = r(b - r(after.totals.cost));
    return { scope: 'full', saving, kinds: before.lines.length, ratio: b > 0 ? saving / b : null };
  }
  let saving = 0; let kinds = 0; let changed = 0;
  before.lines.forEach((l, i) => {
    const a = after.lines[i]!;
    if (!whole(l) || !whole(a)) return;
    const d = r(r(l.cost!) - r(a.cost!)); kinds++; if (d !== 0) changed++; saving = r(saving + d);
  });
  return changed ? { scope: 'partial', saving, kinds, ratio: null } : null;
}

/** 제안할 후보: 원래 계획의 대체 제안(번호 · 색)과 "보이는 자리를 중고로". 어림 절감액이 큰 것부터. 금형(mould)은 연결이 같은지 확인하지 못해서 넣지 않는다 */
function candidates(input: PlanInput, market: Market, base: Plan): Cand[] {
  const out: Cand[] = [];
  for (const l of base.lines) for (const b of l.buys) for (const a of b.alts) {
    if ((a.kind !== 'colour' && a.kind !== 'alias') || a.blColor === null || !a.saving || a.saving <= 0) continue;
    const target = a.id;
    out.push({ id: proposalId(a.kind, l.part, l.color, b.hidden, target), kind: a.kind, part: l.part, color: l.color, hidden: b.hidden, change: { kind: a.kind, part: l.part, color: l.color, hidden: b.hidden, itemId: a.itemId, blColor: a.blColor }, target, est: a.saving });
  }
  if (input.prefs.visible === 'new') {
    const alt = optimize({ ...input, changes: [], prefs: { ...input.prefs, visible: 'any' } }, market, { noUsed: true });
    base.lines.forEach((l, i) => {
      const u = alt.lines[i]; if (!u || u.part !== l.part || u.color !== l.color) return;
      if (input.lines.find((x) => x.part === l.part && x.color === l.color)?.cond) return; // 줄마다 직접 고른 조건이 먼저다
      const vis = l.buys.filter((b) => !b.hidden);
      if (!vis.length || vis.some((b) => b.condition !== 'N')) return;
      if (!u.buys.some((b) => !b.hidden && b.condition === 'U')) return;
      if (!whole(l) || !whole(u) || u.cost! >= l.cost!) return;
      out.push({ id: proposalId('condition', l.part, l.color, false, 'used'), kind: 'condition', part: l.part, color: l.color, hidden: false, change: { kind: 'condition', part: l.part, color: l.color, hidden: false }, target: 'used', est: l.cost! - u.cost! });
    });
  }
  return out.sort((x, y) => y.est - x.est || x.id.localeCompare(y.id));
}

const sideOf = (c: { itemId: string; color: number | null; colorName: string; condition: Cond | 'X' }): ProposalSide => ({ itemId: c.itemId, color: c.color, colorName: c.colorName, condition: c.condition });
const same = (a: Change, b: Change) => changeKey(a) === changeKey(b) && a.kind === b.kind && (a.kind === 'condition' || (b.kind !== 'condition' && a.itemId.toLowerCase() === b.itemId.toLowerCase() && a.blColor === b.blColor));

/**
 * 지금 승인한 변경(approved)을 반영한 계획과, 제안 목록.
 * kept: "원본 유지"로 내려 둔 제안의 id · ids: 3D에서 바뀌는 부품 (없으면 3D 없이 목록만)
 */
export function savingsOf(input: PlanInput, market: Market, approved: Change[], o: { kept?: string[]; ids?: (part: string, color: number, hidden: boolean, qty: number) => string[]; digits?: number } = {}): SavingsView {
  const digits = o.digits ?? 2; const kept = new Set(o.kept ?? []);
  const base = optimize({ ...input, changes: [] }, market);
  const cur = planWith(input, market, base, approved);
  const eval1 = (list: Change[]) => planWith(input, market, base, list, { noUsed: true });
  const props: Proposal[] = []; const changeById = new Map<string, Change>(); const matched = new Set<Change>();
  let evaluated = 0;
  for (const c of candidates(input, market, base)) {
    const mine = approved.find((x) => same(x, c.change));
    if (mine) matched.add(mine);
    const slotTaken = !mine && approved.some((x) => changeKey(x) === changeKey(c.change)); // 이 자리는 다른 변경을 승인했다 — 먼저 거둬야 다른 제안이 보인다
    if (slotTaken) continue;
    if (!mine && evaluated >= SAVINGS.maxEvaluated) continue;
    if (!mine) evaluated++;
    const d = mine ? compare(eval1(approved.filter((x) => x !== mine)), cur, digits) : compare(cur, eval1([...approved, c.change]), digits);
    const status: Proposal['status'] = mine ? 'applied' : kept.has(c.id) ? 'kept' : 'offered';
    if (!mine && (!d || d.saving <= SAVINGS.minSaving)) continue; // 줄어들지 않는 것은 제안하지 않는다 (추가 비용 · 수량 증가는 절약이 아니다)
    const line = base.lines.find((l) => l.part === c.part && l.color === c.color)!;
    const bs = line.buys.filter((b) => b.hidden === c.hidden); const b0 = bs[0]!;
    const alt = b0.alts.find((a) => a.id === c.target);
    const to: ProposalSide = c.kind === 'condition' ? { ...sideOf(b0), condition: 'U' } : sideOf(alt!);
    const qty = bs.reduce((n, b) => n + b.qty, 0);
    changeById.set(c.id, c.change);
    props.push({ id: c.id, kind: c.kind, status, target: c.target, part: c.part, color: c.color, hidden: c.hidden, name: line.name, qty, from: sideOf(b0), to,
      saving: d?.saving ?? null, scope: d?.scope ?? null, kinds: d?.kinds ?? 0, ratio: d?.scope === 'full' ? d.ratio : null,
      instances: o.ids?.(c.part, c.color, c.hidden, qty) ?? [], look: c.kind === 'colour' ? 'hidden' : 'same', build: 'none' });
  }
  // 승인했지만 제안 목록에는 이제 없는 변경 (시세가 바뀌어 더 싸지 않다 · 같은 자리에 다른 제안이 승인돼 있다): 카드로 계속 보여 줘서 되돌릴 수 있게 한다. 금액이 늘었으면 saving이 음수다 ("추가 비용")
  for (const ch of approved) {
    if (matched.has(ch) || ch.kind === 'mould') continue;
    const line = base.lines.find((l) => l.part.toLowerCase() === ch.part.toLowerCase() && l.color === ch.color); if (!line) continue;
    const bs = line.buys.filter((b) => b.hidden === ch.hidden); const b0 = bs[0]; if (!b0) continue;
    const now = cur.lines.find((l) => l.part === line.part && l.color === line.color)?.buys.find((b) => b.hidden === ch.hidden && (ch.kind === 'condition' ? b.reasons.some((r) => r.kind === 'approved') : !!b.sub));
    if (!now) continue; // 적용되지 못한 변경 (줄이 없어졌다 · 줄에 조건이 있다)은 계획에 영향이 없다
    const d = compare(eval1(approved.filter((x) => x !== ch)), cur, digits);
    const target = ch.kind === 'condition' ? 'used' : `${ch.itemId}:${ch.blColor}`.toLowerCase();
    const kind = ch.kind as ProposalKind; const id = proposalId(kind, line.part, line.color, ch.hidden, target); if (props.some((p) => p.id === id)) continue;
    const qty = bs.reduce((n, b) => n + b.qty, 0);
    changeById.set(id, ch);
    props.push({ id, kind, status: 'applied', target, part: line.part, color: line.color, hidden: ch.hidden, name: line.name, qty, from: sideOf(b0), to: ch.kind === 'condition' ? { ...sideOf(b0), condition: 'U' } : sideOf(now),
      saving: d?.saving ?? null, scope: d?.scope ?? null, kinds: d?.kinds ?? 0, ratio: d?.scope === 'full' ? d.ratio : null,
      instances: o.ids?.(line.part, line.color, ch.hidden, qty) ?? [], look: kind === 'colour' ? 'hidden' : 'same', build: 'none' });
  }
  const rank = (p: Proposal) => (p.status === 'applied' ? 0 : p.status === 'offered' ? 1 : 2);
  props.sort((x, y) => rank(x) - rank(y) || (y.saving ?? -Infinity) - (x.saving ?? -Infinity) || x.id.localeCompare(y.id));
  const offered = props.filter((p) => p.status === 'offered');
  // 아직 적용하지 않은 제안을 한꺼번에 승인하면: 같은 자리(부품 · 색 · 보이는 여부)를 겹쳐 바꾸는 제안은 절감액이 큰 하나만 센다.
  // 겹치는 절약은 한 번만 세려고 함께 적용한 계획을 다시 계산한다 (독립 절감액의 합이 아니다). count는 실제로 합산에 든 제안 수다.
  let combined: SavingsView['combined'] = null;
  const picked = bestPerSlot(offered);
  if (picked.length >= 2) {
    const all = compare(cur, eval1([...approved, ...picked.map((p) => changeById.get(p.id)!)]), digits);
    if (all && all.scope === 'full' && all.saving > 0) combined = { saving: all.saving, count: picked.length };
  }
  return { plan: cur, proposals: props, combined, approved: approved.length };
}
