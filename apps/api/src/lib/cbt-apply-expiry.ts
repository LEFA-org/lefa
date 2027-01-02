// CBT 참여 신청의 보관 만료 (0081). 워커(sweep)도 가져가는 파일이라 request · auth에 기대지 않는다
import { and, eq, inArray, isNotNull, lte } from 'drizzle-orm';
import { cbtApplicationTokens, cbtApplications } from '@lefa/db';
import { db } from './db';

/** 보관 기한이 지난 신청의 메일 · 해시 · 메모와 상태 링크를 지운다 (남는 것은 유형 · 유입 · 날짜 · 결정). hash가 있으면 그 메일만 */
export async function expireApplications(hash?: string): Promise<void> {
  const rows = await db.update(cbtApplications).set({ email: null, emailHash: null, note: null, status: 'expired' })
    .where(and(isNotNull(cbtApplications.emailHash), lte(cbtApplications.expiresAt, new Date()), hash ? eq(cbtApplications.emailHash, hash) : undefined)).returning({ id: cbtApplications.id });
  if (rows.length) await db.delete(cbtApplicationTokens).where(inArray(cbtApplicationTokens.applicationId, rows.map((r) => r.id)));
  if (!hash) await db.delete(cbtApplicationTokens).where(lte(cbtApplicationTokens.expiresAt, new Date()));
}
