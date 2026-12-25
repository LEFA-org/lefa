// Durable Object 하나("main")가 전부 맡는다: 캐시(SQLite) · 429 회로 차단 · 브라우저 세션 번호 · 탭 풀 · 사용량 셈.
// 하나인 까닭: TTL·할당량 차단·브라우저 세션이 전 세계에서 한 번만 세어져야 BrickLink 익명 할당량(IP 단위)과 브라우저 시간을 아낀다.
// 처리량은 브라우저 조회(조회당 수 초)가 한계이고, 캐시 적중은 DO 안에서 바로 답한다.
import { DurableObject } from 'cloudflare:workers';
import { configFrom, type Env } from './config';
import { SqlStore } from './cache';
import { Breaker } from './breaker';
import { Usage } from './usage';
import { BrowserPool } from './browser';
import { Scraper, fetchImage, type Run } from './scrape';
import { BlMap } from './blmap';
import { makeConvert } from './fx';
import { Service } from './service';
import type { Reply } from './api';
import type { Route } from './route';

export class BlTurn extends DurableObject<Env> {
  private service: Service;

  constructor(state: DurableObjectState, env: Env) {
    super(state, env);
    const cfg = configFrom(env);
    const store = new SqlStore(state.storage.sql);
    store.prune(cfg.staleKeepMs);
    const breaker = new Breaker(store, cfg.quotaBackoffMs, cfg.quotaBackoffMaxMs);
    const usage = new Usage(store, cfg.keepAliveMs);
    const pool = new BrowserPool(env, cfg, store, breaker, usage);
    const run: Run = (label, fn) => pool.scrape(label, fn);
    this.service = new Service({
      cfg, store, breaker, usage,
      scraper: new Scraper(run, cfg, store),
      fx: makeConvert(),
      blmap: new BlMap(cfg, store),
      image: (no, color) => fetchImage(no, color),
      now: Date.now,
    });
  }

  /** Worker가 해석을 마친 요청을 넘긴다 (RPC) */
  serve(route: Route): Promise<Reply> { return this.service.handle(route); }
}
