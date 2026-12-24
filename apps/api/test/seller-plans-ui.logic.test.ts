// 구매 계획 3종 화면(S5)의 순수 규칙 (apps/web/src/components/parts/plan/sellers.logic.ts) + 번역 카탈로그 짝. 웹에는 테스트 러너가 없어서 여기서 읽는다
import { describe, expect, it } from 'vitest';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { wantedPlans } from '@lefa/db';
import { parseBrickLinkXml } from '../src/lib/parts/io';
import type { SellerPlanCard, SellerPlanLot, SellerPlanRow, SellerPlansView } from '../src/lib/parts/seller-plans-view.logic';
import { breakdownOf, cardsOf, compareOf, destParam, hasGap, hasResult, isBusy, itemsOf, kindsOf, partIndex, planXml, sellerXml, subtotalOf, uncoveredOf } from '../../web/src/components/parts/plan/sellers.logic';
import { planSellers as ko } from '../../web/src/i18n/ko/plan-sellers';
import { planSellers as ja } from '../../web/src/i18n/ja/plan-sellers';

const card = (id: SellerPlanCard['id'], o: Partial<SellerPlanCard> = {}): SellerPlanCard => ({ id, recommended: id === 'balanced', sellers: 3, parcels: 3, parts: 100, fill: 0, ship: 10, fee: 3, tax: 0, total: 113, shipEstimated: 0, taxNote: null, taxBasis: 'none', feeEstimated: false, short: { lines: 0, pieces: 0 }, ...o });
const lot = (o: Partial<SellerPlanLot> = {}): SellerPlanLot => ({ group: '3001:5:N', itemId: '3001', blColor: 5, cond: 'N', qty: 4, unit: 2, lot: 123, href: 'https://store.bricklink.com/s?itemID=123', ...o });
const row = (seller: string, lots: SellerPlanLot[], o: Partial<SellerPlanRow> = {}): SellerPlanRow => ({ seller, country: 'DE', parts: 10, fill: 0, ship: 5, shipBasis: 'actual', shipRoute: null, fee: 1, tax: 0, total: 16, lines: lots.length, pieces: 0, shipsKnown: true, href: `https://store.bricklink.com/${seller}`, lots, ...o });
const view = (o: Partial<SellerPlansView> = {}): SellerPlansView => ({
  state: 'ready', dest: 'KR', destDefault: 'KR', destinations: ['KR', 'US', 'other'], currency: 'KRW', checkedAt: null, progress: null,
  coverage: { groups: 2, of: 2, unreached: { groups: 0, parts: 0 }, shipsExcluded: { sellers: 0, lots: 0 }, shipsUnchecked: { sellers: 0 } }, balancedSameAsFewest: false, weights: null, recommended: 'balanced', taxThresholds: { KR: { usd: 150, usOriginUsd: 200 } },
  plans: [card('cheapest', { total: 130 }), card('fewest', { total: 150 }), card('balanced', { total: 113 })], rows: {}, ...o,
});
const plan = { lines: [
  { part: '3001', color: 4, name: 'Brick 2 x 4', colorName: 'Red', buys: [{ itemId: '3001', blColor: 5, condition: 'N', colorName: 'Red', qty: 10 }] },
  { part: '3023', color: 14, name: 'Plate 1 x 2', colorName: 'Yellow', buys: [{ itemId: '3023', blColor: 3, condition: 'N', colorName: 'Yellow', qty: 6 }, { itemId: '3023', blColor: 3, condition: 'U', colorName: 'Yellow', qty: 2 }] },
] } as never;

describe('3종 카드', () => {
  it('화면 순서는 부품값 최저 · 균형 · 판매자 최소 (계약 순서와 다르다)', () => {
    expect(cardsOf(view()).map((c) => c.id)).toEqual(['cheapest', 'balanced', 'fewest']);
  });
  it('비교 문구: 가장 싼 카드는 "가장 낮다", 나머지는 추천과의 차이', () => {
    const cards = cardsOf(view());
    expect(compareOf(cards[1]!, cards, 'balanced')).toEqual({ lowest: true, more: null });
    expect(compareOf(cards[0]!, cards, 'balanced')).toEqual({ lowest: false, more: 17 });
    expect(compareOf(cards[2]!, cards, 'balanced')).toEqual({ lowest: false, more: 37 });
  });
  it('최소 주문을 채운 금액은 부품 줄에 들어가고, 세금 null은 미포함 · 0은 표시 없음 · 양수는 추정', () => {
    expect(breakdownOf(card('balanced', { parts: 100, fill: 7 })).parts).toBe(107);
    expect(breakdownOf(card('balanced', { tax: null })).tax).toBeNull();
    // 세금이 0원이어도 근거가 추정이면 "추정" (면세 문턱 아래), 근거가 없으면(none) 추정 표시를 붙이지 않는다
    expect(breakdownOf(card('balanced', { tax: 0, taxBasis: 'estimated' })).taxEstimated).toBe(true);
    expect(breakdownOf(card('balanced', { tax: 0, taxBasis: 'estimated_origin' })).taxEstimated).toBe(true);
    expect(breakdownOf(card('balanced', { tax: 0, taxBasis: 'none' })).taxEstimated).toBe(false);
    expect(breakdownOf(card('balanced', { tax: null, taxBasis: 'not_included' })).taxEstimated).toBe(false);
    expect(breakdownOf(card('balanced', { feeEstimated: true })).feeEstimated).toBe(true);
    expect(breakdownOf(card('balanced', { sellers: 3, shipEstimated: 3 })).shipAll).toBe(true);
    expect(breakdownOf(card('balanced', { sellers: 3, shipEstimated: 1 })).shipAll).toBe(false);
  });
  it('상태: 진행 중 · 결과 있음 (카드와 표는 ready · partial만)', () => {
    expect(isBusy('queued') && isBusy('running') && !isBusy('ready')).toBe(true);
    expect(hasResult(view())).toBe(true);
    expect(hasResult(view({ state: 'partial' }))).toBe(true);
    for (const s of ['queued', 'running', 'off', 'failed', 'limit'] as const) expect(hasResult(view({ state: s, plans: [] }))).toBe(false);
  });
  it('배송지 쿼리 값: 그 밖의 나라는 other', () => { expect(destParam(null)).toBe('other'); expect(destParam('KR')).toBe('KR'); });
  it('못 산 줄이 있는가: 카드의 short 또는 판매자를 못 본 그룹', () => {
    const v = view();
    expect(hasGap(v, card('balanced'))).toBe(false);
    expect(hasGap(v, card('balanced', { short: { lines: 1, pieces: 3 } }))).toBe(true);
    expect(hasGap({ ...v, coverage: { ...v.coverage, unreached: { groups: 2, parts: 5 } } }, card('balanced'))).toBe(true);
  });
});

describe('못 산 줄', () => {
  it('필요한 수량에서 판매자 표에 배정된 수량을 뺀다 (일부만 채워도 남은 수량이 나온다)', () => {
    const idx = partIndex(plan);
    expect(idx.size).toBe(3);
    const rows = [row('a', [lot({ group: '3001:5:N', qty: 10 }), lot({ group: '3023:3:N', itemId: '3023', blColor: 3, qty: 4 })])];
    const gap = uncoveredOf(idx, rows);
    expect(gap.map((g) => [g.key, g.short, g.name])).toEqual([['3023:3:N', 2, 'Plate 1 x 2'], ['3023:3:U', 2, 'Plate 1 x 2']]);
    expect(uncoveredOf(idx, [])).toHaveLength(3);
  });
});

describe('목록 복사: 기존 BrickLink Wanted List 모양', () => {
  const lots = [lot({ qty: 4 }), lot({ qty: 6, lot: 9 }), lot({ group: '3023:3:U', itemId: '3023', blColor: 3, cond: 'U', qty: 2 })];
  it('같은 (품목 · 색 · 상태) lot은 한 줄로 합친다', () => {
    expect(itemsOf(lots)).toEqual([{ itemId: '3001', color: 5, qty: 10, condition: 'new' }, { itemId: '3023', color: 3, qty: 2, condition: 'used' }]);
  });
  it('파일은 기존 파서가 그대로 읽는다 (새 모양 없음)', () => {
    const r = row('a', lots);
    const back = parseBrickLinkXml(sellerXml(r));
    expect(back.skipped).toBe(0);
    expect(back.items.map((i) => `${i.itemId}:${i.color}:${i.condition}=${i.qty}`)).toEqual(['3001:5:new=10', '3023:3:used=2']);
    expect(kindsOf(r)).toBe(2);
  });
  it('전체 목록은 모든 판매자의 lot을 합친다', () => {
    const x = parseBrickLinkXml(planXml([row('a', [lot({ qty: 4 })]), row('b', [lot({ qty: 6 })])]));
    expect(x.items).toHaveLength(1); expect(x.items[0]!.qty).toBe(10);
  });
  it('소계는 부품 + 최소 주문을 채운 금액', () => { expect(subtotalOf(row('a', [], { parts: 10, fill: 2.5 }))).toBe(12.5); });
});

describe('번역 카탈로그 (ko · ja)', () => {
  const ph = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
  it('두 언어의 키가 같고, {변수}가 영어 키와 같다', () => {
    expect(Object.keys(ko).sort()).toEqual(Object.keys(ja).sort());
    for (const [k, v] of Object.entries(ko)) { const en = k.replace(/\|.*$/, ''); if (!k.startsWith('unit:')) expect(ph(v), `ko ${k}`).toBe(ph(en)); expect(ph(ja[k]!), `ja ${k}`).toBe(ph(v)); }
  });
  it('세금을 단정하지 않는다: 한국 면세 안내는 추정, 세금 값은 추정 · 미포함 말을 쓴다', () => {
    expect(ko['Korea: no duty when one parcel is {amount} or less, or {us} if it ships from the US (estimate)']).toContain('추정');
    expect(ko['No tax: under the duty-free threshold (estimate)']).toContain('추정');
    expect(ko['Tax estimated from each seller’s country']).toContain('추정');
    expect(ko['Tax is not included for this country.']).toContain('포함하지 않았어요');
    expect(ko['Not included|seller plan']).toBe('미포함');
  });
});

describe('계정 삭제 · 데이터 내려받기', () => {
  it('3가지 비교의 원자료와 결과는 wanted_plans 행 안의 jsonb(plan.variants · market.sellers)이고, 목록 · 계정을 지우면 행째 지워진다 — 새 테이블 없음', () => {
    const fks = getTableConfig(wantedPlans).foreignKeys.map((f) => f.onDelete);
    expect(fks).toHaveLength(2); expect(fks.every((d) => d === 'cascade')).toBe(true);
    const cols = getTableConfig(wantedPlans).columns.map((c) => c.name);
    expect(cols).toContain('plan'); expect(cols).toContain('market');
  });
});
