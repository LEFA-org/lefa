// BrickLink API (OAuth 1.0a). 키: BRICKLINK_CONSUMER_KEY · BRICKLINK_CONSUMER_SECRET · BRICKLINK_TOKEN · BRICKLINK_TOKEN_SECRET (토큰은 등록한 고정 IP에서만 통한다)
// 쓰는 것은 시세(Price Guide) 하나 — 판매자를 고르거나 다른 상점에 주문하는 API는 없다. 상점 선택 · 주문은 운영자가 BrickLink에서 한다
import { createHmac, randomBytes } from 'node:crypto';

const BASE = 'https://api.bricklink.com/api/store/v1';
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
