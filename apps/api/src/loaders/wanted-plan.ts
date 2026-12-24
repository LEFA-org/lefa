import { and, eq } from 'drizzle-orm';
import { revisions, wantedLists } from '@lefa/db';
import { requireViewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { catalog, colorInfo } from '@api/lib/parts/catalog';
import { CURRENCIES, marketSource } from '@api/lib/parts/market';
import { DEFAULT_PREFS, planFileSummary, planLeftOut, type PlanPrefs } from '@api/lib/parts/optimize';
import { breakdownOf } from '@api/lib/parts/plan-view.logic';
import { quickEstimate, preferredCurrency, isCurrency } from '@api/lib/parts/estimate';
import { modelUsage } from '@api/lib/parts/plan';
import { storeLinkAvailable } from '@api/lib/parts/store-link';
import { planView } from '@api/lib/parts/plan-view';
import { sellerPlansView } from '@api/lib/parts/seller-plans-view';
import { PRICE_BASIS } from '@api/lib/parts/estimate-basis-config';
import { currentSnapshot, planHashExtra } from '@api/lib/parts/snapshot';
import { wantedList } from '@api/lib/queries/parts';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

/** 판매자 인지 계획의 저장본(plan.variants · market.sellers)은 그대로 내보내지 않는다 — 화면용 계약(sellerPlans)만 나간다 */
const stripVariants = <T extends object>(plan: T): T => { const { variants: _v, ...rest } = plan as T & { variants?: unknown }; return rest as T; };

// Wanted List › Plan purchase: 최근 계획과 그 설정, 시세 출처, 이 목록이 3D 모델에 이어져 가시성을 쓸 수 있는지
export async function load({ params, sp }: LoadArgs) {
  const id = params.id!;
  const v = await requireViewer(`/library/wanted/${id}/plan`);
  const l = await wantedList(v.id, id); if (!l) notFound();
  const [row] = await db.select({ revisionId: wantedLists.revisionId }).from(wantedLists).where(eq(wantedLists.id, id));
  let model: { linked: boolean; visibility: boolean; hidden: number } = { linked: false, visibility: false, hidden: 0 };
  if (row?.revisionId) {
    const [rv] = await db.select({ key: revisions.packageKey }).from(revisions).where(and(eq(revisions.id, row.revisionId), eq(revisions.status, 'ready')));
    const u = rv?.key ? await modelUsage(rv.key).catch(() => null) : null;
    model = { linked: !!rv?.key, visibility: !!u?.usage, hidden: u?.usage ? [...u.usage.values()].reduce((s, x) => s + x.hidden, 0) : 0 };
  }
  const { row: p, plan, summary, current, savings } = await planView(id, v.id);
  const cat = await catalog();
  // 판매자 인지 계획 3종 (S4): 플래그가 꺼져 있으면 null이라 응답에 키 자체가 없다 (예전과 같다). 저장본(variants · market.sellers)은 여기서 계약으로 바뀐다
  const sellerPlans = await sellerPlansView(p, plan, sp.dest).catch((e) => { console.error('[plan] seller plans', (e as Error).message); return null; });
  // 색 견본: 계획에 나온 LDraw 색의 RGB (제안의 색도)
  const rgb: Record<number, string> = {};
  for (const ln of plan?.lines ?? []) { rgb[ln.color] = colorInfo(cat, ln.color).rgb; for (const b of ln.buys) { if (b.color !== null) rgb[b.color] = colorInfo(cat, b.color).rgb; for (const a of b.alts) if (a.color !== null) rgb[a.color] = colorInfo(cat, a.color).rgb; } }
  // 지금의 입력 (09-10): 편집을 반영한 줄. 계획이 이것과 다르면 오래된 계획이다. 계획 전에는 캐시된 시세만으로 어림값 (09-11)
  // 내 재고를 읽지 못하면 (D38 S2-A4) 화면은 작품 전체 부품가만 보인다. 계획 자체는 저장된 것이라 그대로 읽는다
  // 절약 제안 (D38 S3): 제안의 색도 색 견본에 넣는다
  for (const x of savings?.proposals ?? []) for (const c of [x.from.color, x.to.color]) if (c !== null && !rgb[c]) rgb[c] = colorInfo(cat, c).rgb;
  const snap = await currentSnapshot(id, v.id).catch((e) => { console.error('[plan] stock', (e as Error).message); return null; });
  const stock: 'ok' | 'failed' = snap ? 'ok' : 'failed';
  const cur = isCurrency(p?.currency) ? p.currency : await preferredCurrency(v.id);
  const estimate = p?.status === 'ready' || !snap ? null : await quickEstimate(snap.lines.map((x) => ({ part: x.part, color: x.color, qty: x.qty, cond: x.cond, ...(x.bl ? { bl: x.bl } : {}) })), cur, snap.basis ?? PRICE_BASIS.default, { scope: 'plan', ownedQty: 0, hashExtra: planHashExtra(snap) });
  const input = snap ? { lines: snap.lines.length, pieces: snap.lines.reduce((n, x) => n + x.qty, 0), left: snap.left.length, leftPieces: snap.left.reduce((n, x) => n + x.qty, 0) } : { lines: 0, pieces: 0, left: 0, leftPieces: 0 };
  // 서랍(BrickLink에서 구매 준비)이 처음 보이는 값: 구하기 어려운 줄 수 · 확인하지 않은 줄
  const prep = plan ? (() => { const f = planFileSummary(plan); const left = planLeftOut(plan); return { kinds: f.all.items, pieces: f.all.qty, rare: f.rare.items, unconfirmed: left.length, unconfirmedPieces: left.reduce((n, x) => n + x.qty, 0) }; })() : null;
  return {
    list: { id: l.id, name: l.name, revisionId: row?.revisionId ?? null, projectId: l.projectId, projectTitle: l.projectTitle, pieces: l.pieces - l.received, kinds: l.lines.filter((x) => x.qty > x.received).length },
    plan: p ? { id: p.id, status: p.status, prefs: p.prefs as PlanPrefs, currency: p.currency, progress: p.progress, plan: plan ? stripVariants(plan) : plan, market: p.market ? { ...p.market, snap: undefined, sellers: undefined } : p.market, error: p.error, createdAt: p.createdAt.toISOString(),
      snapshot: p.snapshot ? { takenAt: p.snapshot.takenAt, lines: p.snapshot.lines.length, pieces: p.snapshot.lines.reduce((n, x) => n + x.qty, 0), left: p.snapshot.left.length, leftPieces: p.snapshot.left.reduce((n, x) => n + x.qty, 0), conds: p.snapshot.lines.filter((x) => x.cond).length, basis: p.snapshot.basis ?? 'average' as const } : null } : null,
    stale: current === false, breakdown: plan ? breakdownOf(plan, cur === 'KRW' || cur === 'JPY' ? 0 : 2) : null, prep, stock, summary, input, estimate,
    // 절약 제안: 계획이 읽은 시세 그대로 다시 계산한 것. revisionId = 3D에서 보여 줄 버전 (계획을 만들 때의 버전)
    savings: savings ? { proposals: savings.proposals, combined: savings.combined, approved: savings.approved, revisionId: p?.snapshot?.revisionId ?? null } : null,
    ...(sellerPlans ? { sellerPlans } : {}),
    defaults: DEFAULT_PREFS, currencies: CURRENCIES, source: marketSource(), storeLink: storeLinkAvailable(marketSource()), model, rgb,
  };
}
