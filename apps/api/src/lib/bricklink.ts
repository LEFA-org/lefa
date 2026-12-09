// BrickLink API (OAuth 1.0a). 키: BRICKLINK_CONSUMER_KEY · BRICKLINK_CONSUMER_SECRET · BRICKLINK_TOKEN · BRICKLINK_TOKEN_SECRET (토큰은 등록한 고정 IP에서만 통한다)
// 쓰는 것은 시세(Price Guide) 하나 — 판매자를 고르거나 다른 상점에 주문하는 API는 없다. 상점 선택 · 주문은 운영자가 BrickLink에서 한다
import { createHmac, randomBytes } from 'node:crypto';

// 검증용 프록시(bricklink_turn_api)를 쓸 때 BRICKLINK_BASE_URL=http://127.0.0.1:4150/api/store/v1 로 가리킨다
const BASE = (process.env.BRICKLINK_BASE_URL ?? 'https://api.bricklink.com/api/store/v1').replace(/\/+$/, '');
export const bricklinkConfigured = () => !!(process.env.BRICKLINK_CONSUMER_KEY && process.env.BRICKLINK_CONSUMER_SECRET && process.env.BRICKLINK_TOKEN && process.env.BRICKLINK_TOKEN_SECRET);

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
  const url = `${BASE}/items/PART/${encodeURIComponent(itemNo)}/price`;
  const query = { color_id: String(colorId), guide_type: 'stock', new_or_used: condition === 'new' ? 'N' : 'U', currency_code: 'KRW' };
  const res = await fetcher(`${url}?${new URLSearchParams(query)}`, { headers: { authorization: authHeader('GET', url, query) }, signal: AbortSignal.timeout(10_000) });
  const body = await res.json().catch(() => null) as { meta?: { code?: number; description?: string; message?: string }; data?: { qty_avg_price?: string; unit_quantity?: number; total_quantity?: number } } | null;
  if (!res.ok || body?.meta?.code !== 200 || !body.data) throw new Error(`BrickLink ${body?.meta?.code ?? res.status}: ${body?.meta?.description ?? body?.meta?.message ?? 'request failed'}`);
  const avg = Number(body.data.qty_avg_price);
  return { avgKrw: body.data.total_quantity && Number.isFinite(avg) && avg > 0 ? Math.round(avg) : null, lots: body.data.unit_quantity ?? 0, qty: body.data.total_quantity ?? 0 };
}

/** GET 한 번 — data를 돌려준다. 오류는 BrickLink의 meta 문장으로 */
async function blGet<T>(path: string, query: Record<string, string> = {}): Promise<T> {
  const url = `${BASE}${path}`;
  const qs = Object.keys(query).length ? `?${new URLSearchParams(query)}` : '';
  const res = await fetcher(`${url}${qs}`, { headers: { authorization: authHeader('GET', url, query) }, signal: AbortSignal.timeout(10_000) });
  const body = await res.json().catch(() => null) as { meta?: { code?: number; description?: string; message?: string }; data?: T } | null;
  if (!res.ok || body?.meta?.code !== 200 || body.data === undefined) throw new Error(`BrickLink ${body?.meta?.code ?? res.status}: ${body?.meta?.description ?? body?.meta?.message ?? 'request failed'}`);
  return body.data;
}

/**
 * 구매 계획용 시세 (lib/parts/market): 판매 중인 재고의 수량 가중 평균 · 최저가 · 수량 · lot 수, 그 통화로. 파는 곳이 없으면 null.
 * 없는 품목 · 색 조합(BrickLink 404)도 null — 그 색으로는 살 수 없다
 */
export async function stockQuote(itemNo: string, colorId: number, condition: 'N' | 'U', currency: string): Promise<{ unit: number; min: number | null; qty: number; lots: number } | null> {
  type D = { qty_avg_price?: string; min_price?: string; unit_quantity?: number; total_quantity?: number };
  let d: D;
  try { d = await blGet<D>(`/items/PART/${encodeURIComponent(itemNo)}/price`, { color_id: String(colorId), guide_type: 'stock', new_or_used: condition, currency_code: currency }); }
  catch (e) { if (/BrickLink 404/.test((e as Error).message)) return null; throw e; }
  const unit = Number(d.qty_avg_price); const min = Number(d.min_price);
  if (!d.total_quantity || !Number.isFinite(unit) || unit <= 0) return null;
  // 소수 넷째 자리까지: 1×1 부품은 개당 0.002 USD쯤이라 둘째 자리에서 자르면 최저가가 0이 된다 (화면은 통화에 맞게 다시 줄인다)
  const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
  return { unit: r4(unit), min: Number.isFinite(min) && min > 0 ? r4(min) : null, qty: d.total_quantity, lots: d.unit_quantity ?? 0 };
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
export type SellerLot = { qty: number; unit: number; store: string; countryCode: string; country: string; feedback: number | null };
/**
 * 가장 싼 판매 중 lot들. 시세(price guide)에는 판매자가 없어서, 모사 서버(bricklink_turn_api)의 확장 경로 /items/PART/{no}/lots를 쓴다 (BrickLink 카탈로그의 "판매 중" 목록).
 * 실제 API에는 이 경로가 없다 — 없으면 오류로 던지고 부르는 쪽이 "판매자 정보 없음"으로 보여 준다. 파는 곳이 없으면 null
 */
export async function stockLots(itemNo: string, colorId: number, condition: 'N' | 'U', currency: string, shipTo: string | null, limit = 5): Promise<{ total: number; lots: SellerLot[] } | null> {
  type D = { total_count?: number; lots?: { qty?: number; unit_price?: string; store?: string; seller_country_code?: string; seller_country?: string; feedback?: number | null }[] };
  const query: Record<string, string> = { color_id: String(colorId), new_or_used: condition, currency_code: currency, limit: String(limit), ...(shipTo ? { ship_to: shipTo } : {}) };
  let d: D;
  try { d = await blGet<D>(`/items/PART/${encodeURIComponent(itemNo)}/lots`, query); }
  catch (e) { if (/BrickLink 404/.test((e as Error).message)) return null; throw e; }
  const lots = (d.lots ?? []).map((l) => ({ qty: Number(l.qty) || 0, unit: Number(l.unit_price), store: String(l.store ?? ''), countryCode: String(l.seller_country_code ?? '').toUpperCase(), country: String(l.seller_country ?? ''), feedback: typeof l.feedback === 'number' ? l.feedback : null }))
    .filter((l) => Number.isFinite(l.unit) && l.unit > 0 && l.qty > 0);
  return lots.length ? { total: Number(d.total_count) || lots.length, lots } : null;
}
