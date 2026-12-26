// 모사 서버(bricklink_turn_api)의 server.ts를 옮긴 서비스 계층 — 캐시 · 오래된 캐시(stale) · 회로 차단 · 응답 모양.
// 브라우저·저장소·환율·시계는 전부 밖에서 끼워 넣어서(Deps) vitest로 그대로 시험한다.
// 캐시는 원시(화면 통화) 데이터만 하고, 통화 바꾸기는 답을 낼 때 한다 — 키에 통화가 섞이지 않는다
import { meta, NOT_FOUND_BODY, reply, type Reply } from './api';
import type { Config } from './config';
import type { Store, Entry } from './cache';
import type { Breaker } from './breaker';
import { QuotaError } from './breaker';
import type { Usage } from './usage';
import type { BlMap } from './blmap';
import type { Convert } from './fx';
import { isoCurrency, parseMoney } from './fx';
import type { Route } from './route';
import type { ColorEntry, Guide, LotsRaw, PricePage } from './parse';
import type { Scrape, ShippingRaw } from './scrape';
import { parseQuote, shipsTo, type Quote } from './shipping-parse';

export type ScraperLike = {
  price(itemNo: string, colorId: number): Promise<Scrape<PricePage>>;
  colors(itemNo: string): Promise<Scrape<ColorEntry[]>>;
  lots(itemNo: string, colorId: number, cond: 'N' | 'U', shipTo: string | null): Promise<Scrape<LotsRaw>>;
  shipping(seller: string): Promise<Scrape<ShippingRaw>>;
};
export type Deps = {
  cfg: Config; store: Store; scraper: ScraperLike; fx: Convert; blmap: BlMap; breaker: Breaker; usage: Usage;
  image: (itemNo: string, colorId: number) => Promise<Scrape<{ url: string }>>;
  now: () => number;
};

type Raw = { currency: string; guide: Guide } | ColorEntry[] | { url: string } | LotsRaw | ShippingRaw;
type Presented<T> = { ok: T } | { notFound: true } | { bad: string };
const round4 = (n: number) => Math.round(n * 10_000) / 10_000;

export class Service {
  private inflight = new Map<string, Promise<{ ok: Raw } | { notFound: true }>>();
  constructor(private d: Deps) { }

  async handle(route: Route): Promise<Reply> {
    switch (route.kind) {
      case 'error': return reply(route.status, meta(route.status, route.description));
      case 'health': return reply(200, {
        ok: true, service: 'lefa-bl-turn', concurrency: this.d.cfg.concurrency,
        quotaLockout: this.d.breaker.locked() ? `~${Math.ceil(this.d.breaker.remainingMs() / 1000)}s` : false,
      });
      case 'usage': return reply(200, this.d.usage.report());
      case 'price': return this.price(route);
      case 'colors': return this.colors(route);
      case 'images': return this.images(route);
      case 'lots': return this.lots(route);
      case 'shipping': return this.shipping(route);
    }
  }

  /**
   * 캐시가 신선하면 그대로, 아니면 새로 읽고, 위쪽이 막히면 오래된 캐시라도 낸다 — 답은 계속 나온다.
   * 같은 키를 동시에 물으면 한 번만 읽는다. cached.body는 원시 Raw이고 답 꼴은 present가 만든다
   */
  private async withCache(key: string, ttl: { ok: number; bad: number }, debug: string, fetchFresh: () => Promise<{ ok: Raw } | { notFound: true }>, present: (raw: Raw) => Promise<Presented<unknown>>): Promise<Reply> {
    const { now } = this.d;
    const cached = this.d.store.peek(key);
    const fresh = (e: Entry) => now() - e.fetchedAt < (e.status === 404 ? ttl.bad : ttl.ok);
    const src = (v: string, e: Entry | null): Record<string, string> => ({
      'x-bl-turn': debug, 'x-bl-turn-source': v, ...(e ? { 'x-bl-turn-cached-at': new Date(e.fetchedAt).toISOString() } : {}),
    });
    const out = async (e: Entry | { status: 200; body: Raw } | { status: 404 }, source: string, at: Entry | null, ms?: number): Promise<Reply | null> => {
      const h = { ...src(source, at), ...(ms !== undefined ? { 'x-bl-turn-ms': String(ms) } : {}) };
      if (e.status === 404) return reply(404, NOT_FOUND_BODY(), h);
      const p = await present((e as { body: Raw }).body);
      if ('ok' in p) return reply(200, { ...meta(200, ''), data: p.ok }, h);
      if ('notFound' in p) return reply(404, NOT_FOUND_BODY(), h);
      return reply(503, meta(503, p.bad), h);
    };

    if (cached && fresh(cached)) return (await out(cached, 'cache', cached))!;
    try {
      const t0 = now();
      let run = this.inflight.get(key);
      if (!run && this.d.breaker.locked()) throw new QuotaError(); // 잠긴 동안은 탭을 열지 않는다 — 기다리면 시간(= 돈)만 버린다
      if (!run) { run = fetchFresh().finally(() => this.inflight.delete(key)); this.inflight.set(key, run); }
      const r = await run;
      const ms = now() - t0;
      if ('notFound' in r) { this.d.store.put(key, 404, r); return reply(404, NOT_FOUND_BODY(), { ...src('upstream', null), 'x-bl-turn-ms': String(ms) }); }
      this.d.store.put(key, 200, r.ok);
      return (await out({ status: 200, body: r.ok }, 'upstream', null, ms))!;
    } catch (e) {
      const quota = e instanceof QuotaError;
      console.error(`[turn] ${key}: ${(e as Error).message}`);
      if (cached) { // 오래된 것도 답은 진짜 — 새로 못 읽으면 그걸로
        const o = await out(cached, 'cache-stale', cached);
        if (o && o.status !== 503) { console.log(`[api] serving STALE ${key}`); return o; }
      }
      return reply(503, meta(503, quota ? '(turn) BrickLink quota lockout (429) — try again shortly' : '(turn) upstream unavailable'),
        quota ? { 'retry-after': String(Math.max(1, Math.ceil(this.d.breaker.remainingMs() / 1000))) } : {});
    }
  }

  // ───────── price ─────────
  private price(r: Extract<Route, { kind: 'price' }>): Promise<Reply> {
    const { cfg, fx } = this.d;
    // 값 꼴: 실제 API처럼 가격은 4자리 문자열, 수량은 숫자
    const body = async (guide: Guide, native: string): Promise<Presented<unknown>> => {
      if (guide.lots > 0 && guide.avg === null) return { bad: '(turn) price page was read without prices' }; // 0.0000으로 속이지 않는다
      if (native !== r.currency && !cfg.fxEnabled) return { bad: `(turn) page currency ${native} != ${r.currency} and FX conversion is off` };
      const conv = async (v: number | null): Promise<number | null> =>
        native === r.currency || v === null ? v : round4(await fx(v, native, r.currency));
      try {
        return {
          ok: {
            avg_price: ((await conv(guide.avg)) ?? 0).toFixed(4),
            qty_avg_price: ((await conv(guide.qtyAvg)) ?? 0).toFixed(4),
            min_price: ((await conv(guide.min)) ?? 0).toFixed(4),
            max_price: ((await conv(guide.max)) ?? 0).toFixed(4),
            unit_quantity: guide.lots,
            total_quantity: guide.qty,
          },
        };
      } catch (e) { return { bad: (e as Error).message }; }
    };
    const key = `price:${r.itemNo}:${r.colorId}:${r.guideType}:${r.cond}`;
    return this.withCache(key, { ok: cfg.priceTtlMs, bad: cfg.notFoundTtlMs }, `price ${r.itemNo} #${r.colorId} ${r.guideType} ${r.cond}`, async () => {
      const { r: page } = await this.d.blmap.withBlNo(r.itemNo, async (no) => { const x = await this.d.scraper.price(no, r.colorId); return 'notFound' in x ? { notFound: true as const } : x; });
      if ('notFound' in page) return page;
      const g = (r.guideType === 'stock' ? page.ok.stock : page.ok.sold)[r.cond === 'N' ? 0 : 1];
      if (!page.ok.currency || !g) return { notFound: true as const }; // 그 색으로는 살 수 없다
      return { ok: { currency: isoCurrency(page.ok.currency), guide: g } };
    }, (raw) => { const x = raw as { currency: string; guide: Guide }; return body(x.guide, x.currency); });
  }

  // ───────── colors / images ─────────
  private colors(r: Extract<Route, { kind: 'colors' }>): Promise<Reply> {
    const { cfg } = this.d;
    return this.withCache(`colors:${r.itemNo}`, { ok: cfg.colorsTtlMs, bad: cfg.notFoundTtlMs }, `colors ${r.itemNo}`, async () => {
      const { r: page } = await this.d.blmap.withBlNo(r.itemNo, (no) => this.d.scraper.colors(no));
      if ('notFound' in page) return page;
      return { ok: [...page.ok].sort((a, b) => b.quantity - a.quantity) }; // 많이 나온 색부터
    }, async (raw) => ({ ok: raw }));
  }

  private images(r: Extract<Route, { kind: 'images' }>): Promise<Reply> {
    const { cfg } = this.d;
    return this.withCache(`img:${r.itemNo}:${r.colorId}`, { ok: cfg.imageTtlMs, bad: cfg.notFoundTtlMs }, `image ${r.itemNo} #${r.colorId}`, async () => {
      const { r: x } = await this.d.blmap.withBlNo(r.itemNo, (no) => this.d.image(no, r.colorId));
      return 'ok' in x ? { ok: x.ok } : x;
    }, async (raw) => ({ ok: { type: 'PART', color_id: r.colorId, thumbnail_url: (raw as { url: string }).url } }));
  }

  // ───────── lots (확장 — 판매자 위치) ─────────
  private lots(r: Extract<Route, { kind: 'lots' }>): Promise<Reply> {
    const { cfg, fx } = this.d;
    // 판매자 통화의 정밀한 값(mInvSalePrice)을 요청 통화로. 환율이 모르는 통화(TWD 등)·못 읽는 기호면 화면 통화의 반올림 값으로 대신하고 price_source: "display"로 알린다
    const conv = async (v: number, from: string): Promise<number> => {
      if (from !== r.currency && !cfg.fxEnabled) throw new Error(`(turn) FX conversion is off (${from} != ${r.currency})`);
      return from === r.currency ? v : fx(v, from, r.currency);
    };
    const present = async (raw: Raw): Promise<Presented<unknown>> => {
      const x = raw as LotsRaw;
      const lots: unknown[] = [];
      try {
        for (const l of x.lots.slice(0, r.take)) {
          let price: number | null = null, source: 'display' | null = null;
          const own = parseMoney(l.price);
          if (own) { try { price = await conv(own.amount, own.code); } catch { /* 환율이 모른다 — 아래 폴백 */ } }
          if (price === null) {
            const disp = parseMoney(l.display);
            if (!disp) return { bad: '(turn) lot price could not be read' };
            price = await conv(disp.amount, disp.code);
            source = 'display';
          }
          lots.push({
            qty: l.qty, unit_price: round4(price).toFixed(4), currency: r.currency,
            store: l.store, ...(l.seller ? { seller: l.seller } : {}), ...(l.lotId ? { lot_id: l.lotId } : {}),
            seller_country_code: l.cc, seller_country: l.country, feedback: l.feedback, condition: l.cond,
            ...(source ? { price_source: source } : {}),
          });
        }
      } catch (e) { return { bad: (e as Error).message }; }
      return { ok: { total_count: x.total, ...(x.blNo ? { bl_item_no: x.blNo } : {}), lots } };
    };
    const key = `lots4:${r.itemNo}:${r.colorId}:${r.cond}:${r.shipTo || '-'}`;
    return this.withCache(key, { ok: cfg.priceTtlMs, bad: cfg.notFoundTtlMs }, `lots ${r.itemNo} #${r.colorId} ${r.cond}${r.shipTo ? ' ' + r.shipTo : ''}`, async () => {
      const { r: x, blNo } = await this.d.blmap.withBlNo(r.itemNo, (no) => this.d.scraper.lots(no, r.colorId, r.cond, r.shipTo || null));
      return 'ok' in x ? { ok: blNo ? { ...x.ok, blNo } : x.ok } : x;
    }, present);
  }

  // ───────── sellers/{판매자}/shipping (확장 — 배송 정책) ─────────
  private shipping(r: Extract<Route, { kind: 'shipping' }>): Promise<Reply> {
    const { cfg } = this.d;
    // 캐시는 해석 전 값(판매자당 하나) — ship_to·currency_code는 낼 때 적용한다. 키의 "shipping1"은 원본 꼴 버전
    return this.withCache(`shipping1:${r.seller.toLowerCase()}`, { ok: cfg.sellerPolicyTtlMs, bad: cfg.notFoundTtlMs }, `shipping ${r.seller}`, async () => {
      const x = await this.d.scraper.shipping(r.seller);
      return 'ok' in x ? { ok: x.ok } : x;
    }, async (raw) => ({ ok: await this.presentShipping(raw as ShippingRaw, r.shipTo || null, r.currency || null) }));
  }

  /** 돈 바꾸기 — 환율을 못 구하면(통화를 ECB가 모르거나 꺼짐) 원래 통화 그대로 */
  private async money(amount: number, from: string, to: string | null): Promise<{ amount: number; currency: string }> {
    if (!to || to === from || !this.d.cfg.fxEnabled) return { amount: round4(amount), currency: from };
    try { return { amount: round4(await this.d.fx(amount, from, to)), currency: to }; }
    catch { return { amount: round4(amount), currency: from }; }
  }

  /** 응답 data — 캐시에는 해석 전 값이 있으므로 ship_to·currency_code는 여기서 적용한다 */
  async presentShipping(raw: ShippingRaw, shipTo: string | null, currency: string | null) {
    const { store, digest } = raw;
    const st = shipsTo(shipTo, digest.shipCountries);
    let quote: (Quote & { [k: string]: unknown }) | null = null;
    if (shipTo && st !== false) {
      const q = parseQuote({ shipTo, sellerCountry: store.countryID, sellerCurrency: store.sellerCurrency, digest });
      quote = { ...q };
      if (q.currency) {
        const from = q.currency;
        let cur = from;
        for (const k of ['base', 'per_100g', 'free_over'] as const) {
          const v = q[k];
          if (v === null) continue;
          const m = await this.money(v, from, currency);
          quote[k] = m.amount; cur = m.currency;
        }
        quote.currency = cur;
      }
    }
    let min_buy: { amount: number; currency: string } | null = null;
    const mb = parseMoney(store.minBuy);
    if (mb && mb.amount > 0) min_buy = await this.money(mb.amount, mb.code, currency);
    return {
      seller: raw.seller, sid: store.sid, ship_to: shipTo, ships_to: st, closed: store.closed,
      methods: digest.methods.map((m) => ({ id: m.id, name: m.name, note: m.note, scope: m.scope })),
      min_buy, quote, raw_text_len: digest.textLen,
      fetched_at: new Date(raw.fetchedAt).toISOString(), source: 'policy.ajax' as const,
    };
  }
}
