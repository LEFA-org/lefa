import { and, desc, eq } from 'drizzle-orm';
import { wantedLists } from '@lefa/db';
import { db } from '../db';
import { planView } from './plan-view';
import { sellerPlansEnabled } from './seller-plans-config';
import { sellerPlansSummary } from './seller-plans-view';
import type { SellerPlansSummary } from './seller-plans-view.logic';

/** 이 작품(이 버전)으로 만든 내 구매 목록의 가장 최근 계획이 낸 판매자 인지 계획 3종 요약 (작품 Parts 탭). 플래그 꺼짐 · 목록 · 계획 · 결과가 없거나 계산이 실패하면 null — 작품 화면은 절대 막지 않는다 */
export async function sellerPlansTeaser(viewerId: string, projectId: string, revisionId: string): Promise<SellerPlansSummary | null> {
  if (!sellerPlansEnabled()) return null;
  try {
    const [l] = await db.select({ id: wantedLists.id }).from(wantedLists)
      .where(and(eq(wantedLists.ownerId, viewerId), eq(wantedLists.projectId, projectId), eq(wantedLists.revisionId, revisionId))).orderBy(desc(wantedLists.updatedAt)).limit(1);
    if (!l) return null;
    const { row, plan } = await planView(l.id, viewerId);
    return await sellerPlansSummary(row, plan, l.id);
  } catch (e) { console.error('[seller-plans-teaser]', e instanceof Error ? e.message : String(e)); return null; }
}
