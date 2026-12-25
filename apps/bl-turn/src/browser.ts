// Browser Run(구 Browser Rendering) 바인딩 위의 탭 풀 — 모사 서버의 Pool(playwright-core + 로컬 Chrome)을 옮겼다.
// 고른 방식: @cloudflare/playwright (바인딩). 이유는 docs/cloudflare-bl-turn.md. 이 파일만 그 패키지를 가져온다 (나머지는 PageLike 모양에만 기대 vitest로 시험한다).
//  - 브라우저 세션 하나를 재사용한다: acquire(keep_alive) → connect(sessionId). 세션 번호는 저장소에 둬서 DO가 다시 떠도 같은 세션에 붙는다.
//    AWS WAF 토큰 쿠키가 세션의 기본 컨텍스트에 남아 이어지는 조회는 챌린지를 다시 풀지 않는다.
//  - 탭은 CONCURRENCY개까지 한 세션 안에서 (세션 시간은 탭 수와 무관하게 한 번만 센다)
//  - 시작 간격(UPSTREAM_INTERVAL_MS) · 429 회로 차단 · 이미지·광고 차단
import { acquire, connect, type Browser, type Page } from '@cloudflare/playwright';
import type { Config, Env } from './config';
import { Breaker, QuotaError } from './breaker';
import { shouldBlock } from './block';
import type { Usage } from './usage';
import type { Store } from './cache';
import type { PageLike } from './scrape';

export type Scrape<T> = { ok: T } | { notFound: true };
export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export class BrowserPool {
  private browser: Browser | null = null;
  private opening: Promise<Browser> | null = null;
  private pages: Page[] = [];
  private made = 0;
  private slots: number;
  private waiters: Array<() => void> = [];
  private nextStart = 0;

  constructor(private env: Env, private cfg: Config, private store: Store, private breaker: Breaker, private usage: Usage) {
    this.slots = cfg.concurrency;
  }

  private async open(): Promise<Browser> {
    if (this.browser?.isConnected()) return this.browser;
    this.opening ??= (async () => {
      this.pages = []; this.made = 0;
      const keepAlive = Math.min(600_000, Math.max(10_000, this.cfg.keepAliveMs));
      let b: Browser | null = null;
      const prev = this.store.getState('session');
      if (prev) { try { b = await connect(this.env.BROWSER, prev); } catch { b = null; } } // 세션이 이미 닫혔다(유휴 시간 지남) → 새로
      if (!b) {
        const { sessionId } = await acquire(this.env.BROWSER, { keep_alive: keepAlive });
        this.store.setState('session', sessionId);
        this.usage.sessionOpened();
        b = await connect(this.env.BROWSER, sessionId);
      }
      b.on('disconnected', () => { if (this.browser === b) { this.browser = null; this.pages = []; this.made = 0; } });
      this.browser = b;
      return b;
    })().finally(() => { this.opening = null; });
    return this.opening;
  }

  private async newPage(): Promise<Page> {
    const b = await this.open();
    const ctx = b.contexts()[0] ?? await b.newContext(); // 기본 컨텍스트 — WAF 토큰 쿠키가 여기에 남는다
    const page = await ctx.newPage();
    await page.route('**/*', (route) => {
      const req = route.request();
      return shouldBlock(req.resourceType(), req.url()) ? route.abort() : route.continue();
    });
    return page;
  }

  private async takePage(): Promise<Page> {
    for (;;) {
      if (this.slots > 0) {
        this.slots--;
        try {
          while (this.pages.length) { const p = this.pages.pop()!; if (!p.isClosed()) return p; this.made--; }
          this.made++;
          try { return await this.newPage(); } catch (e) { this.made--; throw e; }
        } catch (e) { this.slots++; this.waiters.shift()?.(); throw e; }
      }
      await new Promise<void>((r) => this.waiters.push(r));
    }
  }

  private release(page: Page, broken: boolean) {
    if (broken) { this.made--; void page.close().catch(() => { }); } else this.pages.push(page);
    this.slots++;
    this.waiters.shift()?.();
  }

  /** 페이지를 열어 값을 뽑는다. 시작 사이 간격(예의)을 두고 탭 수만큼 동시 — 429(QuotaError)는 재시도 없이 바로, 회로를 건다 */
  async scrape<T>(label: string, fn: (page: PageLike) => Promise<Scrape<T>>, attempts = 2): Promise<Scrape<T>> {
    let last: unknown = null;
    while (attempts-- > 0) {
      if (this.breaker.locked()) throw new QuotaError();
      const at = Math.max(Date.now(), this.nextStart);
      this.nextStart = at + this.cfg.intervalMs;
      if (at > Date.now()) await sleep(at - Date.now());
      const page = await this.takePage();
      const t0 = Date.now();
      try {
        const r = await fn(page as unknown as PageLike);
        const ms = Date.now() - t0;
        this.usage.lookup(ms);
        this.breaker.ok();
        this.release(page, false);
        console.log(`[upstream] ${label} -> ${'ok' in r ? 'ok' : 'notFound'} ${ms}ms`);
        return r;
      } catch (e) {
        last = e;
        this.usage.lookup(Date.now() - t0);
        const quota = e instanceof QuotaError;
        this.release(page, !quota);
        if (quota) { this.breaker.trip(); throw e; }
        console.warn(`[upstream] ${label} -> fail(${Date.now() - t0}ms): ${(e as Error).message.split('\n')[0]}`);
        if (attempts > 0) await sleep(1_000);
      }
    }
    throw last;
  }
}
