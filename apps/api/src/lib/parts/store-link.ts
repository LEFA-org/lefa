// 구매 계획의 줄을 누르는 순간: 그 줄의 부품 · 색 · 상태에서 가장 싼 판매자의 매장 이름을 얻는다.
// 새 외부 호출 경로는 없다 — 부품 자세히 보기와 같은 partSellers(15분 캐시 + 하루 호출 한도)를 쓴다.
// 실제 BrickLink API에는 판매자 목록 경로가 없다(모사 서버 :4150의 확장 /lots만). 그래서 운영(실제 BrickLink)에서는 판매자 조회가 던지고 → why 'off' → 화면이 항상 폴백(그 부품 · 색 판매 목록)으로 간다
import { BudgetUsedUp, partSellers } from './part-price';
import type { Currency, Source } from './market';
import { cheapestStore, condsToAsk, type RowCond, type StoreLookup } from './store-link.logic';

export async function lookupStore(source: Source | null, currency: Currency, itemId: string, blColor: number, cond: RowCond, shipTo: string | null): Promise<StoreLookup> {
  if (!source) return { store: null, why: 'off' };
  const got = await Promise.all(condsToAsk(cond).map((c) => partSellers(source, currency, itemId, blColor, c, shipTo).then((r) => ({ r }), (e: unknown) => ({ e }))));
  const lots = got.flatMap((g) => ('r' in g && g.r ? g.r.lots : []));
  const best = cheapestStore(lots);
  if (best) return { store: best.store }; // 한쪽이 실패해도 읽은 쪽으로 답한다
  if (got.some((g) => 'e' in g && g.e instanceof BudgetUsedUp)) return { store: null, why: 'limit' };
  if (got.some((g) => 'e' in g)) return { store: null, why: 'off' };
  return { store: null, why: 'none' };
}
