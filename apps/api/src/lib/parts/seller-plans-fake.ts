// 개발 · E2E용 가짜 판매자 (MARKET_PROVIDER=fake): 밖에 묻지 않고 같은 질문에는 늘 같은 대답을 한다.
// 판매자 11곳 — 국가 · 값 · 배송 견적 종류(formula/flat/free_over/rfq/unknown) · 최소 구매 · 배송 불가 · 조회 실패가 섞여 있어, 3종 계획이 서로 다르게 나온다.
// 기존 가짜 판매자 5곳(part-price의 FAKE_SELLERS, 부품 자세히 보기 · 매장 링크)은 그대로 두고, 판매자 인지 계획이 lot을 K개 묻는 경로에서만 이것을 쓴다
import { createHash } from 'node:crypto';
import type { SellerLot, SellerShipInfo } from '../bricklink';
import { fakeMarket, type Currency } from './market';
import type { Cond } from './optimize';

const seeded = (s: string) => createHash('sha256').update(s).digest().readUInt32BE(0) / 0xffffffff;

type FakeSeller = {
  id: string; country: string; countryName: string; feedback: number;
  /** 가장 싼 값에 곱하는 배율 */
  price: number;
  /** 그 부품을 갖고 있을 확률 */
  stock: number;
  /** 배송 불가 도착국 (shipsTo false). 목록(lot)은 도착국을 거르지 않는다 — 판매자 조회가 가린다 */
  noShip?: string[];
  /** 배송 조건 조회가 실패하는 판매자 (→ 추정으로) */
  lookupFails?: boolean;
  ship: Pick<SellerShipInfo, 'quote' | 'minBuy'>;
};
const q = (kind: NonNullable<SellerShipInfo['quote']>['kind'], o: Partial<NonNullable<SellerShipInfo['quote']>> = {}): SellerShipInfo['quote'] => ({ kind, base: null, per100g: null, maxG: null, freeOver: null, currency: null, confidence: kind === 'unknown' ? 0 : 1, ...o });

/** 값의 단위는 계획의 통화가 아니라 USD · KRW 같은 판매자 통화다 (환율은 비용 모델이 바꾼다) */
export const FAKE_SELLERS: readonly FakeSeller[] = [
  { id: 'kr_brickhub', country: 'KR', countryName: 'South Korea', feedback: 1800, price: 1.05, stock: 0.8, ship: { quote: q('formula', { base: 2.5, per100g: 0.4, maxG: 5000, currency: 'USD' }), minBuy: null } },
  { id: 'kr_blockmart', country: 'KR', countryName: 'South Korea', feedback: 640, price: 0.98, stock: 0.6, ship: { quote: q('formula', { base: 3000, per100g: 500, maxG: 3000, currency: 'KRW' }), minBuy: { amount: 8000, currency: 'KRW' } } },
  { id: 'jp_tokyo_bricks', country: 'JP', countryName: 'Japan', feedback: 2400, price: 0.95, stock: 0.85, ship: { quote: q('formula', { base: 6, per100g: 0.8, maxG: 2000, currency: 'USD' }), minBuy: null } },
  { id: 'jp_osaka_parts', country: 'JP', countryName: 'Japan', feedback: 310, price: 0.9, stock: 0.5, ship: { quote: q('flat', { base: 8, currency: 'USD' }), minBuy: { amount: 15, currency: 'USD' } } },
  { id: 'us_brick_depot', country: 'US', countryName: 'USA', feedback: 5200, price: 0.88, stock: 0.9, ship: { quote: q('free_over', { base: 14, freeOver: 100, currency: 'USD' }), minBuy: { amount: 5, currency: 'USD' } } },
  { id: 'de_steinshop', country: 'DE', countryName: 'Germany', feedback: 900, price: 1.0, stock: 0.75, ship: { quote: q('unknown'), minBuy: null } },
  { id: 'cn_shenzhen_bricks', country: 'CN', countryName: 'China', feedback: 450, price: 0.78, stock: 0.7, ship: { quote: q('rfq'), minBuy: { amount: 12, currency: 'USD' } } },
  { id: 'pl_klocki_pl', country: 'PL', countryName: 'Poland', feedback: 1200, price: 0.92, stock: 0.65, ship: { quote: q('formula', { base: 7, per100g: 1.2, maxG: 1500, currency: 'EUR' }), minBuy: null } },
  { id: 'au_outback_bricks', country: 'AU', countryName: 'Australia', feedback: 700, price: 0.85, stock: 0.6, noShip: ['KR'], ship: { quote: q('formula', { base: 9, per100g: 1, maxG: 2000, currency: 'USD' }), minBuy: null } },
  { id: 'gb_london_bricks', country: 'GB', countryName: 'United Kingdom', feedback: 1500, price: 1.1, stock: 0.7, ship: { quote: q('unknown'), minBuy: null } },
  { id: 'hk_harbor_bricks', country: 'HK', countryName: 'Hong Kong', feedback: 260, price: 0.86, stock: 0.55, lookupFails: true, ship: { quote: q('formula', { base: 4, per100g: 0.5, maxG: 2000, currency: 'USD' }), minBuy: null } },
];

/** lot 목록: 판매자마다 그 부품을 가졌는지(확률)와 값 · 수량이 정해져 있다. 시세가 없는 부품이면 null */
export function fakeSellerLots(itemId: string, blColor: number, cond: Cond, currency: Currency, limit: number): { total: number; lots: SellerLot[] } | null {
  const base = fakeMarket.quote(itemId, blColor, cond, currency);
  if (!base || base.min === null) return null;
  const lots = FAKE_SELLERS.filter((s) => seeded(`has:${s.id}:${itemId}:${blColor}:${cond}`) < s.stock).map((s) => {
    const r = seeded(`lot:${s.id}:${itemId}:${blColor}:${cond}`);
    const unit = base.min! * s.price * (1 + r * 0.25);
    return {
      qty: Math.max(1, Math.round(10 + r * 590)), unit: Math.round(unit * 1e4) / 1e4, store: s.id, seller: s.id,
      lot: 800_000_000 + Math.floor(seeded(`id:${s.id}:${itemId}:${blColor}:${cond}`) * 1e6), countryCode: s.country, country: s.countryName, feedback: s.feedback,
    };
  }).sort((a, b) => a.unit - b.unit);
  return lots.length ? { total: lots.length, lots: lots.slice(0, limit) } : null;
}

/** 배송 조건: 같은 판매자 · 도착국이면 같은 대답. lookupFails 판매자는 던진다 */
export function fakeShipInfo(seller: string, shipTo: string): SellerShipInfo {
  const s = FAKE_SELLERS.find((x) => x.id === seller);
  if (!s || s.lookupFails) throw new Error('BrickLink 500: shipping lookup failed');
  return { seller, shipsTo: s.noShip?.includes(shipTo) ? false : true, closed: false, minBuy: s.ship.minBuy, quote: s.ship.quote, fetchedAt: '2026-01-01T00:00:00.000Z' };
}

/** 부품 무게(g): 같은 품목이면 늘 같은 값. 일부(약 10%)는 무게를 모른다 (null) */
export function fakeWeightG(itemId: string): number | null {
  if (seeded(`w?:${itemId}`) < 0.1) return null;
  return Math.round((0.3 + seeded(`w:${itemId}`) * 11) * 100) / 100;
}
