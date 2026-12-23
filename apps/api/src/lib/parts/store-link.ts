// 구매 계획의 줄을 누르는 순간: 그 줄의 부품 · 색 · 상태에서 가장 싼 판매자의 매장 이름을 얻는다.
// 새 외부 호출 경로는 없다 — 부품 자세히 보기와 같은 partSellers(15분 캐시 + 하루 호출 한도)를 쓴다.
// 실제 BrickLink API에는 판매자 목록 경로가 없다(모사 서버 :4150의 확장 /lots만). 그래서 운영(실제 BrickLink)에서는 판매자 조회가 던지고 → why 'off' → 화면이 항상 폴백(그 부품 · 색 판매 목록)으로 간다
import { sellerLookupAvailable } from '../bricklink';
import { BudgetUsedUp, partSellers } from './part-price';
import type { Currency, Source } from './market';
import { cheapestStore, condsToAsk, type RowCond, type StoreLookup } from './store-link.logic';

export async function lookupStore(source: Source | null, currency: Currency, itemId: string, blColor: number, cond: RowCond, shipTo: string | null): Promise<StoreLookup> {
  if (!source) return { store: null, why: 'off' };
  const got = await Promise.all(condsToAsk(cond).map((c) => partSellers(source, currency, itemId, blColor, c, shipTo).then((r) => ({ r }), (e: unknown) => ({ e }))));
  const lots = got.flatMap((g) => ('r' in g && g.r ? g.r.lots : []));
  const best = cheapestStore(lots);
  if (best) return { store: best.store, ...(best.lot ? { lot: best.lot } : {}) }; // 한쪽이 실패해도 읽은 쪽으로 답한다
  if (got.some((g) => 'e' in g && g.e instanceof BudgetUsedUp)) return { store: null, why: 'limit' };
  if (got.some((g) => 'e' in g)) return { store: null, why: 'off' };
  return { store: null, why: 'none' };
}

/** 줄을 눌렀을 때 매장 동작을 켤 수 있는가: 가짜 판매자(개발 · E2E)이거나 판매자 목록을 물을 수 있는 모사 서버일 때만. 운영(실제 BrickLink)에는 그 경로가 없어서 꺼 둔다 —
 * 켜 두면 클릭마다 빈 탭을 열고 서버 왕복을 기다리다 호출 예산 · 사용자 한도만 쓰게 된다. 꺼지면 화면은 순수 BrickLink 링크(그 부품 · 색 판매 목록)다 */
export const storeLinkAvailable = (source: Source | null): boolean => source === 'fake' || (source === 'bricklink' && sellerLookupAvailable());
