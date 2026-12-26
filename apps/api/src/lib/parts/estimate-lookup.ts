// 작품 예상 비용의 시세 조회 (D32): 창작자가 "가격 계산하기"를 누르면 이 작품의 줄마다 BrickLink 시세를 물어 캐시에 넣는다.
// 새 조회기를 만들지 않는다 — 구매 계획과 같은 fetchMarket(캐시 · 하루 호출 한도 · 실패는 거두기)을 쓴다. 값은 quickEstimate가 캐시에서 읽는다
import { sharedState } from '../shared-state';
import { catalog } from './catalog';
import { ESTIMATE_LOOKUP } from './estimate-lookup-config';
import type { EstimateLine } from './estimate';
import { toBrickLink } from './lookup';
import { cachedMarket, fetchMarket, marketSource } from './market';
import { detailRetryable } from './quote-detail';

export type LookupNeed = { itemId: string; blColor: number; cond: 'N' | 'U' };

/**
 * 순수: 어느 줄의 시세를 물을지. 캐시에 없는 줄이 먼저, 그다음 refreshAfterMs보다 오래된 줄; 같은 품목 · 색은 한 번만.
 * BrickLink 색이 없는 줄은 물을 수 없다. 한 번에 max개까지(수량이 많은 줄부터) — 나머지는 left로 센다
 */
export function planLookups(
  lines: { itemId: string; blColor: number | null; qty: number; cond?: 'N' | 'U' }[],
  seenAt: (itemId: string, blColor: number, cond: 'N' | 'U') => string | undefined,
  now: number, o: { refreshAfterMs: number; max: number; /** 이 시세가 싼 lot 목록을 갖고 있나 — 없으면(옛 캐시) 새것이어도 다시 묻는다 (D37) */ laddered?: (itemId: string, blColor: number, cond: 'N' | 'U') => boolean; /** 이 칸은 retryAt까지 다시 묻지 않는다 (상세 조회가 실패해 전에 받은 목록을 지킨 칸 — 시세가 24시간보다 오래돼도 묻지 않는다) */ hold?: (itemId: string, blColor: number, cond: 'N' | 'U') => boolean } = { refreshAfterMs: ESTIMATE_LOOKUP.refreshAfterMs, max: ESTIMATE_LOOKUP.maxLinesPerLookup },
): { need: LookupNeed[]; left: number; fresh: number } {
  const byKey = new Map<string, { n: LookupNeed; qty: number; missing: boolean }>(); let fresh = 0;
  for (const l of lines) {
    if (l.blColor === null) continue;
    const cond = l.cond ?? 'N';
    const k = `${l.itemId}:${l.blColor}:${cond}`; const was = byKey.get(k);
    if (was) { was.qty += l.qty; continue; }
    const at = seenAt(l.itemId, l.blColor, cond);
    if (at && o.hold?.(l.itemId, l.blColor, cond)) { fresh++; continue; }
    if (at && now - Date.parse(at) < o.refreshAfterMs && (o.laddered?.(l.itemId, l.blColor, cond) ?? true)) { fresh++; continue; }
    byKey.set(k, { n: { itemId: l.itemId, blColor: l.blColor, cond }, qty: l.qty, missing: !at });
  }
  const all = [...byKey.values()].sort((a, b) => Number(b.missing) - Number(a.missing) || b.qty - a.qty);
  return { need: all.slice(0, o.max).map((x) => x.n), left: Math.max(0, all.length - o.max), fresh };
}

/** 같은 작품의 조회는 한 번에 하나 — 도중에 또 누르면 같은 조회를 기다린다 (이 프로세스 안. 여러 프로세스면 아래 속도 제한이 막는다) */
const inFlight = sharedState('estimate-lookup', () => new Map<string, Promise<LookupResult>>()); // Workers: 요청 안에서만 나눈다 (lib/shared-state)
export type LookupResult = {
  source: 'bricklink' | 'fake' | null; asked: number; skipped: number; failed: number; left: number; fresh: number; limited: boolean;
  /** 시세는 받았는데 싼 매물 목록을 못 받은 칸 수 (오류 · 하루 한도)와 다시 물을 수 있는 가장 이른 시각 (ISO). 그 전에는 같은 칸을 다시 묻지 않는다 */
  detailFailed: number; detailLimited: number; retryAt: string | null;
};

/**
 * lines: cond가 'any'("새것과 중고 포함") · 'used'인 줄은 중고 시세도 묻는다 (새것은 모든 줄 — 줄을 펼치면 새것 값과 중고 값이 나란히 나온다).
 * only: 'used'면 중고 시세만 (줄을 "새것과 중고 포함"으로 바꿨을 때 그 줄들만 — 새것과 중고를 미리 둘 다 받지 않는다, 호출 2배 방지)
 * force: 시세 새로고침 — 24시간 안에 받은 시세도 다시 묻는다 (싼 매물 목록을 못 받아 재시도를 기다리는 칸은 그 시각까지 그대로 둔다)
 */
export function lookupWorkPrices(projectId: string, lines: EstimateLine[], beforeAsk?: (n: number) => Promise<boolean>, only?: 'used', force = false): { joined: boolean; result: Promise<LookupResult> } {
  const key = `${projectId}:${only ?? 'all'}${force ? ':force' : ''}`;
  const flights = inFlight();
  const running = flights.get(key);
  if (running) return { joined: true, result: running };
  const p = run(lines, beforeAsk, only, force).finally(() => flights.delete(key));
  flights.set(key, p);
  return { joined: false, result: p };
}

const NOTHING = { asked: 0, skipped: 0, failed: 0, detailFailed: 0, detailLimited: 0, retryAt: null as string | null };

/** beforeAsk(물을 줄 수): false를 돌려주면 묻지 않는다 (속도 제한 — 실제로 물을 때만 센다) */
async function run(lines: EstimateLine[], beforeAsk?: (n: number) => Promise<boolean>, only?: 'used', force = false): Promise<LookupResult> {
  const source = marketSource();
  if (!source) return { source: null, ...NOTHING, left: 0, fresh: 0, limited: false };
  const cat = await catalog();
  const keyed = lines.map((l) => ({ ...l, bl: l.bl ? { ...l.bl, check: null as string | null } : toBrickLink(cat, l.part, l.color) }));
  const m = await cachedMarket(source, 'USD', keyed.map((x) => x.bl.itemId), true);
  // LDraw 라이브러리에 없는 부품(창작자가 아직 번호를 안 정한 줄)은 BrickLink에서 찾을 수 없으니 묻지 않는다 — 호출을 아낀다
  const askable = (x: (typeof keyed)[number]) => x.bl.color !== null && !x.bl.check?.includes('isn’t in the LDraw library');
  const asks = keyed.flatMap((x) => [...(only ? [] : ['N' as const]), ...(x.cond === 'used' || x.cond === 'any' ? ['U' as const] : [])].map((cond) => ({ itemId: x.bl.itemId, blColor: askable(x) ? x.bl.color : null, qty: x.qty, cond })));
  // 시세가 있어도 싼 lot 목록이 없는 옛 캐시는 다시 묻는다 (물어봤는데 파는 곳이 없는 칸 — null — 은 목록이 필요 없다).
  // 목록이 빈 배열이면 받은 것이 아니다: 실패 · 한도로 못 받았고 재시도 시각이 지났을 때만 다시 묻는다 (즉시 반복 호출 금지)
  const laddered = (i: string, c: number, cond: 'N' | 'U') => { const q = m.quote(i, c, cond); return q === null || (q !== undefined && !detailRetryable(q)); };
  const hold = (i: string, c: number, cond: 'N' | 'U') => { const at = m.quote(i, c, cond)?.detail?.retryAt; return !!at && Date.parse(at) > Date.now(); };
  const plan = planLookups(asks, (i, c, cond) => m.at?.(i, c, cond), Date.now(), { refreshAfterMs: force ? 0 : ESTIMATE_LOOKUP.refreshAfterMs, max: ESTIMATE_LOOKUP.maxLinesPerLookup, laddered, hold });
  if (!plan.need.length) return { source, ...NOTHING, left: plan.left, fresh: plan.fresh, limited: false };
  if (beforeAsk && !(await beforeAsk(plan.need.length))) return { source, ...NOTHING, skipped: plan.need.length, left: plan.left, fresh: plan.fresh, limited: true };
  const r = await fetchMarket(source, { colors: [], quotes: plan.need.map((n) => ({ itemId: n.itemId, blColor: n.blColor, cond: n.cond })), ladder: true });
  return { source, ...r, left: plan.left, fresh: plan.fresh, limited: false };
}
