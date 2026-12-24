// 구매 계획 비용 모델(S2) 테스트: 세금 경계 · 도착국 · 소포 모델 · 배송 견적/추정 · 결제 수수료 · 최소 주문 채움 · 환율
import { describe, expect, it } from 'vitest';
import { landedOf, solve, type SellerOrder, type SellerTerms } from '../src/lib/parts/seller-plans';
import { COST_CONFIG, type CostConfig } from '../src/lib/parts/seller-plans-cost-config';
import { estimateShip, makeCostModel, paymentFee, shipOf, taxOf, toMicro } from '../src/lib/parts/seller-plans-cost';

const usd = { base: 'USD', rates: { USD: 1, EUR: 1.1 } };
const D = (x: number) => Math.round(x * 1e6); // 달러 → 마이크로
const order = (o: Partial<SellerOrder> & { parts: number }): SellerOrder => ({ seller: 'S', countryCode: 'JP', weightG: null, terms: null, ...o });
const KR = COST_CONFIG.tax.KR;
const krTax = (base: number, duty = KR.dutyRate, vat = KR.vatRate) => { const d = Math.round(base * duty); return d + Math.round((base + d) * vat); };

describe('KR tax — duty-free line is on the goods price (ship excluded), per parcel', () => {
  const tax = (country: string, parts: number, ship = D(12)) => taxOf([{ countryCode: country, parts, ship }], 'KR', usd)[0];
  it('149.99 / 150.00 USD are exempt, 150.01 is taxed on goods + shipping', () => {
    expect(tax('JP', D(149.99))).toBe(0);
    expect(tax('JP', D(150))).toBe(0);
    expect(tax('JP', D(150.01))).toBe(krTax(D(150.01) + D(12)));
    expect(tax('JP', D(150.01))).toBeGreaterThan(D(150.01) * 0.18); // 약 18.8%
  });
  it('the shipping cost never moves a parcel over the line', () => {
    expect(tax('JP', D(150), D(500))).toBe(0);
  });
  it('US-origin parcels use the 200 USD line', () => {
    expect(tax('US', D(199.99))).toBe(0);
    expect(tax('US', D(200))).toBe(0);
    expect(tax('US', D(200.01))).toBe(krTax(D(200.01) + D(12)));
    expect(tax('US', D(150.01))).toBe(0); // 비미국발이면 과세될 값
  });
  it('a Korean seller is not an import: always 0', () => {
    expect(tax('KR', D(100_000))).toBe(0);
  });
  it('lower-case country codes work', () => {
    expect(taxOf([{ countryCode: 'jp', parts: D(150.01), ship: 0 }], 'kr', usd)[0]).toBeGreaterThan(0);
  });
  it('thresholds and rates are config slots (a 100 USD line moves the boundary)', () => {
    const cfg: CostConfig = { ...COST_CONFIG, tax: { ...COST_CONFIG.tax, KR: { ...KR, dutyFreeUsd: 100 } } };
    expect(taxOf([{ countryCode: 'JP', parts: D(100), ship: 0 }], 'KR', usd, cfg)[0]).toBe(0);
    expect(taxOf([{ countryCode: 'JP', parts: D(100.01), ship: 0 }], 'KR', usd, cfg)[0]).toBeGreaterThan(0);
  });
  it('the line is converted from USD with the given rates (base currency 1400 per USD)', () => {
    const krw = { base: 'KRW', rates: { USD: 1400 } };
    const thr = 150 * 1400 * 1e6;
    expect(taxOf([{ countryCode: 'JP', parts: thr, ship: 0 }], 'KR', krw)[0]).toBe(0);
    expect(taxOf([{ countryCode: 'JP', parts: thr + 1400, ship: 0 }], 'KR', krw)[0]).toBeGreaterThan(0);
  });
  it('perSeller: two parcels of 100 USD are exempt; consolidated: one 200 USD parcel is taxed', () => {
    const orders = [{ countryCode: 'JP', parts: D(100), ship: D(12) }, { countryCode: 'DE', parts: D(100), ship: D(12) }];
    expect(taxOf(orders, 'KR', usd, COST_CONFIG, 'perSeller')).toEqual([0, 0]);
    expect(taxOf(orders, 'KR', usd, COST_CONFIG, 'consolidated')).toEqual([krTax(D(112)), krTax(D(112))]);
    // 합배송에서 모두 미국발이면 미국발 문턱(200)
    const us = [{ countryCode: 'US', parts: D(100), ship: 0 }, { countryCode: 'US', parts: D(100), ship: 0 }];
    expect(taxOf(us, 'KR', usd, COST_CONFIG, 'consolidated')).toEqual([0, 0]);
    expect(taxOf([...us, { countryCode: 'JP', parts: D(1), ship: 0 }], 'KR', usd, COST_CONFIG, 'consolidated')[0]).toBeGreaterThan(0);
  });
  it('the default parcel model is perSeller', () => expect(COST_CONFIG.parcelModel).toBe('perSeller'));
});

describe('tax — destinations without a table are "not included" (null)', () => {
  const o = [{ countryCode: 'JP', parts: D(500), ship: D(10) }];
  it.each(['JP', 'DE', 'GB', '', 'ZZ'])('dest %j → null', (d) => expect(taxOf(o, d, usd)).toEqual([null]));
  it('dest null → null', () => expect(taxOf(o, null, usd)).toEqual([null]));
  it('US: de minimis is suspended — no free line: even 1 USD is taxed; a country missing from the origin table is null (not 0)', () => {
    expect(taxOf([{ countryCode: 'DE', parts: D(1), ship: 0 }], 'US', usd)).toEqual([Math.round(D(1) * 0.1)]);
    expect(taxOf([{ countryCode: 'ZZ', parts: D(10), ship: 0 }], 'US', usd)).toEqual([null]);
  });
  it('US default origin table: EU / GB / CA / MX 10%, JP / KR / CN / HK / AU 12.5%, US 0%', () => {
    const one = (c: string) => taxOf([{ countryCode: c, parts: D(100), ship: 0 }], 'US', usd)[0];
    for (const c of ['DE', 'HU', 'CZ', 'DK', 'FI', 'GB', 'CA', 'MX']) expect(one(c)).toBe(D(10));
    for (const c of ['JP', 'KR', 'CN', 'HK', 'AU']) expect(one(c)).toBe(D(12.5));
    expect(one('US')).toBe(0);
  });
  it('US with a rate table: tax = (goods + ship) × (origin rate + mfn) + brokerage, at any value', () => {
    const cfg: CostConfig = { ...COST_CONFIG, tax: { ...COST_CONFIG.tax, US: { originRate: { JP: 0.1 }, mfnRate: 0.02, brokerageFlatUsd: 5 } } };
    expect(taxOf([{ countryCode: 'JP', parts: D(10), ship: D(10) }], 'US', usd, cfg)).toEqual([Math.round(D(20) * 0.12) + D(5)]);
    expect(taxOf([{ countryCode: 'JP', parts: D(1000), ship: D(10) }], 'US', usd, cfg)).toEqual([Math.round(D(1010) * 0.12) + D(5)]);
    expect(taxOf([{ countryCode: 'DE', parts: D(10), ship: 0 }], 'US', usd, cfg)).toEqual([null]); // 표에 없는 나라
    expect(taxOf([{ countryCode: 'US', parts: D(10), ship: 0 }], 'US', { base: 'USD', rates: {} }, { ...cfg, tax: { ...cfg.tax, US: { ...cfg.tax.US, originRate: { JP: 0.1 } } } })).toEqual([null]); // 표에 없다 (주 판매세는 계산하지 않는다)
  });
  it('the destination list in the config is KR and US only', async () => {
    const { TAX_DESTINATIONS } = await import('../src/lib/parts/seller-plans-cost-config');
    expect([...TAX_DESTINATIONS]).toEqual(['KR', 'US']);
  });
  it('hand-computed KR example: JP seller, 200 USD of parts, no quote → ship 8.81 + 0.406 x 10 = 12.87; duty 8% of 212.87 = 17.0296; VAT 10% of (212.87 + 17.0296) = 22.98996', () => {
    const [c] = makeCostModel({ dest: 'KR', fx: usd }).evaluate([order({ parts: D(200) })]);
    expect(c).toMatchObject({ ship: 12_870_000, shipBasis: 'estimated', shipRoute: 'partial', tax: 40_019_560 });
  });
  it('hand-computed KR example: US seller (200 USD line), 250 USD, 500 g, no quote → ship 26.28 + 2.317 x 5 = 37.865; duty 23.0292; VAT 31.08942', () => {
    const [c] = makeCostModel({ dest: 'KR', fx: usd }).evaluate([order({ countryCode: 'US', parts: D(250), weightG: 500 })]);
    expect(c).toMatchObject({ ship: 37_865_000, shipRoute: 'verified', tax: 54_118_620 });
  });
  it('hand-computed US example: DE seller 100 USD, ship DE>US flat 24.55 → 10% of 124.55 = 12.455 and the note says the origin is a guess; US seller → 0 and no note', () => {
    const m = makeCostModel({ dest: 'US', fx: usd });
    const [de] = m.evaluate([order({ countryCode: 'DE', parts: D(100) })]);
    expect(de).toMatchObject({ ship: 24_550_000, tax: 12_455_000, taxBasis: 'origin_guess' });
    expect(landedOf(m.evaluate([order({ countryCode: 'DE', parts: D(100) })])).taxNote).toBe('estimated_origin');
    const [jp] = m.evaluate([order({ countryCode: 'JP', parts: D(80) })]); // 28.25 + 2.49 x 10 = 53.15 → 12.5% of 133.15
    expect(jp).toMatchObject({ ship: 53_150_000, tax: 16_643_750 });
    const [us] = m.evaluate([order({ countryCode: 'US', parts: D(100) })]);
    expect(us!.tax).toBe(0); expect(us).not.toHaveProperty('taxBasis');
    expect(landedOf([us!]).taxNote).toBe('estimated');
    // 표에 없는 판매자가 하나라도 있으면 세금 미포함이 먼저
    expect(landedOf(m.evaluate([order({ countryCode: 'DE', parts: D(100) }), order({ seller: 'z', countryCode: 'ZZ', parts: D(10) })])).taxNote).toBe('not_included');
  });
  it('landedOf: tax null when no seller has a number, "not_included" when some are null, "estimated" when all have numbers', () => {
    const m = makeCostModel({ dest: 'JP', fx: usd });
    expect(landedOf(m.evaluate([order({ parts: D(10) })]))).toMatchObject({ tax: null, taxNote: 'not_included' });
    const kr = makeCostModel({ dest: 'KR', fx: usd });
    expect(landedOf(kr.evaluate([order({ parts: D(10) })]))).toMatchObject({ tax: 0, taxNote: 'estimated' });
    const cfg: CostConfig = { ...COST_CONFIG, tax: { ...COST_CONFIG.tax, US: { originRate: { JP: 0.1, US: 0 }, mfnRate: 0, brokerageFlatUsd: 0 } } };
    const us = makeCostModel({ dest: 'US', fx: usd, config: cfg });
    const l = landedOf(us.evaluate([order({ seller: 'a', parts: D(10) }), order({ seller: 'b', countryCode: 'US', parts: D(10) })]));
    expect(l.taxNote).toBe('estimated_origin'); // 둘 다 표에 있고 하나는 판매자 국가를 원산지로 어림
    expect(l.tax).toBeGreaterThan(0);
    expect(landedOf([])).toMatchObject({ tax: null, taxNote: null, total: 0 });
  });
});

describe('shipping — estimate table, seller formula quote, estimated flag', () => {
  const ctx = { fx: usd, dest: 'KR', config: COST_CONFIG };
  const formula = (extra: Partial<NonNullable<SellerTerms['quote']>> = {}): SellerTerms => ({ seller: 'S', country: 'JP', shipsTo: true, quote: { kind: 'formula', base: 5, per100g: 2, maxG: 1000, currency: 'USD', ...extra } });
  it('no quote → estimated, from the country-pair table', () => {
    // JP>KR (partial): 8.81 + 0.406 x (기본 1000 g / 100) = 12.87, US>KR (verified): 26.28 + 2.317 x 10 = 49.45
    expect(shipOf(order({ parts: D(10) }), ctx)).toEqual({ amount: D(12.87), basis: 'estimated', route: 'partial' });
    expect(shipOf(order({ parts: D(10), countryCode: 'US' }), ctx)).toEqual({ amount: D(49.45), basis: 'estimated', route: 'verified' });
    expect(shipOf(order({ parts: D(10), countryCode: 'DE', weightG: 300 }), ctx)).toEqual({ amount: D(21.35), basis: 'estimated', route: 'verified' }); // 정액
    expect(shipOf(order({ parts: D(10), countryCode: 'CN', weightG: 300 }), ctx)).toEqual({ amount: D(3.89 + 0.624 * 3), basis: 'estimated', route: 'unverified' }); // 빌린 값
  });
  it('the table has 27 routes: 5 verified · 2 partial · 20 unverified, each with a source line', () => {
    const rs = Object.values(COST_CONFIG.shipEstimate.routes);
    expect(rs).toHaveLength(27);
    expect(['verified', 'partial', 'unverified'].map((v) => rs.filter((r) => r.verified === v).length)).toEqual([5, 2, 20]);
    expect(rs.every((r) => r.basis.length > 0 && r.base > 0 && r.per100g >= 0 && r.maxG >= 1814)).toBe(true);
  });
  it('over a route\'s max weight the route value is not used: fallback', () => {
    expect(shipOf(order({ parts: D(10), countryCode: 'US', weightG: 1815 }), ctx)).toEqual({ amount: D(COST_CONFIG.shipEstimate.fallbackUsd), basis: 'estimated', route: 'fallback' });
    expect(shipOf(order({ parts: D(10), countryCode: 'US', weightG: 1814 }), ctx).route).toBe('verified');
  });
  it('unknown origin or destination falls back to the config fallback', () => {
    expect(estimateShip('ZZ', 'KR', usd)).toBe(D(COST_CONFIG.shipEstimate.fallbackUsd));
    expect(estimateShip('JP', 'AU', usd)).toBe(D(COST_CONFIG.shipEstimate.fallbackUsd));
    expect(estimateShip('JP', null, usd)).toBe(D(COST_CONFIG.shipEstimate.fallbackUsd));
  });
  it('formula quote: base + per100g × weight/100, actual', () => {
    expect(shipOf(order({ parts: D(10), weightG: 250, terms: formula() }), ctx)).toEqual({ amount: D(5 + 2 * 2.5), basis: 'actual' });
    expect(shipOf(order({ parts: D(10), weightG: 0, terms: formula() }), ctx)).toEqual({ amount: D(5), basis: 'actual' });
    expect(shipOf(order({ parts: D(10), weightG: 1000, terms: formula() }), ctx).basis).toBe('actual'); // maxG와 같으면 된다
  });
  it('a formula quote with a negative or broken number is never used: estimated, so a negative shipping cost cannot favour the seller', () => {
    for (const extra of [{ base: -50 }, { per100g: -5 }, { maxG: -1 }, { base: Infinity }, { per100g: NaN }]) {
      const r = shipOf(order({ parts: D(10), weightG: 100, terms: formula(extra) }), ctx);
      expect(r.basis, JSON.stringify(extra)).toBe('estimated'); expect(r.amount).toBeGreaterThan(0);
    }
    expect(shipOf(order({ parts: D(10), weightG: -5, terms: formula() }), ctx).basis).toBe('estimated'); // 음수 무게도
  });
  it('UK is GB: the mimic server\'s code is normalised everywhere the country matters (route table, tax, fee currency)', () => {
    expect(estimateShip('UK', 'US', usd, COST_CONFIG, 300)).toBe(estimateShip('GB', 'US', usd, COST_CONFIG, 300));
    expect(taxOf([{ countryCode: 'UK', parts: D(100), ship: 0 }], 'US', usd)[0]).toBe(D(10));
    expect(paymentFee(D(100), 0, { base: 'GBP', rates: { USD: 0.8 } }, COST_CONFIG, 'UK')).toBe(0);
  });
  it('a country without a route uses its region\'s representative route (FR → DE, TW → HK) and says fallback; unknown regions use the fixed fallback', () => {
    const fr = shipOf(order({ parts: D(10), countryCode: 'FR', weightG: 300 }), { ...ctx, dest: 'US' });
    expect(fr).toEqual({ amount: D(24.55), basis: 'estimated', route: 'fallback' }); // DE>US 정액
    const tw = shipOf(order({ parts: D(10), countryCode: 'TW', weightG: 300 }), ctx); // HK>KR
    expect(tw).toEqual({ amount: D(3.45 + 0.554 * 3), basis: 'estimated', route: 'fallback' });
    expect(shipOf(order({ parts: D(10), countryCode: 'ZZ', weightG: 300 }), ctx)).toEqual({ amount: D(COST_CONFIG.shipEstimate.fallbackUsd), basis: 'estimated', route: 'fallback' });
    expect(Object.values(COST_CONFIG.shipEstimate.regionRep).every((rep) => ['DE', 'DK', 'GB', 'CZ', 'HU', 'FI', 'HK', 'AU', 'MX'].includes(rep))).toBe(true);
  });
  it('unknown part weights: known weights + unknown pieces x default piece weight + packaging (not a flat 1 kg)', () => {
    const e = COST_CONFIG.shipEstimate;
    // JP>KR: 8.81 + 0.406 x g/100. 100 unknown pieces x 1.5 g + 50 g packaging = 200 g
    expect(shipOf(order({ parts: D(10), weightG: null, knownG: 0, unknownPieces: 100 }), ctx).amount).toBe(D(8.81 + 0.406 * ((100 * e.defaultPieceG + e.packagingG) / 100)));
    // 아는 무게 70 g + 모르는 20개 x 1.5 = 100 g + 포장 50 g
    expect(shipOf(order({ parts: D(10), weightG: null, knownG: 70, unknownPieces: 20 }), ctx).amount).toBe(D(8.81 + 0.406 * 1.5));
    // 모두 아는 부품: 실제 무게 + 포장
    expect(shipOf(order({ parts: D(10), weightG: 100, knownG: 100, unknownPieces: 0 }), ctx).amount).toBe(D(8.81 + 0.406 * 1.5));
    // 개수 정보가 없는 옛 입력은 기본 소포 무게
    expect(shipOf(order({ parts: D(10), weightG: null }), ctx).amount).toBe(D(8.81 + 0.406 * 10));
  });
  it('formula quote in another currency is converted', () => {
    expect(shipOf(order({ parts: D(10), weightG: 100, terms: formula({ currency: 'EUR' }) }), ctx).amount).toBe(D((5 + 2) * 1.1));
  });
  it('over maxG, weight unknown, or unknown currency → estimated', () => {
    expect(shipOf(order({ parts: D(10), weightG: 1001, terms: formula() }), ctx).basis).toBe('estimated');
    expect(shipOf(order({ parts: D(10), weightG: null, terms: formula() }), ctx).basis).toBe('estimated');
    expect(shipOf(order({ parts: D(10), weightG: 100, terms: formula({ currency: 'XYZ' }) }), ctx).basis).toBe('estimated');
  });
  it.each(['flat', 'free_over', 'rfq', 'unknown'] as const)('quote kind %s → estimated fallback', (kind) => {
    const terms: SellerTerms = { seller: 'S', country: 'JP', shipsTo: true, quote: { kind, base: 1, freeOver: 5, currency: 'USD' } };
    expect(shipOf(order({ parts: D(10), weightG: 100, terms }), ctx)).toEqual({ amount: D(8.81 + 0.406), basis: 'estimated', route: 'partial' }); // 무게를 알면 그 무게로
  });
  it('the estimated flag reaches the plan totals', () => {
    const m = makeCostModel({ dest: 'KR', fx: usd });
    const l = landedOf(m.evaluate([order({ seller: 'a', parts: D(10) }), order({ seller: 'b', parts: D(10), weightG: 100, terms: formula() })]));
    expect(l.shipEstimated).toBe(1);
  });
});

describe('payment fee, minimum purchase fill, fx', () => {
  it('fee = rate × (parts + ship) + fixed', () => {
    expect(paymentFee(D(100), D(20), usd)).toBe(Math.round(0.03 * D(120)));
    const cfg: CostConfig = { ...COST_CONFIG, paymentFee: { ...COST_CONFIG.paymentFee, rate: 0.05, fixedPerOrderUsd: 0.3 } };
    expect(paymentFee(D(100), D(20), usd, cfg)).toBe(Math.round(0.05 * D(120)) + D(0.3));
  });
  it('fee only when the seller currency differs from the payment currency (seller country → home currency); unknown country → charged', () => {
    expect(paymentFee(D(100), D(20), usd, COST_CONFIG, 'US')).toBe(0); // USD 판매자 · USD 결제
    expect(paymentFee(D(100), D(20), usd, COST_CONFIG, 'us')).toBe(0);
    expect(paymentFee(D(100), D(20), usd, COST_CONFIG, 'JP')).toBe(Math.round(0.03 * D(120)));
    expect(paymentFee(D(100), D(20), usd, COST_CONFIG, 'ZZ')).toBe(Math.round(0.03 * D(120)));
    const krw = { base: 'KRW', rates: { USD: 1300 } };
    expect(paymentFee(100_000, 0, krw, COST_CONFIG, 'KR')).toBe(0);
    expect(paymentFee(100_000, 0, krw, COST_CONFIG, 'US')).toBe(3000);
    expect(paymentFee(D(100), D(20), usd, { ...COST_CONFIG, paymentFee: { ...COST_CONFIG.paymentFee, onlyWhenCurrencyDiffers: false } }, 'US')).toBe(Math.round(0.03 * D(120)));
  });
  it('minBuy: a smaller order is filled up to the minimum, and the fee and total include the fill', () => {
    const m = makeCostModel({ dest: 'US', fx: usd });
    const terms: SellerTerms = { seller: 'S', country: 'JP', shipsTo: true, minBuy: { amount: 25, currency: 'USD' } };
    const [c] = m.evaluate([order({ parts: D(10), terms })]);
    expect(c).toMatchObject({ parts: D(10), fill: D(15) });
    expect(c!.fee).toBe(Math.round(0.03 * (D(25) + c!.ship)));
    expect(c!.total).toBe(D(25) + c!.ship + c!.fee + (c!.tax ?? 0));
    expect(m.evaluate([order({ parts: D(30), terms })])[0]!.fill).toBe(0); // 이미 넘음
    expect(m.evaluate([order({ parts: D(10), terms: { ...terms, minBuy: undefined } })])[0]!.fill).toBe(0); // 모르면 제약 없음
    expect(m.evaluate([order({ parts: D(10), terms: { ...terms, minBuy: { amount: 25, currency: 'XYZ' } } })])[0]!.fill).toBe(0);
  });
  it('totals are the sum of the defined parts: parts + fill + ship + fee + tax', () => {
    const m = makeCostModel({ dest: 'KR', fx: usd });
    const terms: SellerTerms = { seller: 'S', country: 'JP', shipsTo: true, minBuy: { amount: 300, currency: 'USD' } };
    const [c] = m.evaluate([order({ parts: D(160), terms })]);
    expect(c!.tax).toBe(krTax(D(160) + c!.ship)); // 채움(140)은 물품가격에 안 넣는다: 문턱 판단은 실제 부품 160
    expect(c!.total).toBe(c!.parts + c!.fill + c!.ship + c!.fee + c!.tax!);
  });
  it('toMicro: rates, base currency, bad input', () => {
    expect(toMicro(usd, 2, 'EUR')).toBe(D(2.2));
    expect(toMicro(usd, 2, 'USD')).toBe(D(2));
    expect(toMicro(usd, 2, 'XYZ')).toBeNull();
    expect(toMicro(usd, NaN, 'USD')).toBeNull();
  });
  it('makeCostModel needs a USD rate (tables and thresholds are in USD)', () => {
    expect(() => makeCostModel({ dest: 'KR', fx: { base: 'EUR', rates: {} } })).toThrow(/USD/);
    expect(() => makeCostModel({ dest: 'KR', fx: { base: 'EUR', rates: { USD: 0.9 } } })).not.toThrow();
  });
  it('is deterministic and does not touch its input', () => {
    const m = makeCostModel({ dest: 'KR', fx: usd });
    const orders = [order({ seller: 'a', parts: D(151) }), order({ seller: 'b', parts: D(20) })];
    const snap = JSON.stringify(orders);
    expect(JSON.stringify(m.evaluate(orders))).toBe(JSON.stringify(m.evaluate(orders)));
    expect(JSON.stringify(orders)).toBe(snap);
  });
});

describe('breakpoints', () => {
  it('KR perSeller exposes the duty-free line (200 for US origin); other cases none', () => {
    const m = makeCostModel({ dest: 'KR', fx: usd });
    expect(m.breakpoints!('JP')).toEqual([D(150)]);
    expect(m.breakpoints!('us')).toEqual([D(200)]);
    expect(m.breakpoints!('KR')).toEqual([]);
    expect(makeCostModel({ dest: 'US', fx: usd }).breakpoints!('JP')).toEqual([]);
    expect(makeCostModel({ dest: 'KR', fx: usd, parcelModel: 'consolidated' }).breakpoints!('JP')).toEqual([]);
  });
});

describe('composed with the solver', () => {
  it('a seller that ships nowhere near is chosen over a cheaper far one only when landed says so (estimated flag on totals)', () => {
    const lot = (seller: string, unit: number, country: string) => ({ key: `${seller}:1`, seller, lot: 1, cond: 'N' as const, unit, qty: 100, countryCode: country, feedback: null });
    const groups = [{ id: 'g1', itemId: '3001', blColor: 4, cond: 'N' as const, qty: 100, lineIds: ['l1'] }];
    const lots = new Map([['g1', { group: 'g1', lots: [lot('far', D(0.50), 'US'), lot('near', D(0.60), 'KR')], marketQty: null }]]);
    const sellers = new Map<string, SellerTerms>([['far', { seller: 'far', country: 'US', shipsTo: true }], ['near', { seller: 'near', country: 'KR', shipsTo: true }]]);
    const r = solve({ groups, lots, sellers, cost: makeCostModel({ dest: 'KR', fx: usd }) });
    expect(r.cheapest.assignment.takes.map((t) => t.seller)).toEqual(['far']); // 부품만 보면 싼 쪽
    expect(r.balanced.assignment.takes.map((t) => t.seller)).toEqual(['near']); // 국내 배송 · 무관세가 더 싸다
    expect(r.balanced.landed.total).toBeLessThan(r.cheapest.landed.total);
    expect(r.cheapest.landed.shipEstimated).toBe(1);
    expect(r.balanced.landed.taxNote).toBe('estimated');
  });
});
