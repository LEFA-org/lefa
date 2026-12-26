// 탭 흐름 시험 — 가짜 탭(FakePage)이 WAF 챌린지 → 진짜 문서를 흉내 낸다. 브라우저·네트워크는 부르지 않는다
import { describe, expect, it } from 'vitest';
import { MemoryStore } from '../src/cache';
import { QuotaError } from '../src/breaker';
import { Scraper, settle, type Run } from '../src/scrape';
import { classifyPrice } from '../src/parse';
import { cfg, fakeClock, FakePage, fixture } from './helpers';

const mk = (page: FakePage, store = new MemoryStore(), over: Record<string, unknown> = {}) => {
  const clock = fakeClock();
  const run: Run = (_l, fn) => fn(page);
  return { s: new Scraper(run, cfg(over), store, clock), clock, store };
};
const PRICE_URL = 'https://www.bricklink.com/catalogPG.asp?P=3001&colorID=7';

describe('가격 조회 흐름', () => {
  it('WAF 대기: head만 온 문서가 두 번 오다가 진짜 페이지가 오면 그때 읽는다 (없는 부품으로 굳히지 않는다)', async () => {
    const page = new FakePage([fixture('price-waf-head-only.html'), fixture('price-waf-head-only.html'), fixture('price-3001-blue.html')]);
    const { s } = mk(page);
    const r = await s.price('3001', 7);
    expect('ok' in r && r.ok.stock[0]!.lots).toBe(1952);
    expect(page.reads).toBe(3);
    expect(page.gotos).toEqual([PRICE_URL]);
  });
  it('끝내 챌린지를 못 넘으면 던진다 (404로 캐시되지 않는다)', async () => {
    const page = new FakePage([fixture('price-waf-head-only.html')]);
    const { s } = mk(page, undefined, { GOTO_TIMEOUT_MS: '3000', POLL_MS: '500' });
    await expect(s.price('3001', 7)).rejects.toThrow(/did not settle/);
  });
  it('없는 부품은 notFound, 429 문서는 QuotaError', async () => {
    expect(await mk(new FakePage([fixture('price-not-found.html')])).s.price('zzzz', 1)).toEqual({ notFound: true });
    await expect(mk(new FakePage([fixture('quota.html')])).s.price('3001', 7)).rejects.toBeInstanceOf(QuotaError);
  });
  it('goto가 챌린지 새로고침에 끊겨도(ERR_ABORTED) 계속 읽는다. 시간 초과 같은 진짜 오류는 던진다', async () => {
    const page = new FakePage([fixture('price-3001-blue.html')]);
    page.goto = async () => { throw new Error('page.goto: net::ERR_ABORTED at https://www.bricklink.com/…'); };
    expect('ok' in (await mk(page).s.price('3001', 7))).toBe(true);
    page.goto = async () => { throw new Error('page.goto: Timeout 45000ms exceeded.'); };
    await expect(mk(page).s.price('3001', 7)).rejects.toThrow(/Timeout/);
  });
  it('settle: 이동 중이라 content()가 던져도 다시 읽는다', async () => {
    const page = new FakePage([fixture('price-3001-blue.html')]);
    let n = 0;
    const real = page.content.bind(page);
    page.content = async () => { if (n++ < 2) throw new Error('Execution context was destroyed'); return real(); };
    const d = await settle(page, cfg(), 'x', classifyPrice, fakeClock());
    expect(d.kind).toBe('ok');
  });
});

describe('색 · lots 흐름', () => {
  it('색: 부품 카탈로그 페이지의 Color Info를 읽는다 (색 지정 없는 주소)', async () => {
    const page = new FakePage([fixture('item-3001.html')]);
    const r = await mk(page).s.colors('3001');
    expect('ok' in r && r.ok.map((c) => c.color_id)).toEqual([11, 7, 5]);
    expect(page.gotos[0]).toBe('https://www.bricklink.com/v2/catalog/catalogitem.page?P=3001#T=S');
  });

  const ajax = (over: Record<string, unknown> = {}) => ({
    status: 200,
    text: JSON.stringify({ returnCode: 0, idColor: 88, total_count: 2, list: [{ n4Qty: 4, codeNew: 'N', mInvSalePrice: 'EUR 0.0100', mDisplaySalePrice: 'KRW 15', idInv: 7, strStorename: 'Fake Store', strSellerUsername: 'fakeseller', strSellerCountryCode: 'DE', strSellerCountryName: 'Germany', n4SellerFeedbackScore: 12 }], ...over }),
  });

  it('처음 한 번만 카탈로그 페이지를 열어 idItem을 읽고(catalogifs 자동 호출은 막는다), 이후는 저장소 값으로 fetch 한 번', async () => {
    const store = new MemoryStore();
    const page = new FakePage([fixture('item-3001.html')], [ajax(), ajax()]);
    const { s } = mk(page, store);
    const r = await s.lots('3001', 88, 'N', 'KR');
    expect('ok' in r && r.ok.lots[0]!.seller).toBe('fakeseller');
    expect(page.gotos.length).toBe(1);                        // 카탈로그 페이지 한 번 — 탭이 이미 bricklink.com 출처라 robots.txt 없이 그대로 fetch
    expect(page.gotos[0]).toContain('catalogitem.page?P=3001&idColor=88');
    expect(page.routes).toEqual([]);                           // 막기 규칙은 끝나고 풀었다
    expect(page.evals[0]).toContain('/ajax/clone/catalogifs.ajax?itemid=264&color=88&iconly=0&cond=N&ss=KR');
    expect(store.peek('iditem:3001')).toMatchObject({ status: 200, body: { id: 264 } });

    const gotos = page.gotos.length;
    await s.lots('3001', 88, 'N', null);
    expect(page.gotos.length).toBe(gotos);                    // 두 번째는 페이지를 안 연다
  });
  it('WAF 챌린지(HTML)가 오면 카탈로그 페이지를 한 번 거쳐 토큰을 새로 받고 다시 부른다', async () => {
    const store = new MemoryStore();
    store.put('iditem:3001', 200, { id: 264 });
    const page = new FakePage([fixture('item-3001.html')], [{ status: 202, text: '<html>challenge</html>' }, ajax()]);
    const r = await mk(page, store).s.lots('3001', 88, 'N', null);
    expect('ok' in r).toBe(true);
    expect(page.gotos.some((u) => u.includes('catalogitem.page'))).toBe(true);
  });
  it('lots 429 → QuotaError, 모르는 색 → notFound, 없는 부품 → notFound(저장소에 404 기억)', async () => {
    const store = new MemoryStore();
    store.put('iditem:3001', 200, { id: 264 });
    await expect(mk(new FakePage([], [{ status: 429, text: 'x' }]), store).s.lots('3001', 88, 'N', null)).rejects.toBeInstanceOf(QuotaError);
    expect(await mk(new FakePage([], [ajax({ idColor: -1 })]), store).s.lots('3001', 88, 'N', null)).toEqual({ notFound: true });
    const s2 = new MemoryStore();
    expect(await mk(new FakePage([fixture('price-not-found.html')]), s2).s.lots('zzzz', 1, 'N', null)).toEqual({ notFound: true });
    expect(s2.peek('iditem:zzzz')?.status).toBe(404);
  });
});
