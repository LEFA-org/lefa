// 요청 경로 · 매개변수 해석 — 모사 서버(bricklink_turn_api)의 server.ts와 같은 규칙. 순수 함수라 Worker 문 앞에서 잘못된 요청을 걸러 DO를 깨우지 않는다.
// 접두는 관대하다 — /api/store/v1 · /store/v1 · 접두 없이 전부 받는다. 실제 키로 OAuth 서명해도 무시한다.
export type Cond = 'N' | 'U';
export type Route =
  | { kind: 'health' }
  | { kind: 'usage' }
  | { kind: 'price'; itemNo: string; colorId: number; guideType: 'stock' | 'sold'; cond: Cond; currency: string }
  | { kind: 'colors'; itemNo: string }
  | { kind: 'images'; itemNo: string; colorId: number }
  | { kind: 'lots'; itemNo: string; colorId: number; cond: Cond; currency: string; shipTo: string; take: number }
  | { kind: 'shipping'; seller: string; shipTo: string; currency: string }
  | { kind: 'error'; status: 400 | 404 | 405; description: string };

const ROUTE = /(?:^|\/)items\/PART\/([^/]+)\/(price|colors|lots|images\/([^/]+))$/;
const SELLER_ROUTE = /(?:^|\/)sellers\/([^/]+)\/shipping$/;
const PREFIX = /^\/\/?(api\/store\/v1|store\/v1)?\/?/;
/** BrickLink 사용자명 모양 — 그 밖의 것은 요청을 만들지 않는다 */
export const SELLER_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,59}$/;
/** 부품번호 모양 — 주소에 그대로 들어가므로 좁게 */
const ITEM_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,29}$/;

const bad = (description: string): Route => ({ kind: 'error', status: 400, description });
const dec = (s: string) => { try { return decodeURIComponent(s); } catch { return null; } };

export function parseRoute(method: string, u: URL): Route {
  if (u.pathname === '/health') return { kind: 'health' };
  if (u.pathname === '/usage') return { kind: 'usage' };
  if (method !== 'GET') return { kind: 'error', status: 405, description: 'Method not allowed' };

  const path = '/' + u.pathname.slice(PREFIX.exec(u.pathname)![0].length);
  const q = u.searchParams;

  const sellerRef = SELLER_ROUTE.exec(path)?.[1];
  if (sellerRef) {
    const seller = dec(sellerRef);
    const shipTo = (q.get('ship_to') ?? '').toUpperCase();
    const currency = q.get('currency_code')?.toUpperCase() ?? '';
    if (seller === null || !SELLER_RE.test(seller)) return bad('Invalid parameter: seller');
    if (shipTo && !/^[A-Z]{2}$/.test(shipTo)) return bad('Invalid parameter: ship_to');
    if (currency && !/^[A-Z]{3}$/.test(currency)) return bad('Invalid parameter: currency_code');
    return { kind: 'shipping', seller, shipTo, currency };
  }

  const m = ROUTE.exec(path);
  if (!m) return { kind: 'error', status: 404, description: 'Unknown resource' };
  const itemNo = dec(m[1]!);
  if (itemNo === null || !ITEM_RE.test(itemNo)) return bad('Invalid parameter: item_no');
  const what = m[3] !== undefined ? 'images' : m[2]!;

  if (what === 'colors') return { kind: 'colors', itemNo };

  if (what === 'images') {
    const raw = dec(m[3]!);
    if (raw === null || !/^\d+$/.test(raw)) return bad('Invalid parameter: color_id');
    return { kind: 'images', itemNo, colorId: Number(raw) };
  }

  const colorId = Number(q.get('color_id'));
  const cond = (q.get('new_or_used') ?? 'N').toUpperCase();
  const currency = (q.get('currency_code') ?? 'USD').toUpperCase();
  if (!q.has('color_id') || !Number.isInteger(colorId) || colorId < 0) return bad('Invalid parameter: color_id');
  if (cond !== 'N' && cond !== 'U') return bad('Invalid parameter: new_or_used');
  if (!/^[A-Z]{3}$/.test(currency)) return bad('Invalid parameter: currency_code');

  if (what === 'price') {
    const guideType = q.get('guide_type') ?? 'stock';
    if (guideType !== 'stock' && guideType !== 'sold') return bad('Invalid parameter: guide_type');
    return { kind: 'price', itemNo, colorId, guideType, cond, currency };
  }

  // lots
  const shipTo = (q.get('ship_to') ?? '').toUpperCase();
  const limit = q.has('limit') ? Number(q.get('limit')) : 10;
  if (shipTo && !/^[A-Z]{2}$/.test(shipTo)) return bad('Invalid parameter: ship_to');
  if (!Number.isInteger(limit) || limit < 1) return bad('Invalid parameter: limit');
  return { kind: 'lots', itemNo, colorId, cond, currency, shipTo, take: Math.min(limit, 25) };  // 요청당 ajax 한 번이 25줄이라 페이지를 넘기지 않는다
}
