// 구매 계획 비용 모델 (S2): 배송(추정표 · 판매자 견적) · 결제 수수료 · 최소 주문 채움 · KR/US 세금 · 소포 모델. 순수 함수, 네트워크 없음.
// 풀이기(seller-plans.ts)는 이 파일을 모른다 — CostModel 인터페이스로만 주입받는다. 숫자는 seller-plans-cost-config.ts (모두 TBD · 세금은 참고용 추정).
import type { CostModel, Micro, SellerCost, SellerOrder } from './seller-plans';
import { COST_CONFIG, TAX_DESTINATIONS, type CostConfig, type ParcelModel } from './seller-plans-cost-config';

/** 환율표: rates[통화] = 그 통화 1단위가 기준 통화로 얼마인가. 기준 통화(base)는 1. 네트워크를 쓰지 않는다 */
export type Fx = { base: string; rates: Readonly<Record<string, number>> };

const M = 1e6;

/** 일반 단위 금액(예: 12.5달러)을 기준 통화 마이크로로. 환율이 없으면 null */
export function toMicro(fx: Fx, amount: number, currency: string): Micro | null {
  const r = currency === fx.base ? 1 : fx.rates[currency];
  if (!Number.isFinite(amount) || r == null || !(r > 0)) return null;
  return Math.round(amount * r * M);
}

export type CostOptions = {
  /** 도착국 (ISO 2글자). null = 모름 → 세금 미포함 · 추정 배송은 기본 행 */
  dest: string | null;
  fx: Fx;
  config?: CostConfig;
  /** 설정의 parcelModel 대신 쓸 값 */
  parcelModel?: ParcelModel;
};

export type ShipRef = 'verified' | 'partial' | 'unverified' | 'fallback';

/** 판매자가 실제 견적(공식)을 줬고 계산할 수 있으면 실제, 아니면 추정표. 추정이면 route = 어느 경로표의 값인가(verified · partial · unverified, 표에 없으면 fallback) */
export function shipOf(order: SellerOrder, o: Required<Pick<CostOptions, 'fx'>> & { dest: string | null; config: CostConfig }): { amount: Micro; basis: 'actual' | 'estimated'; route?: ShipRef } {
  const q = order.terms?.quote;
  const sane = (v: number | undefined) => v === undefined || (Number.isFinite(v) && v >= 0); // 음수 배송비가 판매자를 유리하게 만들면 안 된다 — 비정상 견적은 추정으로
  if (q?.kind === 'formula' && sane(q.base) && sane(q.per100g) && sane(q.maxG) && (q.base != null || q.per100g != null) && order.weightG != null && order.weightG >= 0 && (q.maxG == null || order.weightG <= q.maxG)) {
    const amount = toMicro(o.fx, (q.base ?? 0) + ((q.per100g ?? 0) * order.weightG) / 100, q.currency);
    if (amount != null) return { amount, basis: 'actual' };
  }
  // flat / free_over / rfq / unknown, 무게를 모르거나 최대 무게를 넘을 때, 환율이 없을 때 → 추정
  return { ...estimateShipRoute(order.countryCode, o.dest, o.fx, o.config, estimateWeightG(order, o.config)), basis: 'estimated' };
}

/** 나라 코드 정규화: 대문자, 모사 서버의 UK는 ISO의 GB로 */
export const normCountry = (c: string): string => { const u = c.trim().toUpperCase(); return u === 'UK' ? 'GB' : u; };

/** 추정 소포 무게(g): 개수 정보가 있으면 (아는 부품 무게 + 모르는 부품 개수 × 개당 기본 무게) + 포장, 없으면(옛 입력) 아는 무게 또는 기본 소포 무게 */
export function estimateWeightG(o: Pick<SellerOrder, 'weightG' | 'knownG' | 'unknownPieces'>, config: CostConfig = COST_CONFIG): number {
  const e = config.shipEstimate;
  if (o.unknownPieces === undefined) return o.weightG ?? e.defaultWeightG;
  return (o.weightG ?? (o.knownG ?? 0) + o.unknownPieces * e.defaultPieceG) + e.packagingG;
}

/** 판매자 국가 > 도착국 경로표로 어림한 배송비 (소포 1개). 경로가 없으면 지역 대표 경로(regionRep, 'fallback'), 그것도 없거나 무게가 maxG를 넘으면 fallbackUsd */
export function estimateShipRoute(origin: string, dest: string | null, fx: Fx, config: CostConfig = COST_CONFIG, weightG: number | null = null): { amount: Micro; route: ShipRef } {
  const e = config.shipEstimate;
  const g = weightG ?? e.defaultWeightG;
  const o = normCountry(origin), d = dest ? normCountry(dest) : null;
  const direct = d ? e.routes[`${o}>${d}`] : undefined;
  if (direct && g <= direct.maxG) return { amount: toMicro(fx, direct.base + (direct.per100g * g) / 100, 'USD')!, route: direct.verified };
  const rep = d && !direct ? e.routes[`${e.regionRep[o] ?? ''}>${d}`] : undefined;
  if (rep && g <= rep.maxG) return { amount: toMicro(fx, rep.base + (rep.per100g * g) / 100, 'USD')!, route: 'fallback' };
  return { amount: toMicro(fx, e.fallbackUsd, 'USD')!, route: 'fallback' };
}
export const estimateShip = (origin: string, dest: string | null, fx: Fx, config: CostConfig = COST_CONFIG, weightG: number | null = null): Micro => estimateShipRoute(origin, dest, fx, config, weightG).amount;

/** 결제 수수료 = 비율 × (채운 부품 + 배송) + 고정액. sellerCountry를 주면 판매자 국가의 통용 통화가 결제(기준) 통화와 같을 때 0 (onlyWhenCurrencyDiffers) — 모르는 나라는 붙인다 */
export function paymentFee(chargedParts: Micro, ship: Micro, fx: Fx, config: CostConfig = COST_CONFIG, sellerCountry?: string): Micro {
  const f = config.paymentFee;
  if (f.onlyWhenCurrencyDiffers && sellerCountry && f.homeCurrency[normCountry(sellerCountry)] === fx.base) return 0;
  return Math.round(f.rate * (chargedParts + ship)) + toMicro(fx, f.fixedPerOrderUsd, 'USD')!;
}

type TaxIn = { countryCode: string; parts: Micro; ship: Micro };

/** 도착국 세금 (판매자별). null = 세금 미포함 (도착국 미지원 · 세율표 없음 · 환율 없음).
 *  KR: 판매자 국가가 KR이면 수입 아님(0). 아니면 물품가격이 문턱(USD, 소포별) 이하면 0, 넘으면 (물품 + 운임)에 관세 + 부가세.
 *  US: 소액 면세 중단 — originRate[판매자 국가]가 있을 때(US 0%는 국내라 0, 주 판매세는 계산하지 않는다) (물품 + 운임) × (원산지율 + 기본율) + 통관 수수료, 없으면 null */
export function taxOf(orders: readonly TaxIn[], dest: string | null, fx: Fx, config: CostConfig = COST_CONFIG, parcelModel: ParcelModel = config.parcelModel): (Micro | null)[] {
  const d = dest?.toUpperCase() ?? null;
  if (!d || !(TAX_DESTINATIONS as readonly string[]).includes(d)) return orders.map(() => null);
  if (d === 'KR') {
    const k = config.tax.KR;
    const thrUs = toMicro(fx, k.dutyFreeUsOriginUsd, 'USD'), thr = toMicro(fx, k.dutyFreeUsd, 'USD');
    if (thrUs == null || thr == null) return orders.map(() => null);
    const foreign = orders.filter((o) => normCountry(o.countryCode) !== 'KR');
    // 합배송이면 문턱을 모든 해외 판매자 부품 합에 한 번 (모두 미국발일 때만 미국발 문턱)
    const pooled = parcelModel === 'consolidated'
      ? foreign.reduce((n, o) => n + o.parts, 0) <= (foreign.length > 0 && foreign.every((o) => normCountry(o.countryCode) === 'US') ? thrUs : thr)
      : null;
    return orders.map((o) => {
      if (normCountry(o.countryCode) === 'KR') return 0;
      const exempt = pooled ?? o.parts <= (normCountry(o.countryCode) === 'US' ? thrUs : thr);
      if (exempt) return 0;
      const base = o.parts + o.ship;
      const duty = Math.round(base * k.dutyRate);
      return duty + Math.round((base + duty) * k.vatRate);
    });
  }
  const u = config.tax.US;
  const brokerage = toMicro(fx, u.brokerageFlatUsd, 'USD');
  return orders.map((o) => {
    const c = normCountry(o.countryCode);
    if (u.originRate[c] == null || brokerage == null) return null;
    if (c === 'US') return 0;
    return Math.round((o.parts + o.ship) * (u.originRate[c] + u.mfnRate)) + brokerage;
  });
}

/** 풀이기에 주입하는 비용 모델 */
export function makeCostModel(opts: CostOptions): CostModel {
  const config = opts.config ?? COST_CONFIG;
  const { fx } = opts;
  if (toMicro(fx, 1, 'USD') == null) throw new Error('fx needs a USD rate (config tables and thresholds are in USD)');
  const dest = opts.dest?.toUpperCase() ?? null;
  const parcelModel = opts.parcelModel ?? config.parcelModel;
  const ctx = { fx, dest, config };
  return {
    evaluate(orders) {
      const base = orders.map((o) => {
        const min = o.terms?.minBuy ? toMicro(fx, o.terms.minBuy.amount, o.terms.minBuy.currency) : null; // 환율을 모르면 제약 없음
        const fill = min != null && min > o.parts ? min - o.parts : 0;
        const s = shipOf(o, ctx);
        return { o, fill, ship: s.amount, basis: s.basis, fee: paymentFee(o.parts + fill, s.amount, fx, config, o.countryCode), route: s.route };
      });
      const tax = taxOf(base.map((b) => ({ countryCode: b.o.countryCode, parts: b.o.parts, ship: b.ship })), dest, fx, config, parcelModel);
      return base.map((b, i): SellerCost => ({
        seller: b.o.seller, countryCode: b.o.countryCode, parts: b.o.parts, fill: b.fill, ship: b.ship, shipBasis: b.basis, ...(b.route ? { shipRoute: b.route } : {}), fee: b.fee, tax: tax[i] ?? null,
        ...(dest === 'US' && tax[i] != null && normCountry(b.o.countryCode) !== 'US' ? { taxBasis: 'origin_guess' as const } : {}),
        total: b.o.parts + b.fill + b.ship + b.fee + (tax[i] ?? 0),
      }));
    },
    breakpoints(countryCode) {
      if (dest !== 'KR' || parcelModel !== 'perSeller') return [];
      const c = normCountry(countryCode);
      if (c === 'KR') return [];
      const t = toMicro(fx, c === 'US' ? config.tax.KR.dutyFreeUsOriginUsd : config.tax.KR.dutyFreeUsd, 'USD');
      return t == null ? [] : [t];
    },
  };
}
