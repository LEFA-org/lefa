// BrickLink 공개 페이지 읽기 — 모사 서버의 bricklink.ts · shipping.ts를 옮겼다.
// 가격: catalogPG.asp (페이지 하나에 sold/stock × 새것/중고 4개 요약이 서버 렌더링). 색 · idItem: catalogitem.page (Color Info 탭이 같은 문서에 있다)
// lots · 배송 정책: 페이지 안에서 fetch() — 같은 출처(WAF 토큰 쿠키가 따라간다)라 브라우저 바인딩 방식이어야 한다 (Quick Actions로는 못 한다).
// 페이지 안에서 도는 코드는 전부 "글자(식)"로 넘긴다 — wrangler(esbuild)가 함수에 끼우는 __name 때문에 평가가 깨지지 않게.
import type { Config } from './config';
import { QuotaError } from './breaker';
import {
  classifyItemPage, classifyPrice, parseLots, quotaLike,
  type ColorEntry, type Doc, type Hit, type LotsRaw, type PricePage,
} from './parse';
import { parseStoreHtml, cleanNote, digestTerms, htmlToText, type Method, type PolicyDigest, type Scope, type StoreInfo } from './shipping-parse';
import type { Store } from './cache';

/** 탭에서 쓰는 것만 — Playwright Page가 그대로 맞는다. 시험에서는 가짜를 끼운다 */
export interface PageLike {
  goto(url: string, o?: { waitUntil?: 'domcontentloaded' | 'load' | 'commit'; timeout?: number }): Promise<unknown>;
  waitForFunction(expr: string, arg?: unknown, o?: { timeout?: number; polling?: number | 'raf' }): Promise<unknown>;
  evaluate(expr: string): Promise<any>;
  content(): Promise<string>;
  url(): string;
  route(pattern: string, handler: (route: { abort(): Promise<void> }) => unknown): Promise<void>;
  unroute(pattern: string): Promise<void>;
}
export type Scrape<T> = { ok: T } | { notFound: true };
export type Run = <T>(label: string, fn: (page: PageLike) => Promise<Scrape<T>>) => Promise<Scrape<T>>;
export type Clock = { now: () => number; sleep: (ms: number) => Promise<void> };
export const realClock: Clock = { now: Date.now, sleep: (ms) => new Promise((r) => setTimeout(r, ms)) };

const READY_PRICE = String.raw`(() => { const t = (document.body && document.body.innerText) || ''; return /Total\s?Qty/.test(t) || /Sort\s?By/.test(t) || /Page Not Found/i.test(document.title) || /notFound|error\.page/.test(location.href) || /Quota Exceeded|temporarily locked/i.test(t.slice(0, 2000)); })()`;
const READY_ITEM = String.raw`(() => { const t = (document.body && document.body.innerText) || ''; return /notFound|error\.page/.test(location.href) || /Page Not Found/i.test(document.title) || /Quota Exceeded|temporarily locked/i.test(t.slice(0, 2000)) || (typeof _var_item !== 'undefined' && !!_var_item && !!_var_item.idItem); })()`;
const READY_STORE = String.raw`(() => /notFound|error\.page/.test(location.href) || typeof StoreFront !== 'undefined')()`;

/** goto가 WAF 챌린지의 새로고침에 끊겨도(ERR_ABORTED · interrupted) 계속 읽는다. 시간 초과 같은 진짜 오류만 던진다 */
async function go(page: PageLike, cfg: Config, url: string) {
  try { await page.goto(url, { waitUntil: 'domcontentloaded', timeout: cfg.gotoTimeoutMs }); }
  catch (e) { if (!/interrupted|ERR_ABORTED|frame was detached|Navigation to/i.test((e as Error).message)) throw e; }
}

/**
 * 문서가 자리 잡을 때까지 기다렸다가 읽는다 (WAF 챌린지는 스스로 풀고 새로고침한다 — 조회마다 5~12초). 식이 참이 되면 바로 읽고, 'waiting'이면 데드라인까지 다시.
 * 덜 온 문서를 없는 부품으로 굳히지 않는다 — 데드라인이 지나면 던진다(= 502/503, 캐시하지 않는다)
 */
export async function settle<T>(page: PageLike, cfg: Config, ready: string, read: (html: string, url: string) => Doc<T>, clock: Clock = realClock): Promise<Doc<T>> {
  const deadline = clock.now() + cfg.gotoTimeoutMs;
  for (;;) {
    const left = deadline - clock.now();
    if (left <= 0) throw new Error('page did not settle (WAF challenge or slow load)');
    await page.waitForFunction(ready, undefined, { timeout: Math.min(left, 30_000), polling: cfg.pollMs || 'raf' }).catch(() => { });
    let html: string;
    try { html = await page.content(); } catch { await clock.sleep(cfg.pollMs); continue; } // 이동(새로고침) 중
    const d = read(html, page.url());
    if (d.kind !== 'waiting') return d;
    await clock.sleep(cfg.pollMs);
  }
}

/** 카탈로그 페이지. 색을 주면 그 색의 판매 목록 탭, 안 주면 부품 페이지(Color Info 탭도 같은 문서에 있다) */
const ITEM_PAGE = (cfg: Config, no: string, color?: number) =>
  color === undefined
    ? `${cfg.store}v2/catalog/catalogitem.page?P=${encodeURIComponent(no)}#T=S`
    : `${cfg.store}v2/catalog/catalogitem.page?P=${encodeURIComponent(no)}&idColor=${color}#T=S&C=${color}&O=${encodeURIComponent('{"iconly":0}')}`;

export class Scraper {
  constructor(private run: Run, private cfg: Config, private store: Store, private clock: Clock = realClock) { }

  private async read<T>(page: PageLike, url: string, ready: string, read: (html: string, url: string) => Doc<T>): Promise<Scrape<T>> {
    await go(page, this.cfg, url);
    const d = await settle(page, this.cfg, ready, read, this.clock);
    if (d.kind === 'quota') throw new QuotaError();
    if (d.kind === 'notFound' || d.kind === 'waiting') return { notFound: true };
    return { ok: d.value };
  }

  price(itemNo: string, colorId: number): Promise<Scrape<PricePage>> {
    return this.run(`PG P=${itemNo} color=${colorId}`, (page) =>
      this.read(page, `${this.cfg.store}catalogPG.asp?P=${encodeURIComponent(itemNo)}&colorID=${colorId}`, READY_PRICE, classifyPrice));
  }

  colors(itemNo: string): Promise<Scrape<ColorEntry[]>> {
    return this.run(`Item P=${itemNo}`, async (page) => {
      const r = await this.read(page, ITEM_PAGE(this.cfg, itemNo), READY_ITEM, classifyItemPage);
      return 'ok' in r ? { ok: r.ok.colors } : r;
    });
  }

  /** 페이지 안 fetch — WAF 챌린지 문서가 오면 JSON이 아니다(notJson) */
  private get(page: PageLike, path: string, headers?: Record<string, string>): Promise<Hit> {
    return page.evaluate(`(async () => { try { const r = await fetch(${JSON.stringify(path)}, { credentials: 'include'${headers ? `, headers: ${JSON.stringify(headers)}` : ''} }); return { status: r.status, text: await r.text() }; } catch (e) { return { err: String(e) }; } })()`) as Promise<Hit>;
  }

  /** 부품번호 -> 내부 idItem. 저장소에 오래 둔다. 없으면 카탈로그 페이지를 열어 읽는다 (그 페이지가 스스로 거는 catalogifs 호출은 할당량 아끼려 막는다) */
  private async idItemOf(page: PageLike, itemNo: string, colorId: number): Promise<number | null> {
    const key = `iditem:${itemNo}`;
    const c = this.store.peek(key);
    if (c && c.status === 404 && this.clock.now() - c.fetchedAt <= this.cfg.notFoundTtlMs) return null;
    if (c && c.status === 200 && this.clock.now() - c.fetchedAt <= this.cfg.itemIdTtlMs) return (c.body as { id: number }).id;
    const r = await this.openItem(page, itemNo, colorId);
    if (!r) { this.store.put(key, 404, { notFound: true }); return null; }
    this.store.put(key, 200, { id: r });
    return r;
  }
  private async openItem(page: PageLike, itemNo: string, colorId: number): Promise<number | null> {
    const block = '**/ajax/clone/catalogifs.ajax*';
    await page.route(block, (r) => r.abort());
    try {
      const r = await this.read(page, ITEM_PAGE(this.cfg, itemNo, colorId), READY_ITEM, classifyItemPage);
      return 'ok' in r ? r.ok.idItem : null;
    } finally { await page.unroute(block).catch(() => { }); }
  }

  lots(itemNo: string, colorId: number, cond: 'N' | 'U', shipTo: string | null): Promise<Scrape<LotsRaw>> {
    return this.run(`LOTS P=${itemNo} color=${colorId} ${cond}${shipTo ? ' ship=' + shipTo : ''}`, async (page): Promise<Scrape<LotsRaw>> => {
      const idItem = await this.idItemOf(page, itemNo, colorId);
      if (!idItem) return { notFound: true };
      const q = new URLSearchParams({ itemid: String(idItem), color: String(colorId), iconly: '0', cond });
      if (shipTo) q.set('ss', shipTo);
      const call = () => this.get(page, `/ajax/clone/catalogifs.ajax?${q}`, { accept: 'application/json' });

      // 같은 출처(bricklink.com) 탭이어야 WAF 토큰 쿠키가 따라간다. 빈 탭이면 가벼운 정적 페이지로 먼저 간다
      if (!/^https:\/\/www\.bricklink\.com\//.test(page.url())) await go(page, this.cfg, this.cfg.store + 'robots.txt');
      let r = parseLots(await call(), colorId);
      if (r.kind === 'notJson') { // WAF 챌린지(202 + html)이면 카탈로그 페이지를 한 번 거쳐 토큰을 새로 받는다
        await this.openItem(page, itemNo, colorId);
        r = parseLots(await call(), colorId);
        if (r.kind === 'notJson') throw new Error(`catalogifs: not JSON (HTTP ${r.status})`);
      }
      if (r.kind === 'quota') throw new QuotaError();
      if (r.kind === 'notFound') return { notFound: true };
      return { ok: r.value };
    });
  }

  /** 판매자 배송 정책 — store.bricklink.com의 익명 policy.ajax 한 번 + 매장 HTML 한 번. 장바구니·체크아웃은 부르지 않는다(로그인이 필요하다) */
  shipping(seller: string): Promise<Scrape<ShippingRaw>> {
    return this.run(`SHIP ${seller}`, async (page): Promise<Scrape<ShippingRaw>> => {
      const onStore = () => /^https:\/\/store\.bricklink\.com\//.test(page.url());
      const open = async (): Promise<'ok' | 'notFound'> => {
        await go(page, this.cfg, this.cfg.storeHost + encodeURIComponent(seller));
        if (/error\.page/.test(page.url())) throw new QuotaError();
        await page.waitForFunction(READY_STORE, undefined, { timeout: this.cfg.gotoTimeoutMs, polling: this.cfg.pollMs || 'raf' });
        return /notFound/.test(page.url()) ? 'notFound' : 'ok';
      };
      if (!onStore() && (await open()) === 'notFound') return { notFound: true };
      const html = () => this.get(page, '/' + encodeURIComponent(seller));
      let h = await html();
      if ('err' in h || h.status !== 200 || !/StoreFront\.store/.test(h.text)) {
        // 없는 매장이면 사이트가 www의 notFound로 보낸다(교차 출처 리다이렉트라 fetch가 실패한다) — 페이지로 열어 가린다
        if (!('err' in h) && quotaLike(h.status, h.text)) throw new QuotaError();
        if ((await open()) === 'notFound') return { notFound: true };
        h = await html();
        if ('err' in h) throw new Error(`store page: ${h.err}`);
        if (quotaLike(h.status, h.text)) throw new QuotaError();
        if (h.status === 404) return { notFound: true };
        if (!/StoreFront\.store/.test(h.text)) throw new Error(`store page: unreadable (HTTP ${h.status})`);
      }
      const store = parseStoreHtml(h.text);
      if (!store) return { notFound: true };

      const p = await this.get(page, `/ajax/clone/store/policy.ajax?sid=${store.sid}`);
      if ('err' in p) throw new Error(`policy.ajax: ${p.err}`);
      if (quotaLike(p.status, p.text)) throw new QuotaError();
      let j: any = null;
      try { j = JSON.parse(p.text); } catch { /* 아래 */ }
      if (!j) throw new Error(`policy.ajax: not JSON (HTTP ${p.status})`);
      if (j.returnCode !== 0) {
        if (quotaLike(0, String(j.returnMessage ?? ''))) throw new QuotaError();
        throw new Error(`policy.ajax: ${j.returnCode} ${j.returnMessage ?? ''}`);
      }
      return { ok: { seller: store.username || seller, store, digest: digestPolicy(j), fetchedAt: this.clock.now() } };
    });
  }
}

export type ShippingRaw = { seller: string; store: StoreInfo; digest: PolicyDigest; fetchedAt: number };

/** policy.ajax JSON -> 해석 전 요약 (판매자 글 원문 HTML은 밖으로 나가지 않는다) */
export function digestPolicy(j: any): PolicyDigest {
  const terms = digestTerms(j.sellerTermsShipping);
  const methods: Method[] = (Array.isArray(j.shipMethods) ? j.shipMethods : []).map((m: any) => ({
    id: Number(m.id) || 0, name: cleanNote(m.name).slice(0, 120), note: cleanNote(m.note),
    scope: (m.shipsTo === 'D' || m.shipsTo === 'I' ? m.shipsTo : 'B') as Scope,
  }));
  const shipCountries = (Array.isArray(j.shipCountries) ? j.shipCountries : [])
    .map((c: any) => ({ id: String(c.id ?? '').toUpperCase(), name: String(c.name ?? '') })).filter((c: { id: string }) => /^[A-Z]{2}$/.test(c.id));
  return { text: terms.text, tables: terms.tables, textLen: terms.textLen, termsText: htmlToText(j.sellerTerms).slice(0, 20_000), methods, shipCountries };
}

/** 이미지는 브라우저 없이 — img.bricklink.com이 키 없이 내준다. 있으면 { ok: url }, 그 색·부품 그림이 없으면 notFound. color 0은 기본 그림(PL/{부품}.png) */
export async function fetchImage(itemNo: string, colorId: number, fetcher: typeof fetch = fetch): Promise<Scrape<{ url: string }>> {
  const url = colorId > 0
    ? `https://img.bricklink.com/ItemImage/PN/${colorId}/${encodeURIComponent(itemNo)}.png`
    : `https://img.bricklink.com/ItemImage/PL/${encodeURIComponent(itemNo)}.png`;
  const res = await fetcher(url, { method: 'HEAD', signal: AbortSignal.timeout(10_000) });
  if (res.status === 404) return { notFound: true };
  if (!res.ok || !/^image\//.test(res.headers.get('content-type') ?? '')) throw new Error(`image HEAD ${res.status}`);
  return { ok: { url } };
}
