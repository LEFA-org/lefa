import { and, desc, eq } from 'drizzle-orm';
import { wantedLists } from '@lefa/db';
import { db } from '../db';
import { planView } from './plan-view';
import { teaserOf, type SavingsTeaser } from './savings-teaser.logic';

/** 이 작품(이 버전)으로 만든 내 구매 목록의 가장 최근 계획이 낸 절약 제안 요약. 목록 · 계획이 없거나 제안이 없거나 계산이 실패하면 null — 작품 화면은 절대 막지 않는다 */
export async function savingsTeaser(viewerId: string, projectId: string, revisionId: string): Promise<SavingsTeaser | null> {
  try {
    const [l] = await db.select({ id: wantedLists.id }).from(wantedLists)
      .where(and(eq(wantedLists.ownerId, viewerId), eq(wantedLists.projectId, projectId), eq(wantedLists.revisionId, revisionId))).orderBy(desc(wantedLists.updatedAt)).limit(1);
    if (!l) return null;
    const { row, savings } = await planView(l.id, viewerId);
    if (row?.status !== 'ready' || !savings) return null;
    return teaserOf(l.id, row.currency, savings.proposals, savings.combined);
  } catch (e) { console.error('[savings-teaser]', e instanceof Error ? e.message : String(e)); return null; }
}
