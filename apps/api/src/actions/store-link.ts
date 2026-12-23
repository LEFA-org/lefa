// 구매 계획: 줄을 누르면 그 줄 단가 기준에서 가장 싼 판매자의 매장 (줄마다 미리 묻지 않는다 — 누르는 순간에만)
import { getViewer } from '@api/lib/auth';
import { rateLimited } from '@api/lib/limits';
import { isCurrency, preferredCurrency } from '@api/lib/parts/estimate';
import type { Plan } from '@api/lib/parts/optimize';
import { marketSource } from '@api/lib/parts/market';
import { latestPlan } from '@api/lib/parts/plan';
import { defaultShipTo } from '@api/lib/parts/ship-to';
import { lookupStore, storeLinkAvailable } from '@api/lib/parts/store-link';
import { STORE_LINK } from '@api/lib/parts/store-link-config';
import type { StoreLookup } from '@api/lib/parts/store-link.logic';
import { ownWanted } from '@api/lib/queries/parts';
import { notFound } from '@api/request';

const ITEM = /^[A-Za-z0-9._-]{1,32}$/;

/**
 * 이 목록의 계획에 있는 부품 · 색의 가장 싼 판매자 매장. 로그인한 주인만 (남의 목록 · 계획에 없는 줄은 404), 입력은 검증한다.
 * 못 찾으면 { store: null, why } — 화면이 그 부품 · 색 판매 목록(기존 링크)으로 간다
 */
export async function cheapestStore(listId: string, itemId: string, blColor: number, cond: string): Promise<StoreLookup> {
  const v = await getViewer(); if (!v) notFound();
  if (!(await ownWanted(v.id, listId))) notFound();
  if (typeof itemId !== 'string' || !ITEM.test(itemId) || !Number.isInteger(blColor) || blColor < 0 || blColor > 9999 || (cond !== 'N' && cond !== 'U' && cond !== 'X')) notFound();
  const p = await latestPlan(listId); const plan = (p?.status === 'ready' ? p.plan : null) as Plan | null;
  const inPlan = plan?.lines.some((l) => l.buys.some((b) => b.itemId.toLowerCase() === itemId.toLowerCase() && b.blColor === blColor));
  if (!inPlan) notFound(); // 계획에 없는 줄은 묻지 않는다 (하루 호출 한도를 아낀다)
  const source = marketSource();
  if (!storeLinkAvailable(source)) return { store: null, why: 'off' }; // 운영: 판매자 목록 경로가 없다 — 한도 · 예산을 쓰지 않고 바로 폴백
  if (await rateLimited(`store-link:${v.id}`, ...STORE_LINK.askLimit)) return { store: null, why: 'limit' };
  const cur = await preferredCurrency(v.id);
  return lookupStore(source, isCurrency(cur) ? cur : 'KRW', itemId, blColor, cond, await defaultShipTo(v.id));
}
