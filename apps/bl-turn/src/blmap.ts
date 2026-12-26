// 품번 매핑 — BrickLink 카탈로그 번호는 LEGO/Rebrickable 디자인 번호와 다를 수 있다 (3069b -> 3069, 6141 -> 4073).
// BrickLink에서 못 찾은 품번만 Rebrickable 공식 API의 external_ids.BrickLink로 한 번 바꿔 본다 (키가 없으면 그대로 404). 결과는 저장소에 둔다(있음 1년, 없음 notFound TTL)
import type { Config } from './config';
import type { Store } from './cache';

export type Finder<T> = (no: string) => Promise<T>;

export class BlMap {
  private chain: Promise<unknown> = Promise.resolve(); // Rebrickable API는 초당 1회 정도로 — 직렬로 1.1초 간격
  constructor(private cfg: Config, private store: Store, private fetcher: typeof fetch = fetch, private sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)), private now: () => number = Date.now) { }

  /** 요청 품번 -> BrickLink 번호. 모르거나 같은 번호면 null */
  async blNoFor(partNo: string): Promise<string | null> {
    if (!this.cfg.rebrickableKey || !/^[A-Za-z0-9._-]{1,30}$/.test(partNo)) return null;
    const key = `blno1:${partNo.toLowerCase()}`;
    const c = this.store.peek(key);
    if (c && this.now() - c.fetchedAt < (c.status === 404 ? this.cfg.notFoundTtlMs : this.cfg.itemIdTtlMs)) {
      return c.status === 404 ? null : (c.body as { no: string }).no;
    }
    const run = this.chain.then(async () => {
      await this.sleep(1_100);
      const res = await this.fetcher(`${this.cfg.rbApi}lego/parts/${encodeURIComponent(partNo)}/`, { headers: { authorization: `key ${this.cfg.rebrickableKey}` }, signal: AbortSignal.timeout(15_000) });
      if (res.status === 404) { this.store.put(key, 404, { notFound: true }); return null; }
      if (!res.ok) return null;                                   // 429 등 — 캐시하지 않고 이번엔 매핑 없이
      const ids = ((await res.json()) as { external_ids?: { BrickLink?: unknown } }).external_ids?.BrickLink;
      const no = Array.isArray(ids) && typeof ids[0] === 'string' ? ids[0] : null;
      if (!no || no.toLowerCase() === partNo.toLowerCase()) { this.store.put(key, 404, { notFound: true }); return null; }
      this.store.put(key, 200, { no });
      return no;
    }).catch(() => null);
    this.chain = run;
    return run;
  }

  /** fn(번호)이 notFound이면 BrickLink 번호로 한 번 더. 두 번째 결과가 ok이면 쓴 번호를 같이 준다 */
  async withBlNo<T extends { ok: unknown } | { notFound: true }>(partNo: string, fn: Finder<T>): Promise<{ r: T; blNo: string | null }> {
    const r = await fn(partNo);
    if (!('notFound' in r)) return { r, blNo: null };
    const alt = await this.blNoFor(partNo);
    if (!alt) return { r, blNo: null };
    const r2 = await fn(alt);
    return 'notFound' in r2 ? { r, blNo: null } : { r: r2, blNo: alt };
  }
}
