// 작품의 가격 기준 저장 (0069 · work_price_plans.basis): 창작자가 정한 기준을 작품에 저장한다. 기준을 바꿔도 이미 만든 개인 계획은 그대로 (계획은 만들 때 복사한 기준을 쓴다).
// 주인 확인은 부르는 쪽이 한다 (actions/part-checks). 저장하지 않은 작품은 PRICE_BASIS.default로 열린다
import { workPricePlans } from '@lefa/db';
import { db } from '../db';
import { isBasis, type PriceBasis } from './estimate-basis-config';

export async function setWorkBasis(projectId: string, basis: PriceBasis): Promise<void> {
  if (!isBasis(basis)) throw new Error('Unknown price basis.');
  await db.insert(workPricePlans).values({ projectId, basis }).onConflictDoUpdate({ target: workPricePlans.projectId, set: { basis, updatedAt: new Date() } });
}
