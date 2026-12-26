import { readFileSync } from 'node:fs';
import { configFrom } from '../src/config';
import type { Clock, PageLike } from '../src/scrape';

export const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
export const cfg = (over: Record<string, unknown> = {}) => configFrom({ POLL_MS: '0', GOTO_TIMEOUT_MS: '5000', ...over });

/** 가짜 시계 — sleep은 시간을 건너뛴다 */
export function fakeClock(): Clock & { t: number } {
  const c = { t: 1_000_000, now: () => c.t, sleep: async (ms: number) => { c.t += Math.max(ms, 1); } };
  return c;
}

/** 가짜 탭 — content()는 차례대로 다른 문서를 돌려준다 (WAF 챌린지 -> 진짜 페이지). evaluate()는 대기열에서 하나씩 */
export class FakePage implements PageLike {
  gotos: string[] = [];
  evals: string[] = [];
  routes: string[] = [];
  reads = 0;
  private cur = 'about:blank';
  constructor(public docs: string[] = [], public evalQueue: unknown[] = [], private urlAfterGoto?: (u: string) => string) { }
  async goto(url: string) { this.gotos.push(url); this.cur = this.urlAfterGoto ? this.urlAfterGoto(url) : url.split('#')[0]!; }
  async waitForFunction() { /* 시험에서는 바로 돌아온다 — 기다림은 content() 대기열이 흉내 낸다 */ }
  async evaluate(expr: string) { this.evals.push(expr); return this.evalQueue.shift(); }
  async content() { this.reads++; return this.docs.length > 1 ? this.docs.shift()! : (this.docs[0] ?? ''); }
  url() { return this.cur; }
  async route(pattern: string) { this.routes.push(pattern); }
  async unroute(pattern: string) { this.routes = this.routes.filter((p) => p !== pattern); }
}
