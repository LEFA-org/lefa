// 작품 예상 비용의 시세 조회 (D32): 창작자가 "가격 계산하기"를 누르면 이 작품의 줄마다 BrickLink 시세를 물어 캐시에 넣는다.
// 새 조회기를 만들지 않는다 — 구매 계획과 같은 fetchMarket(캐시 · 하루 호출 한도 · 실패는 거두기)을 쓴다. 값은 quickEstimate가 캐시에서 읽는다
import { catalog } from './catalog';
import { ESTIMATE_LOOKUP } from './estimate-lookup-config';
import type { EstimateLine } from './estimate';
import { toBrickLink } from './lookup';
import { cachedMarket, fetchMarket, marketSource } from './market';

export type LookupNeed = { itemId: string; blColor: number; cond: 'N' };

/**
 * 순수: 어느 줄의 시세를 물을지. 캐시에 없는 줄이 먼저, 그다음 refreshAfterMs보다 오래된 줄; 같은 품목 · 색은 한 번만.
 * BrickLink 색이 없는 줄은 물을 수 없다. 한 번에 max개까지(수량이 많은 줄부터) — 나머지는 left로 센다
 */
export function planLookups(
  lines: { itemId: string; blColor: number | null; qty: number }[],
  seenAt: (itemId: string, blColor: number) => string | undefined,
  now: number, o: { refreshAfterMs: number; max: number } = { refreshAfterMs: ESTIMATE_LOOKUP.refreshAfterMs, max: ESTIMATE_LOOKUP.maxLinesPerLookup },
): { need: LookupNeed[]; left: number; fresh: number } {
  const byKey = new Map<string, { n: LookupNeed; qty: number; missing: boolean }>(); let fresh = 0;
  for (const l of lines) {
    if (l.blColor === null) continue;
    const k = `${l.itemId}:${l.blColor}`; const was = byKey.get(k);
    if (was) { was.qty += l.qty; continue; }
    const at = seenAt(l.itemId, l.blColor);
    if (at && now - Date.parse(at) < o.refreshAfterMs) { fresh++; continue; }
    byKey.set(k, { n: { itemId: l.itemId, blColor: l.blColor, cond: 'N' }, qty: l.qty, missing: !at });
  }
  const all = [...byKey.values()].sort((a, b) => Number(b.missing) - Number(a.missing) || b.qty - a.qty);
  return { need: all.slice(0, o.max).map((x) => x.n), left: Math.max(0, all.length - o.max), fresh };
}

/** 같은 작품의 조회는 한 번에 하나 — 도중에 또 누르면 같은 조회를 기다린다 (이 프로세스 안. 여러 프로세스면 아래 속도 제한이 막는다) */
const inFlight = new Map<string, Promise<LookupResult>>();
export type LookupResult = { source: 'bricklink' | 'fake' | null; asked: number; skipped: number; failed: number; left: number; fresh: number; limited: boolean };

export function lookupWorkPrices(projectId: string, lines: EstimateLine[], beforeAsk?: (n: number) => Promise<boolean>): { joined: boolean; result: Promise<LookupResult> } {
  const running = inFlight.get(projectId);
  if (running) return { joined: true, result: running };
  const p = run(lines, beforeAsk).finally(() => inFlight.delete(projectId));
  inFlight.set(projectId, p);
  return { joined: false, result: p };
}

/** beforeAsk(물을 줄 수): false를 돌려주면 묻지 않는다 (속도 제한 — 실제로 물을 때만 센다) */
async function run(lines: EstimateLine[], beforeAsk?: (n: number) => Promise<boolean>): Promise<LookupResult> {
  const source = marketSource();
  if (!source) return { source: null, asked: 0, skipped: 0, failed: 0, left: 0, fresh: 0, limited: false };
  const cat = await catalog();
  const keyed = lines.map((l) => ({ ...l, bl: l.bl ? { ...l.bl, check: null as string | null } : toBrickLink(cat, l.part, l.color) }));
  const m = await cachedMarket(source, 'USD', keyed.map((x) => x.bl.itemId), true);
  // LDraw 라이브러리에 없는 부품(창작자가 아직 번호를 안 정한 줄)은 BrickLink에서 찾을 수 없으니 묻지 않는다 — 호출을 아낀다
  const askable = (x: (typeof keyed)[number]) => x.bl.color !== null && !x.bl.check?.includes('isn’t in the LDraw library');
  const plan = planLookups(keyed.map((x) => ({ itemId: x.bl.itemId, blColor: askable(x) ? x.bl.color : null, qty: x.qty })), (i, c) => m.at?.(i, c, 'N'), Date.now());
  if (!plan.need.length) return { source, asked: 0, skipped: 0, failed: 0, left: plan.left, fresh: plan.fresh, limited: false };
  if (beforeAsk && !(await beforeAsk(plan.need.length))) return { source, asked: 0, skipped: plan.need.length, failed: 0, left: plan.left, fresh: plan.fresh, limited: true };
  const r = await fetchMarket(source, { colors: [], quotes: plan.need.map((n) => ({ itemId: n.itemId, blColor: n.blColor, cond: n.cond })) });
  return { source, ...r, left: plan.left, fresh: plan.fresh, limited: false };
}
