// 부품 견적의 배정 계산 (PRD P0 · R1 · R3, lefa_test DB): 캐시의 시세를 읽어 quickEstimateRows가 줄마다 같은 매물을 두 번 쓰지 않고, 재고 부족을 목록 유무보다 먼저 기록하고,
// 상세를 못 본 수량을 평균 · 최저 단가로 채우지 않는다. T02 · T03 · T07 · T08 · T12
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
type QuoteJson = { unit: number; min: number | null; qty: number; lots: number; ladder?: [number, number][] } | null;
describe.skipIf(!url)('estimate allocation', () => {
  let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let est: typeof import('../src/lib/parts/estimate');
  const line = (qty: number, item = 'T1', color = 5, cond?: 'new' | 'used') => ({ part: `ldraw-${item}-${qty}`, color: 4, qty, ...(cond ? { cond } : {}), bl: { itemId: item, color } });
  const put = (item: string, quote: QuoteJson, cond: 'N' | 'U' = 'N', color = 5) => db.insert(t.marketQuotes).values({ source: 'fake', itemId: item, color, condition: cond, currency: 'USD', quote }).onConflictDoNothing();

  beforeAll(async () => {
    const storage = mkdtempSync(join(tmpdir(), 'lefa-alloc-')); process.env.STORAGE_DIR = storage; process.env.MARKET_PROVIDER = 'fake';
    mkdirSync(join(storage, 'catalog'), { recursive: true });
    writeFileSync(join(storage, 'catalog/ldraw.json'), JSON.stringify({ builtAt: '', colors: { 4: ['Red', '#C91A09'] }, parts: {} }));
    t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); est = await import('../src/lib/parts/estimate');
  });
  beforeEach(async () => { await db.delete(t.marketQuotes).where((await import('drizzle-orm')).eq(t.marketQuotes.source, 'fake')); });
  afterAll(async () => { delete process.env.MARKET_PROVIDER; });

  it('T03: two lines that map to the same BrickLink item, colour and condition share the lots once — 10 + 145, not 10 + 10', async () => {
    await put('T1', { unit: 100, min: 10, qty: 3, lots: 2, ladder: [[1, 10], [2, 145]] });
    const { estimate: e, rows } = await est.quickEstimateRows([line(1), line(1)], 'USD', 'lowest');
    expect(e.total).toBe(155);
    expect(rows.reduce((s, r) => s + (r.subtotal ?? 0), 0)).toBeCloseTo(155, 6);
  });

  it('T02: 100 needed, 3 in the whole market, no lot list → shortage first, no 1,000 and no total', async () => {
    await put('T1', { unit: 10, min: 10, qty: 3, lots: 1, ladder: [] });
    const { estimate: e, rows } = await est.quickEstimateRows([line(100)], 'USD', 'lowest');
    expect(e.total).toBeNull(); expect(rows[0]!.subtotal).toBeNull();
    expect(rows[0]!.short).toEqual({ have: 3, need: 100 });
  });

  it('a listed lot with only the lowest price (no quantity list at all) is a reference, not a subtotal', async () => {
    await put('T1', { unit: 12, min: 10, qty: 500, lots: 40 }); // 옛 캐시: ladder 없음
    const { estimate: e } = await est.quickEstimateRows([line(100)], 'USD', 'lowest');
    expect(e.total).toBeNull();
  });

  it('T08: 25 listed lots cover 80 of 100 and the market has 200 → 80 priced, 20 unconfirmed detail, never filled by an average tail', async () => {
    const ladder: [number, number][] = Array.from({ length: 25 }, (_, i) => [i < 20 ? 3 : 4, 1 + i / 100]);
    await put('T1', { unit: 1.5, min: 1, qty: 200, lots: 80, ladder });
    const { estimate: e, rows } = await est.quickEstimateRows([line(100)], 'USD', 'lowest');
    expect(rows[0]!.short).toBeNull(); // 품절이 아니다
    const known = ladder.reduce((s, [n, u]) => s + n * u, 0);
    expect(e.total).toBeCloseTo(Math.round(known * 100) / 100, 2); // 확인한 80개만
  });

  it('T07: 1000 pieces at 0.0021 USD keep the unit and give 2.10', async () => {
    await put('T1', { unit: 0.0021, min: 0.0021, qty: 5000, lots: 1, ladder: [[5000, 0.0021]] });
    const { estimate: e, rows } = await est.quickEstimateRows([line(1000)], 'USD', 'lowest');
    expect(e.total).toBe(2.1); expect(rows[0]!.unit).toBe(0.0021); expect(rows[0]!.subtotal).toBe(2.1);
  });

  it('average basis with 3 in the whole market and 100 needed: 30 is only the confirmed part — the screens must not show it as a finished total', async () => {
    await put('T1', { unit: 10, min: 10, qty: 3, lots: 1, ladder: [] });
    const { estimate: e } = await est.quickEstimateRows([line(100)], 'USD', 'average');
    expect(e.total).toBe(30); expect(e.calc).toMatchObject({ pricedQty: 3, unpricedQty: 97, fullPartsTotal: null });
    expect(e.calc.missingByReason.out_of_stock).toBe(97);
    const { coverageOf } = await import('../../web/src/components/plan/coverage');
    expect(coverageOf(e)).toBe('partial');
    await put('T2', { unit: 10, min: 10, qty: 500, lots: 1, ladder: [] });
    expect(coverageOf((await est.quickEstimateRows([line(100, 'T2')], 'USD', 'average')).estimate)).toBe('full');
    expect(coverageOf((await est.quickEstimateRows([line(100, 'T9')], 'USD', 'average')).estimate)).toBe('none');
  });

  it('short is counted over the whole item, not per line: two lines of 100 with 100 in stock say have 100 / need 200, not “have 50” twice', async () => {
    await put('T3', { unit: 1, min: 1, qty: 100, lots: 1, ladder: [] });
    const { rows } = await est.quickEstimateRows([line(100, 'T3'), line(100, 'T3')], 'USD', 'average');
    expect(rows.map((r) => r.short)).toEqual([{ have: 100, need: 200 }, { have: 100, need: 200 }]);
    expect(rows.reduce((a, r) => a + r.pricedQty, 0)).toBe(100); // 같은 재고를 두 번 쓰지 않는다
  });

  it('T11: the input hash moves with the basis, the condition and the quotes, and a reply from an older selection is recognised as stale', async () => {
    const { isStaleReply } = await import('../../web/src/components/plan/coverage');
    await put('T1', { unit: 0.3, min: 0.1, qty: 500, lots: 2, ladder: [[10, 0.1], [20, 0.2]] }); await put('T1', { unit: 0.15, min: 0.05, qty: 50, lots: 1, ladder: [[50, 0.15]] }, 'U');
    const hash = async (basis: 'average' | 'lowest', cond?: 'used') => (await est.quickEstimateRows([line(5, 'T1', 5, cond)], 'USD', basis)).estimate.calc.inputHash;
    const base = await hash('lowest');
    expect(await hash('lowest')).toBe(base); // 같은 입력 · 같은 시세 · 같은 해시
    expect(await hash('average')).not.toBe(base); expect(await hash('lowest', 'used')).not.toBe(base);
    expect(isStaleReply(base, await hash('average'))).toBe(true); expect(isStaleReply(base, base)).toBe(false);
  });

  it('T11b: a quote refreshing while a calculation runs moves the input hash but not the selection hash — only the selection hash may decide a reply is stale', async () => {
    const { isStaleReply } = await import('../../web/src/components/plan/coverage');
    await put('T1', { unit: 0.3, min: 0.1, qty: 500, lots: 2, ladder: [[10, 0.1], [20, 0.2]] });
    const calc = async (basis: 'average' | 'lowest' = 'lowest', cond?: 'used') => (await est.quickEstimateRows([line(5, 'T1', 5, cond)], 'USD', basis)).estimate.calc;
    const before = await calc();
    await db.update(t.marketQuotes).set({ fetchedAt: new Date(Date.now() + 60_000) }).where((await import('drizzle-orm')).eq(t.marketQuotes.source, 'fake'));
    const after = await calc();
    expect(after.inputHash).not.toBe(before.inputHash); // 시세 시각이 입력 해시에 들어간다
    expect(after.selectionHash).toBe(before.selectionHash); // 고른 것(기준 · 상태 · 줄)은 그대로
    expect(isStaleReply(before.selectionHash, after.selectionHash)).toBe(false); // 폴링 중 시세가 채워져도 응답을 버리지 않는다
    expect((await calc('average')).selectionHash).not.toBe(before.selectionHash);
    expect((await calc('lowest', 'used')).selectionHash).not.toBe(before.selectionHash);
  });

  it('T12: everything owned is 0 and “nothing to buy”; nothing looked up is no total and unconfirmed — the two are never shown the same way', async () => {
    const owned = await est.quickEstimateRows([], 'USD', 'lowest', { ownedQty: 12 });
    expect(owned.estimate.calc).toMatchObject({ buyQty: 0, ownedQty: 12, requiredQty: 12, unpricedQty: 0, fullPartsTotal: 0, pricedSubtotal: 0 });
    expect(owned.estimate.total).toBe(0);
    const unknown = await est.quickEstimateRows([line(7)], 'USD', 'lowest', { ownedQty: 5 });
    expect(unknown.estimate.total).toBeNull(); expect(unknown.estimate.unknown).toBe(1);
    expect(unknown.estimate.calc).toMatchObject({ buyQty: 7, unpricedQty: 7, fullPartsTotal: null, pricedSubtotal: null });
    expect(unknown.estimate.calc.missingByReason.not_looked_up).toBe(7);
    const none = await est.quickEstimateRows([], 'USD', 'lowest'); // 줄도 보유도 없다 — 보유 완료가 아니다
    expect(none.estimate.total).toBeNull(); expect(none.estimate.calc.fullPartsTotal).toBeNull(); expect(none.estimate.pieces).toBe(0);
  });
});
