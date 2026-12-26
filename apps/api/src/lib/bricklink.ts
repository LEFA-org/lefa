// BrickLink API (OAuth 1.0a). 키: BRICKLINK_CONSUMER_KEY · BRICKLINK_CONSUMER_SECRET · BRICKLINK_TOKEN · BRICKLINK_TOKEN_SECRET (토큰은 등록한 고정 IP에서만 통한다)
// 쓰는 것은 시세와 색 목록, 판매자 목록 — 판매자를 고르거나 다른 상점에 주문하는 API는 없다. 상점 선택 · 주문은 운영자가 BrickLink에서 한다
import { setTimeout as sleep } from 'node:timers/promises';
import { createHmac, randomBytes } from 'node:crypto';
import { sharedState } from './shared-state';
import { DETAIL_LOOKUP } from './parts/estimate-lookup-config';
import { nextUtcMidnight, type QuoteDetail } from './parts/quote-detail';

// 검증용 프록시(bricklink_turn_api)를 쓸 때 BRICKLINK_BASE_URL=http://127.0.0.1:4150/api/store/v1 로 가리킨다
const BASE = (process.env.BRICKLINK_BASE_URL ?? 'https://api.bricklink.com/api/store/v1').replace(/\/+$/, '');
/**
 * 시세 · 색은 공식 API(BRICKLINK_OFFICIAL_BASE, 하루 5,000회 — WAF · 익명 할당량이 없다)로 짓는다. 판매자 목록(/lots)은 공식 API에 없어 BASE(프록시)만 간다.
 * 공식이 401이면(서버 IP가 토큰에 등록되지 않은 등) 그 부탁은 BASE로 되물어서 답을 잃지 않는다. 프록시 단독으로 쓸 때는 이 값을 비운다
 */
const OFFICIAL = (process.env.BRICKLINK_OFFICIAL_BASE ?? '').replace(/\/+$/, '');
/** 판매자 목록(/lots)을 물을 수 있는가: 공식 주소에는 그 경로가 없다 — BASE가 모사 서버(공식이 아닌 주소)일 때만 */
export const sellerLookupAvailable = () => BASE !== OFFICIAL_URL;
export const bricklinkConfigured = () => !!(process.env.BRICKLINK_CONSUMER_KEY && process.env.BRICKLINK_CONSUMER_SECRET && process.env.BRICKLINK_TOKEN && process.env.BRICKLINK_TOKEN_SECRET);

// 프록시는 BrickLink 페이지를 대신 질러서 익명 할당량(429 잠금)에 걸린다 — 부탁 사이에 숨을 쉰다. 공식 API는 여유 있는 한도라 안 쉰다
const OFFICIAL_URL = 'https://api.bricklink.com/api/store/v1';
const PACE_MS = BASE === OFFICIAL_URL ? 0 : Number(process.env.BRICKLINK_PACE_MS ?? 750);
// 줄 서서 쉬는 사슬은 요청 사이에 나누지 않는다 (Workers: 요청 안에서만 — lib/shared-state). 프록시를 쓸 때만 켜진다
const pacing = sharedState('bricklink:pace', () => ({ tail: Promise.resolve() as Promise<void> }));

// RFC 3986 인코딩 (encodeURIComponent가 남기는 !'()*도 바꾼다)
const enc = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** OAuth 1.0a HMAC-SHA1 서명 (RFC 5849 §3.4) */
export function oauthSignature(method: string, url: string, params: Record<string, string>, consumerSecret: string, tokenSecret: string): string {
  const norm = Object.entries(params).map(([k, v]) => [enc(k), enc(v)] as const).sort(([a, x], [b, y]) => (a < b ? -1 : a > b ? 1 : x < y ? -1 : x > y ? 1 : 0)).map(([k, v]) => `${k}=${v}`).join('&');
  const base = [method.toUpperCase(), enc(url), enc(norm)].join('&');
  return createHmac('sha1', `${enc(consumerSecret)}&${enc(tokenSecret)}`).update(base).digest('base64');
}

function authHeader(method: string, url: string, query: Record<string, string>): string {
  const o: Record<string, string> = {
    oauth_consumer_key: process.env.BRICKLINK_CONSUMER_KEY!, oauth_token: process.env.BRICKLINK_TOKEN!, oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: String(Math.floor(Date.now() / 1000)), oauth_nonce: randomBytes(12).toString('hex'), oauth_version: '1.0',
  };
  o.oauth_signature = oauthSignature(method, url, { ...query, ...o }, process.env.BRICKLINK_CONSUMER_SECRET!, process.env.BRICKLINK_TOKEN_SECRET!);
  return 'OAuth ' + Object.entries(o).map(([k, v]) => `${enc(k)}="${enc(v)}"`).join(', ');
}

export type PriceGuide = { avgKrw: number | null; lots: number; qty: number };
type Fetch = typeof fetch;
let fetcher: Fetch = (...a) => fetch(...a);
/** 테스트에서 네트워크 대신 */
export function setBricklinkFetch(f: Fetch | null) { fetcher = f ?? ((...a) => fetch(...a)); }

/** 판매 중인 재고(stock)의 시세. 부품(PART) · BrickLink 색 번호 · 새것/중고, 원화 */
export async function priceGuide(itemNo: string, colorId: number, condition: 'new' | 'used'): Promise<PriceGuide> {
  type D = { qty_avg_price?: string; unit_quantity?: number; total_quantity?: number };
  const d = await blGet<D>(`/items/PART/${encodeURIComponent(itemNo)}/price`, { color_id: String(colorId), guide_type: 'stock', new_or_used: condition === 'new' ? 'N' : 'U', currency_code: 'KRW' });
  const avg = Number(d.qty_avg_price);
  return { avgKrw: d.total_quantity && Number.isFinite(avg) && avg > 0 ? Math.round(avg) : null, lots: d.unit_quantity ?? 0, qty: d.total_quantity ?? 0 };
}

/** 모자라면 BASE로 되물어도 되게 — 공식(API 토큰 IP 문제)에서 한 번만 알려 주고 조용히 거든다 */
let officialBrokenShown = false;
const priceBase = () => OFFICIAL || BASE;
/** 부품 무게(카탈로그 아이템)를 물을 수 있는가: 공식 API 경로가 있을 때만 — 모사 서버(bricklink_turn_api)에는 그 경로가 없다 */
export const partWeightAvailable = () => !!OFFICIAL || BASE === OFFICIAL_URL;

/** GET 한 번 — data를 돌려준다. 오류는 BrickLink의 meta 문장으로. 프록시(BASE) 부탁은 줄을 서서 750ms씩 쉰다 */
async function blGetAt<T>(base: string, path: string, query: Record<string, string> = {}): Promise<T> {
  const url = `${base}${path}`;
  const qs = Object.keys(query).length ? `?${new URLSearchParams(query)}` : '';
  if (base === BASE && PACE_MS) {
    const p = pacing();
    const myTurn = p.tail.then(() => sleep(PACE_MS));
    p.tail = myTurn.catch(() => {});
    await myTurn;
  }
  // Workers판 모사 서버(apps/bl-turn)는 공개 주소라 비밀값 머리를 요구한다 — BL_TURN_SECRET이 있고 부탁이 모사 서버(BASE)로 갈 때만 보낸다 (공식 API에는 안 보낸다)
  const turnKey = base === BASE && BASE !== OFFICIAL_URL ? process.env.BL_TURN_SECRET : undefined;
  // 브라우저로 읽는 모사 서버는 처음 조회가 WAF 챌린지 때문에 10초를 넘길 수 있다 — BRICKLINK_TIMEOUT_MS로 늘린다 (기본 10초 그대로)
  const timeout = Number(process.env.BRICKLINK_TIMEOUT_MS) > 0 ? Number(process.env.BRICKLINK_TIMEOUT_MS) : 10_000;
  const res = await fetcher(`${url}${qs}`, { headers: { authorization: authHeader('GET', url, query), ...(turnKey ? { 'x-bl-turn-key': turnKey } : {}) }, signal: AbortSignal.timeout(timeout) });
  const body = await res.json().catch(() => null) as { meta?: { code?: number; description?: string; message?: string }; data?: T } | null;
  if (!res.ok || body?.meta?.code !== 200 || body.data === undefined) throw new Error(`BrickLink ${body?.meta?.code ?? res.status}: ${body?.meta?.description ?? body?.meta?.message ?? 'request failed'}`);
  return body.data;
}

async function blGet<T>(path: string, query: Record<string, string> = {}, base = priceBase()): Promise<T> {
  if (!OFFICIAL || base === BASE) return blGetAt(base, path, query);
  try { return await blGetAt(base, path, query); }
  catch (e) {
    if (!/BrickLink 401/.test((e as Error).message)) throw e;
    if (!officialBrokenShown) { officialBrokenShown = true; console.error('[bricklink] 공식 API 401 — 서버 IP가 토큰에 등록됐는지 보세요. 이 부탁은 모사 서버로 다시 묻는다'); }
    return blGetAt(BASE, path, query);
  }
}

/** stockQuote가 돌려주는 시세. ladder: 싼 lot 몇 개 [수량, 단가] (없으면 묻지 않은 것, 빈 배열이면 물어봤는데 목록을 못 받은 것) */
export type StockQuote = { unit: number; min: number | null; qty: number; lots: number; ladder?: [number, number][]; /** 목록을 어떻게 받았나 (실패 · 한도 · 빈 응답을 가른다) */ detail?: QuoteDetail };
/** 싼 lot을 몇 칸까지 담는지 (lib/parts/optimize의 LADDER_MAX와 같다 — 순환을 피해 여기에도 둔다) */
const LADDER_CELLS = 25;
// 소수 넷째 자리까지: 1×1 부품은 개당 0.002 USD쯤이라 둘째 자리에서 자르면 최저가가 0이 된다 (화면은 통화에 맞게 다시 줄인다)
const r4 = (v: number) => Math.round(v * 1e4) / 1e4;

/**
 * 구매 계획용 시세 (lib/parts/market): 판매 중인 재고의 수량 가중 평균 · 최저가 · 수량 · lot 수, 그 통화로. 파는 곳이 없으면 null.
 * 없는 품목 · 색 조합(BrickLink 404)도 null — 그 색으로는 살 수 없다.
 * o.ladder를 주면 싼 lot 목록도 담는다 ("최저가"를 싼 매물부터 채운 단가로 계산하려고, D37). 목록의 출처는 두 가지다:
 *  1) 시세 응답의 price_detail (공식 API가 lot별 {quantity, unit_price}를 준다고 알려져 있다 — 공식 문서 원문은 못 확인했다. 있으면 그것을 쓴다)
 *  2) 모사 서버의 확장 경로 /lots (한 번에 최대 25개, 값 순). 실제 BrickLink에는 이 경로가 없다 — 모사 서버(BASE)가 공식 주소가 아닐 때만 묻는다
 * 둘 다 안 되면 ladder = [] (물어봤는데 못 받음): 부르는 쪽이 옛 최저가(min_price)로 떨어진다. 이 가정은 실제 키로 확인하지 못했다
 * o.ladder.take: /lots 호출은 시세 호출과 별개라 하루 한도를 한 번 더 센다. false면 묻지 않는다 (ladder = []). refund: /lots가 실패했을 때 거둔다
 */
export async function stockQuote(itemNo: string, colorId: number, condition: 'N' | 'U', currency: string, o: { ladder?: { take(): Promise<boolean>; refund(): Promise<void> } } = {}): Promise<StockQuote | null> {
  type D = { qty_avg_price?: string; min_price?: string; unit_quantity?: number; total_quantity?: number; price_detail?: { quantity?: number; unit_price?: string | number }[] };
  let d: D;
  try { d = await blGet<D>(`/items/PART/${encodeURIComponent(itemNo)}/price`, { color_id: String(colorId), guide_type: 'stock', new_or_used: condition, currency_code: currency }); }
  catch (e) { if (/BrickLink 404/.test((e as Error).message)) return null; throw e; }
  const unit = Number(d.qty_avg_price); const min = Number(d.min_price);
  if (!d.total_quantity || !Number.isFinite(unit) || unit <= 0) return null;
  const base: StockQuote = { unit: r4(unit), min: Number.isFinite(min) && min > 0 ? r4(min) : null, qty: d.total_quantity, lots: d.unit_quantity ?? 0 };
  if (!o.ladder) return base;
  const l = await ladderOf(itemNo, colorId, condition, currency, d.price_detail, o.ladder);
  return { ...base, ladder: l.ladder, detail: l.detail };
}

/** 싼 매물 목록과 그것을 어떻게 받았는지: 빈 목록이어도 이유가 남는다 (빈 응답 · 상세 경로 없음 = empty, 오류 = failed, 하루 한도 = limited) */
async function ladderOf(itemNo: string, colorId: number, condition: 'N' | 'U', currency: string, detail: { quantity?: number; unit_price?: string | number }[] | undefined, budget: { take(): Promise<boolean>; refund(): Promise<void> }): Promise<{ ladder: [number, number][]; detail: QuoteDetail }> {
  const cheapest = (rows: [number, number][]) => rows.filter(([n, u]) => n > 0 && Number.isFinite(u) && u > 0).sort((a, b) => a[1] - b[1]).slice(0, LADDER_CELLS).map(([n, u]) => [n, r4(u)] as [number, number]);
  if (Array.isArray(detail) && detail.length) { const r = cheapest(detail.map((x) => [Number(x.quantity), Number(x.unit_price)])); if (r.length) return { ladder: r, detail: { status: 'ok' } }; }
  if (BASE === OFFICIAL_URL) return { ladder: [], detail: { status: 'empty' } }; // 공식 주소만 있다 — /lots 경로가 없다
  if (!(await budget.take())) return { ladder: [], detail: { status: 'limited', retryAt: nextUtcMidnight() } };
  try {
    const r = cheapest(((await stockLots(itemNo, colorId, condition, currency, null, LADDER_CELLS))?.lots ?? []).map((l) => [l.qty, l.unit]));
    return r.length ? { ladder: r, detail: { status: 'ok' } } : { ladder: [], detail: { status: 'empty' } };
  } catch { await budget.refund(); return { ladder: [], detail: { status: 'failed', retryAt: new Date(Date.now() + DETAIL_LOOKUP.failedRetryMs).toISOString() } }; }
}

/** 이 부품이 나온 색 (BrickLink 색 번호, 많이 나온 순) */
export async function knownColors(itemNo: string): Promise<{ color: number; qty: number }[]> {
  const d = await blGet<{ color_id: number; quantity: number }[]>(`/items/PART/${encodeURIComponent(itemNo)}/colors`).catch((e: Error) => { if (/BrickLink 404/.test(e.message)) return []; throw e; });
  return d.map((x) => ({ color: x.color_id, qty: x.quantity })).sort((a, b) => b.qty - a.qty);
}

/** BrickLink 카탈로그의 부품 그림 주소 (그림 서버가 키 없이 내준다). 그 색의 그림이 없으면 404 — 화면이 색 네모로 대신한다. 색을 모르면 null */
export function partImageUrl(itemId: string, blColor: number | null): string | null {
  if (blColor === null || !Number.isInteger(blColor) || blColor < 0 || !/^[A-Za-z0-9._-]+$/.test(itemId)) return null;
  return `https://img.bricklink.com/ItemImage/PN/${blColor}/${itemId}.png`;
}

/** 판매 중인 lot 하나 (판매자 국가 · 가게 · 수량 · 값) — 값은 요청한 통화로 */
export type SellerLot = { qty: number; unit: number; store: string; /** BrickLink 사용자명 (매장 주소에 쓴다). 모사 서버가 안 주면 없다 */ seller?: string; /** 그 판매자의 그 lot 번호 (매장 주소 ?itemID=). 모사 서버가 안 주면 없다 */ lot?: number; countryCode: string; country: string; feedback: number | null };
/**
 * 가장 싼 판매 중 lot들. 시세(price guide)에는 판매자가 없어서, 모사 서버(bricklink_turn_api)의 확장 경로 /items/PART/{no}/lots를 쓴다 (BrickLink 카탈로그의 "판매 중" 목록).
 * 실제 API에는 이 경로가 없다 — 없으면 오류로 던지고 부르는 쪽이 "판매자 정보 없음"으로 보여 준다. 파는 곳이 없으면 null
 */
export async function stockLots(itemNo: string, colorId: number, condition: 'N' | 'U', currency: string, shipTo: string | null, limit = 5): Promise<{ total: number; lots: SellerLot[] } | null> {
  type D = { total_count?: number; lots?: { qty?: number; unit_price?: string; store?: string; seller?: string; lot_id?: number; seller_country_code?: string; seller_country?: string; feedback?: number | null }[] };
  const query: Record<string, string> = { color_id: String(colorId), new_or_used: condition, currency_code: currency, limit: String(limit), ...(shipTo ? { ship_to: shipTo } : {}) };
  let d: D;
  try { d = await blGet<D>(`/items/PART/${encodeURIComponent(itemNo)}/lots`, query, BASE); }
  catch (e) { if (/BrickLink 404/.test((e as Error).message)) return null; throw e; }
  const lots = (d.lots ?? []).map((l) => ({ qty: Number(l.qty) || 0, unit: Number(l.unit_price), store: String(l.store ?? ''), ...(l.seller ? { seller: String(l.seller) } : {}), ...(Number.isSafeInteger(l.lot_id) && l.lot_id! > 0 ? { lot: l.lot_id } : {}), countryCode: String(l.seller_country_code ?? '').toUpperCase(), country: String(l.seller_country ?? ''), feedback: typeof l.feedback === 'number' ? l.feedback : null }))
    .filter((l) => Number.isFinite(l.unit) && l.unit > 0 && l.qty > 0);
  return lots.length ? { total: Number(d.total_count) || lots.length, lots } : null;
}

/**
 * 부품 1개의 무게(g). 공식 카탈로그 아이템(GET /items/PART/{no})의 weight — 시세와 같은 공식 API 경로(priceBase)라 운영에서도 읽힌다 (모사 서버만 있는 환경은 이 경로가 없어 null).
 * 없는 부품 · 무게를 모르는 부품(404 · 0 · 숫자가 아님)은 null. 그 밖의 실패는 던진다
 */
export async function partWeight(itemNo: string): Promise<number | null> {
  try {
    const d = await blGet<{ weight?: string | number }>(`/items/PART/${encodeURIComponent(itemNo)}`);
    const w = Number(d.weight);
    return Number.isFinite(w) && w > 0 ? w : null;
  } catch (e) { if (/BrickLink 404/.test((e as Error).message)) return null; throw e; }
}

/** 판매자 한 곳의 배송 조건 (모사 서버 확장 경로 /sellers/{id}/shipping) — 실제 BrickLink API에는 없다 */
export type SellerShipInfo = {
  seller: string;
  /** false = 그 나라로 안 보낸다, null = 모른다 */
  shipsTo: boolean | null; closed: boolean;
  minBuy: { amount: number; currency: string } | null;
  quote: { kind: 'formula' | 'flat' | 'free_over' | 'rfq' | 'unknown'; base: number | null; per100g: number | null; maxG: number | null; freeOver: number | null; currency: string | null; confidence: number } | null;
  fetchedAt: string | null;
};
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
/** 배송 견적의 금액 · 무게는 0 이상 유한수만 — 아니면 그 견적 전체를 못 믿는다(unknown). 음수 배송비가 판매자를 유리하게 만들 수 없다 */
const nonNeg = (v: unknown): number | null | 'bad' => (v === null || v === undefined ? null : typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 'bad');
const QUOTE_KINDS = ['formula', 'flat', 'free_over', 'rfq', 'unknown'] as const;
/** 판매자의 배송 조건. 모사 서버(BASE)만 간다. 못 읽으면 던진다 — 부르는 쪽이 null(추정)로 받아 호출 셈에서 거둔다 */
type RawQuote = { base?: number | null; per_100g?: number | null; max_g?: number | null; free_over?: number | null; currency?: string | null; confidence?: number };
function quoteOf(kind: (typeof QUOTE_KINDS)[number], q: RawQuote): NonNullable<SellerShipInfo['quote']> {
  const base = nonNeg(q.base), per100g = nonNeg(q.per_100g), maxG = nonNeg(q.max_g), freeOver = nonNeg(q.free_over);
  const currency = typeof q.currency === 'string' ? q.currency.toUpperCase() : null;
  if ([base, per100g, maxG, freeOver].includes('bad')) return { kind: 'unknown', base: null, per100g: null, maxG: null, freeOver: null, currency, confidence: 0 }; // 음수 · 비정상 값 → 견적을 믿지 않는다 (추정으로)
  return { kind, base: base as number | null, per100g: per100g as number | null, maxG: maxG as number | null, freeOver: freeOver as number | null, currency, confidence: num(q.confidence) ?? 0 };
}
export async function sellerShipping(seller: string, shipTo: string, currency: string): Promise<SellerShipInfo> {
  type D = { seller?: string; ships_to?: boolean | null; closed?: boolean; min_buy?: { amount?: number; currency?: string } | null; fetched_at?: string | null;
    quote?: { kind?: string; base?: number | null; per_100g?: number | null; max_g?: number | null; free_over?: number | null; currency?: string | null; confidence?: number } | null };
  const d = await blGet<D>(`/sellers/${encodeURIComponent(seller)}/shipping`, { ship_to: shipTo, currency_code: currency }, BASE);
  const q = d.quote;
  const kind = QUOTE_KINDS.find((k) => k === q?.kind);
  const mb = d.min_buy && num(d.min_buy.amount) !== null && typeof d.min_buy.currency === 'string' ? { amount: num(d.min_buy.amount)!, currency: d.min_buy.currency.toUpperCase() } : null;
  return {
    seller, shipsTo: typeof d.ships_to === 'boolean' ? d.ships_to : null, closed: d.closed === true, minBuy: mb && mb.amount > 0 ? mb : null,
    quote: q && kind ? quoteOf(kind, q) : null,
    fetchedAt: typeof d.fetched_at === 'string' ? d.fetched_at : null,
  };
}
