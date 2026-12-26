// 문 앞(비밀값 · 경로 해석) 시험
import { describe, expect, it, vi } from 'vitest';
import { checkKey, safeEqual } from '../src/auth';
import { handle } from '../src/handler';
import { parseRoute } from '../src/route';
import { shouldBlock } from '../src/block';
import { makeConvert, parseMoney } from '../src/fx';
import { reply } from '../src/api';

const r = (path: string, method = 'GET') => parseRoute(method, new URL('https://x.test' + path));

describe('경로 해석 — 모사 서버와 같은 규칙', () => {
  it('접두는 /api/store/v1 · /store/v1 · 없음 모두 받는다', () => {
    const want = { kind: 'price', itemNo: '3001', colorId: 5, guideType: 'stock', cond: 'N', currency: 'KRW' };
    for (const p of ['/api/store/v1', '/store/v1', '']) expect(r(`${p}/items/PART/3001/price?color_id=5&currency_code=krw`)).toEqual(want);
  });
  it('기본값: guide_type=stock · new_or_used=N · currency=USD, lots limit 10(최대 25)', () => {
    expect(r('/items/PART/3001/price?color_id=0')).toMatchObject({ guideType: 'stock', cond: 'N', currency: 'USD' });
    expect(r('/items/PART/3001/lots?color_id=1')).toMatchObject({ kind: 'lots', take: 10, shipTo: '' });
    expect(r('/items/PART/3001/lots?color_id=1&limit=99&ship_to=kr&new_or_used=u')).toMatchObject({ take: 25, shipTo: 'KR', cond: 'U' });
  });
  it('잘못된 매개변수는 400 — color_id 없음 · 음수 · 통화·나라 모양 · limit', () => {
    for (const p of ['/items/PART/3001/price', '/items/PART/3001/price?color_id=-1', '/items/PART/3001/price?color_id=5&currency_code=WON1',
      '/items/PART/3001/price?color_id=5&guide_type=x', '/items/PART/3001/price?color_id=5&new_or_used=Z',
      '/items/PART/3001/lots?color_id=1&ship_to=KOR', '/items/PART/3001/lots?color_id=1&limit=0', '/items/PART/3001/images/abc',
      '/sellers/-bad/shipping', '/sellers/ok/shipping?ship_to=KOR', '/items/PART/..%2Fx/colors']) {
      expect(r(p), p).toMatchObject({ kind: 'error', status: 400 });
    }
  });
  it('colors · images · sellers/shipping · health · usage · 모르는 경로(404) · GET 아닌 것(405)', () => {
    expect(r('/items/PART/3001/colors')).toEqual({ kind: 'colors', itemNo: '3001' });
    expect(r('/items/PART/3024/images/88')).toEqual({ kind: 'images', itemNo: '3024', colorId: 88 });
    expect(r('/sellers/brickkr/shipping?ship_to=kr&currency_code=krw')).toEqual({ kind: 'shipping', seller: 'brickkr', shipTo: 'KR', currency: 'KRW' });
    expect(r('/health')).toEqual({ kind: 'health' });
    expect(r('/usage')).toEqual({ kind: 'usage' });
    expect(r('/nope')).toMatchObject({ status: 404 });
    expect(r('/items/PART/3001/colors', 'POST')).toMatchObject({ status: 405 });
  });
});

describe('접근 제어 (x-bl-turn-key)', () => {
  const backend = { serve: vi.fn(async () => reply(200, { ok: true })) };
  const call = (headers: Record<string, string>, secret: string | null = 'sekret', path = '/health') =>
    handle(new Request('https://x.test' + path, { headers }), { BL_TURN_SECRET: secret ?? undefined, backend: () => backend });

  it('머리가 없거나 틀리면 401 — DO(브라우저)를 깨우지 않는다', async () => {
    expect((await call({})).status).toBe(401);
    expect((await call({ 'x-bl-turn-key': 'wrong' })).status).toBe(401);
    expect((await call({ authorization: 'OAuth oauth_signature="x"' })).status).toBe(401); // lefa가 늘 보내는 OAuth 머리는 열쇠가 아니다
    expect(backend.serve).not.toHaveBeenCalled();
  });
  it('올바른 머리면 통과, 잘못된 요청은 문 앞에서 400(DO를 깨우지 않는다)', async () => {
    expect((await call({ 'x-bl-turn-key': 'sekret' })).status).toBe(200);
    expect(backend.serve).toHaveBeenCalledTimes(1);
    const bad = await call({ 'x-bl-turn-key': 'sekret' }, 'sekret', '/items/PART/3001/price');
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as any).meta.code).toBe(400);
    expect(backend.serve).toHaveBeenCalledTimes(1);
  });
  it('서버에 비밀값이 설정되지 않았으면 열어 두지 않고 전부 503', async () => {
    expect((await call({ 'x-bl-turn-key': 'anything' }, null)).status).toBe(503);
    expect((await call({}, '')).status).toBe(503);
  });
  it('비교 함수', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', 'abcd')).toBe(false);
    expect(checkKey(null, 's')).toBe('denied');
  });
});

describe('브라우저 시간을 아끼는 차단 규칙', () => {
  it('이미지·미디어·글꼴·스타일과 광고·분석 호스트는 막고, 문서·스크립트·XHR(WAF 챌린지)은 막지 않는다', () => {
    for (const t of ['image', 'media', 'font', 'stylesheet']) expect(shouldBlock(t, 'https://static.bricklink.com/x')).toBe(true);
    expect(shouldBlock('script', 'https://www.googletagmanager.com/gtm.js')).toBe(true);
    expect(shouldBlock('script', 'https://cache2.bricklink.com/vendor/bl-snowplow.js')).toBe(true);
    for (const t of ['document', 'script', 'xhr', 'fetch']) expect(shouldBlock(t, 'https://www.bricklink.com/catalogPG.asp?P=1')).toBe(false);
    expect(shouldBlock('script', 'https://abc123.token.awswaf.com/abc/challenge.js')).toBe(false);
    expect(shouldBlock('xhr', 'https://abc123.token.awswaf.com/abc/verify')).toBe(false);
  });
});

describe('환율 · 금액 읽기', () => {
  it('parseMoney는 기호를 ISO로 풀고, 못 읽으면 null', () => {
    expect(parseMoney('AU $0.004')).toEqual({ code: 'AUD', amount: 0.004 });
    expect(parseMoney('EUR 0.0034')).toEqual({ code: 'EUR', amount: 0.0034 });
    expect(parseMoney('¥12')).toBeNull();
  });
  it('makeConvert는 기준 통화당 하루 한 번만 받는다', async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ rates: { KRW: 1400 } })));
    const c = makeConvert(f as unknown as typeof fetch);
    expect(await c(2, 'USD', 'KRW')).toBe(2800);
    expect(await c(1, 'USD', 'KRW')).toBe(1400);
    expect(f).toHaveBeenCalledTimes(1);
    await expect(c(1, 'USD', 'XXX')).rejects.toThrow(/no rate/);
  });
});
