// Build Ready 요약 (09-07): 프로젝트의 Parts 탭 맨 위 — 이 모델을 지금 만들 수 있나. 분모를 밝히고, 확인이 안 된 수량을 따로 세고,
// 살 수 있는지 · 값은 이미 캐시에 있는 시세만으로 (페이지를 여는 것이 BrickLink를 부르지 않는다). 값을 모르는 부품은 0이 아니라 "값을 모른다"
import { and, eq, isNotNull, sql } from 'drizzle-orm';
import { inventoryItems } from '@lefa/db';
import { db } from '../db';
import type { BuildThis } from '../queries/parts';
import { preferredCurrency, quickEstimate, type Estimate } from './estimate';

export type BuildReady = {
  have: number; need: number; pct: number; haveKinds: number; kinds: number;
  missing: number; missingKinds: number;
  /** 같은 계열의 비슷한 부품을 갖고 있어 확인이 필요한 줄 · 그 부품 수 (아직 "있다"로 세지 않았다) */
  checkKinds: number; checkPieces: number;
  /** My parts 중 번호 · 색이 확실하지 않아 계산에서 뺀 줄 */
  unconfirmedOwned: number;
  instructions: { pdf: boolean; steps: number };
  /** 모자란 부품을 사려면 (캐시된 시세만) */
  buy: Estimate | null;
};

export async function buildReady(userId: string, r: BuildThis, instructions: BuildReady['instructions']): Promise<BuildReady> {
  const s = r.summary; const rows = [...r.rows.values()];
  const missingRows = rows.filter((x) => x.missing > 0);
  const [currency, [un]] = await Promise.all([
    preferredCurrency(userId),
    db.select({ n: sql<number>`count(*)::int` }).from(inventoryItems).where(and(eq(inventoryItems.userId, userId), isNotNull(inventoryItems.needsCheck))),
  ]);
  const buy = missingRows.length ? await quickEstimate(missingRows.map((x) => ({ part: x.part, color: x.color, qty: x.missing })), currency) : null;
  return {
    have: s.havePieces, need: s.needPieces, pct: s.needPieces ? Math.round((s.havePieces / s.needPieces) * 100) : 0, haveKinds: s.haveKinds, kinds: s.kinds,
    missing: s.missingPieces, missingKinds: s.missingKinds + s.checkKinds,
    checkKinds: s.checkKinds, checkPieces: rows.filter((x) => x.status === 'check').reduce((n, x) => n + x.missing, 0), unconfirmedOwned: un?.n ?? 0,
    instructions, buy,
  };
}
