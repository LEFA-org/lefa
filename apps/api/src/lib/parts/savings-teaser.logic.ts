// 스튜디오 · 작품 Parts 탭의 "Ways to save" 요약: 구매 계획이 낸 제안 가운데 아직 적용하지 않은 것의 개수 · 합계 · 가장 큰 몇 개. 순수 함수 (계산은 계획 쪽에서 이미 끝났다)
import { SAVINGS } from './savings-config';
import { bestPerSlot, type Proposal } from './savings';

export type TeaserProposal = Omit<Proposal, 'instances'> & { instances: never[] };
export type SavingsTeaser = { listId: string; currency: string; count: number; saving: number | null; top: TeaserProposal[] };

/** 아직 적용하지 않은 제안이 없으면 null. saving: "모두 적용하면" 합계(겹침을 한 번만 센 값)가 있으면 그것, 하나뿐이면 그 제안의 절감액, 모르면 null */
export function teaserOf(listId: string, currency: string, proposals: readonly Proposal[], combined: { saving: number; count: number } | null): SavingsTeaser | null {
  // 같은 자리를 겹쳐 바꾸는 제안은 절감액이 큰 하나만 센다 — 구매 계획의 "모두 적용 {n}"과 같은 묶음 · 같은 숫자
  const offered = bestPerSlot(proposals.filter((p) => p.status === 'offered'));
  if (!offered.length) return null;
  const top = [...offered].sort((a, b) => (b.saving ?? -Infinity) - (a.saving ?? -Infinity) || a.id.localeCompare(b.id)).slice(0, SAVINGS.teaserTop).map((p) => ({ ...p, instances: [] as never[] }));
  const saving = combined ? combined.saving : offered.length === 1 && offered[0]!.saving !== null && offered[0]!.saving > 0 ? offered[0]!.saving : null;
  return { listId, currency, count: offered.length, saving, top };
}
