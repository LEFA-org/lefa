// 판매자 인지 구매 계획 2단계(S3) 통합 테스트 — lefa_test DB. 가짜 판매자(fake)와, 모사 서버 응답을 흉내 낸 가짜 fetch(bricklink 출처)로:
// 플래그 꺼짐 = 지금과 같음, 진행 단계, 부분 결과(maxGroups · 시간), 하루 호출 한도, 실패 → 추정, 도착국, 소유자만 보는 화면 데이터에 저장본이 안 샌다
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// 이 파일은 모사 서버 모드(판매자 조회 가능)로 돈다 — bricklink.ts가 읽기 전에
vi.hoisted(() => { process.env.BRICKLINK_BASE_URL = 'http://127.0.0.1:4150/api/store/v1'; process.env.BRICKLINK_PACE_MS = '0'; process.env.BRICKLINK_OFFICIAL_BASE = 'http://127.0.0.1:4151/api/store/v1'; /* 부품 무게는 공식 경로 */ });
const viewer = vi.hoisted(() => ({ id: '' }));
vi.mock('@api/lib/auth', () => ({
  getViewer: async () => (viewer.id ? { id: viewer.id, email: 'x', handle: null, displayName: 'x', avatarKey: null, role: 'member' } : null),
  requireViewer: async () => ({ id: viewer.id }),
}));

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('seller-aware plans (job)', () => {
  let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let plans: typeof import('../src/actions/plans'); let run: typeof import('../src/lib/parts/plan'); let job: typeof import('../src/lib/parts/seller-plans-job');
  let bl: typeof import('../src/lib/bricklink'); let market: typeof import('../src/lib/parts/market'); let price: typeof import('../src/lib/parts/part-price'); let fake: typeof import('../src/lib/parts/seller-plans-fake');
  let app: typeof import('../src/server')['default'];
  let me = ''; let listId = ''; let storage = '';
  const stamp = Date.now();
  type Variants = import('../src/lib/parts/seller-plans-job').Variants;
  type SellersRaw = import('../src/lib/parts/seller-plans-job.logic').SellersRaw;
  let logic: typeof import('../src/lib/parts/seller-plans-job.logic');
  const KEYS = { BRICKLINK_CONSUMER_KEY: 'k', BRICKLINK_CONSUMER_SECRET: 's', BRICKLINK_TOKEN: 't', BRICKLINK_TOKEN_SECRET: 'ts' };

  beforeAll(async () => {
    storage = mkdtempSync(join(tmpdir(), 'lefa-sellers-'));
    process.env.STORAGE_DIR = storage;
    mkdirSync(join(storage, 'catalog'), { recursive: true });
    writeFileSync(join(storage, 'catalog/ldraw.json'), JSON.stringify({ builtAt: '', colors: { 0: ['Black', '#000000'], 4: ['Red', '#FF0000'], 71: ['Light Bluish Grey', '#A0A5A9'] },
      parts: { '3001': ['Brick 2 x 4', '3001', null], '3023': ['Plate 1 x 2', '3023', null], '3069b': ['Tile 1 x 2', '3069b', null], '3004': ['Brick 1 x 2', '3004', null], '3010': ['Brick 1 x 4', '3010', null], '3020': ['Plate 2 x 4', '3020', null] } }));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db'));
    plans = await import('../src/actions/plans'); run = await import('../src/lib/parts/plan'); job = await import('../src/lib/parts/seller-plans-job'); logic = await import('../src/lib/parts/seller-plans-job.logic'); bl = await import('../src/lib/bricklink');
    market = await import('../src/lib/parts/market'); price = await import('../src/lib/parts/part-price'); fake = await import('../src/lib/parts/seller-plans-fake');
    market.setFxFetch(async () => Response.json({ amount: 1, base: 'USD', date: '2026-11-30', rates: { KRW: 1300, EUR: 0.9, GBP: 0.8, JPY: 150, CAD: 1.4, AUD: 1.5 } }));
    await db.delete(t.marketFx);
    ({ default: app } = await import('../src/server'));
    const [u] = await db.insert(t.users).values({ email: `sp-${stamp}@t.local`, passwordHash: 'x' }).returning(); me = u!.id; viewer.id = me;
    await db.insert(t.profiles).values({ userId: me, displayName: 'Planner' });
    // 사려는 것: 여섯 가지 부품 (3001 · 3004 · 3010 · 3020 · 3023 · 3069b), 빨강 — 내 부품 없음, 모델 없음 (가시성 없이 전부 보이는 자리)
    const [l] = await db.insert(t.wantedLists).values({ ownerId: me, name: 'Sellers', basis: 'average' }).returning(); listId = l!.id;
    await db.insert(t.wantedLines).values(['3001', '3004', '3010', '3020', '3023', '3069b'].map((part, i) => ({ listId, part, color: 4, qty: 20 + i * 10 })));
  });
  afterAll(() => {
    for (const k of ['MARKET_PROVIDER', 'MARKET_DAILY_BUDGET', 'SELLER_PLANS', ...Object.keys(KEYS)]) delete process.env[k];
    bl.setBricklinkFetch(null); market.setFxFetch(null);
  });
  beforeEach(async () => { process.env.MARKET_PROVIDER = 'fake'; delete process.env.SELLER_PLANS; delete process.env.MARKET_DAILY_BUDGET; for (const k of Object.keys(KEYS)) delete process.env[k]; bl.setBricklinkFetch(null); price.clearLotsCache(); job.clearShipCache(); job.clearWeightCache(); return (await import('../src/lib/limits')).resetLimits('seller-plans:'); });

  const planOf = async (id: string) => (await db.select().from(t.wantedPlans).where(o.eq(t.wantedPlans.id, id)))[0]!;
  const sellerJobs = async (planId: string) => db.select().from(t.jobs).where(o.and(o.eq(t.jobs.kind, 'wanted_optimize_sellers'), o.sql`${t.jobs.payload}->>'planId' = ${planId}`));
  /** 계획 A를 만든다 (워커 대신 직접). 플래그를 켠 채면 2단계 작업이 큐에 들어간다 */
  const mk = async (currency = 'KRW') => {
    const r = await plans.startPlan(listId, undefined, currency); expect(r?.ok).toBe(true);
    await db.update(t.jobs).set({ status: 'done' }).where(o.sql`${t.jobs.payload}->>'planId' = ${r!.planId!}`);
    await run.runPlan(r!.planId!);
    return r!.planId!;
  };
  const variantsOf = async (id: string) => (await planOf(id)).plan as { variants?: Variants };
  const runJob = async (id: string, opts?: Parameters<typeof job.runSellerPlans>[1]) => { process.env.SELLER_PLANS = '1'; await job.runSellerPlans(id, opts); return (await variantsOf(id)).variants!; };

  /** 모사 서버 응답 흉내: lot은 가짜 판매자에서, 배송은 가짜 배송 조건에서. 호출을 센다 */
  const mimic = (o2: { lotsFail?: boolean; weightFail?: boolean; weightNone?: boolean; negQuote?: boolean } = {}) => {
    const seen = { lots: 0, shipping: 0, weights: 0 };
    const ok = (data: unknown) => new Response(JSON.stringify({ meta: { code: 200, message: 'ok', description: '' }, data }), { headers: { 'content-type': 'application/json' } });
    const err = (code: number) => new Response(JSON.stringify({ meta: { code, message: 'x', description: 'x' } }), { status: code, headers: { 'content-type': 'application/json' } });
    bl.setBricklinkFetch((async (u: string) => {
      const x = new URL(u);
      const lots = /\/items\/PART\/([^/]+)\/lots$/.exec(x.pathname);
      if (lots) {
        seen.lots++; if (o2.lotsFail) return err(500);
        const r = fake.fakeSellerLots(decodeURIComponent(lots[1]!), Number(x.searchParams.get('color_id')), x.searchParams.get('new_or_used') as 'N' | 'U', x.searchParams.get('currency_code') as 'KRW', Number(x.searchParams.get('limit')));
        if (!r) return err(404);
        return ok({ total_count: r.total, lots: r.lots.map((l) => ({ qty: l.qty, unit_price: String(l.unit), store: l.store, seller: l.seller, lot_id: l.lot, seller_country_code: l.countryCode, seller_country: l.country, feedback: l.feedback })) });
      }
      const wt = /\/items\/PART\/([^/]+)$/.exec(x.pathname);
      if (wt) {
        seen.weights++; if (o2.weightFail) return err(500);
        const w = fake.fakeWeightG(decodeURIComponent(wt[1]!));
        return o2.weightNone ? err(404) : ok({ no: wt[1], weight: w === null ? '0.00' : w.toFixed(2) }); // 공식 API는 모르면 0
      }
      const sh = /\/sellers\/([^/]+)\/shipping$/.exec(x.pathname);
      if (sh) {
        seen.shipping++;
        try {
          let i = fake.fakeShipInfo(decodeURIComponent(sh[1]!), x.searchParams.get('ship_to')!);
          if (o2.negQuote && i.quote) i = { ...i, quote: { ...i.quote, kind: 'formula', base: -50, per100g: -5, maxG: 100000, currency: 'USD' } } as typeof i;
          return ok({ seller: i.seller, ships_to: i.shipsTo, closed: i.closed, min_buy: i.minBuy, quote: i.quote && { kind: i.quote.kind, base: i.quote.base, per_100g: i.quote.per100g, max_g: i.quote.maxG, free_over: i.quote.freeOver, currency: i.quote.currency, confidence: i.quote.confidence }, fetched_at: i.fetchedAt });
        } catch { return err(500); }
      }
      return err(404);
    }) as never);
    return seen;
  };
  const asBricklink = () => { process.env.MARKET_PROVIDER = 'bricklink'; Object.assign(process.env, KEYS); };

  it('flag off: the plan is exactly as before — no second-stage job, nothing stored', async () => {
    const id = await mk();
    const p = await planOf(id);
    expect(p.status).toBe('ready');
    expect(await sellerJobs(id)).toEqual([]);
    expect((p.plan as { variants?: unknown }).variants).toBeUndefined();
    expect((p.market as { sellers?: unknown }).sellers).toBeUndefined();
    // 꺼져 있으면 작업이 와도 아무것도 하지 않는다
    await job.runSellerPlans(id);
    expect((await variantsOf(id)).variants).toBeUndefined();
  });

  it('flag on + fake sellers: plan A is ready first, the job is queued, then three plans are stored with progress phases', async () => {
    process.env.SELLER_PLANS = '1';
    const id = await mk();
    const before = await planOf(id);
    expect(before.status).toBe('ready');
    const [queued] = await sellerJobs(id); expect(queued).toMatchObject({ status: 'queued' });
    const phases: string[] = [];
    const v = await runJob(id, { onProgress: (p) => { if (phases.at(-1) !== p.phase) phases.push(p.phase); } });
    expect(phases).toEqual(['sellers', 'shipping', 'solve']);
    expect(v).toMatchObject({ v: 1, state: 'ready', dest: 'KR', currency: 'KRW', coverage: { groups: 6, of: 6 }, rest: { groups: 0, parts: 0 } });
    expect(v.calls).toMatchObject({ limited: false, timedOut: false, failed: 0 });
    expect(v.calls!.lots).toBe(6); // 그룹마다 한 번 (상태 N)
    const r = v.result!;
    expect(r.cheapest.landed.sellers).toBeGreaterThan(r.fewest.landed.sellers);
    expect(r.cheapest.landed.parts).toBeLessThanOrEqual(r.fewest.landed.parts);
    expect(r.balanced.landed.total).toBeLessThanOrEqual(Math.min(r.cheapest.landed.total, r.fewest.landed.total));
    expect(r.cheapest.assignment.takes.some((x) => x.seller === 'au_outback_bricks')).toBe(false); // 한국으로 안 보낸다 (배송 조회가 가렸다)
    expect(r.cheapest.assignment.short).toEqual([]);
    expect(r.balanced.landed.taxNote).toBe('estimated'); // 도착국 KR: 세금은 참고용 추정
    expect(r.balanced.landed.shipEstimated).toBeGreaterThan(0); // 무게를 모르니 공식 견적을 못 쓴다
    // 계획 A(본문)는 그대로, 진행은 비워짐, 원자료가 저장됨
    const after = await planOf(id);
    const { variants: _v, ...planBody } = after.plan as { variants?: unknown };
    expect(planBody).toEqual(before.plan);
    expect(after.status).toBe('ready'); expect(after.progress).toBeNull();
    expect(after.updatedAt).toEqual(before.updatedAt);
    const raw = (after.market as { sellers?: SellersRaw }).sellers!;
    expect(raw).toMatchObject({ v: 2, currency: 'KRW', dests: ['KR', 'US'] }); expect(raw).not.toHaveProperty('dest'); // 원자료는 배송지에 의존하지 않는다
    expect(raw.groups).toHaveLength(6); expect(raw.sellers.length).toBeGreaterThanOrEqual(8);
    expect(raw.sellers.filter((s) => Object.keys(s.ships).length).length).toBeLessThanOrEqual(40);
    // KR · US 둘 다 배송 조건이 저장돼 있고, 한국으로 안 보내는 판매자는 KR에서만 shipsTo false
    const au = raw.sellers.find((s) => s.seller === 'au_outback_bricks');
    if (au) expect([au.ships.KR?.shipsTo, au.ships.US?.shipsTo]).toEqual([false, true]);
    // 배송지를 바꿔 같은 원자료로 다시 풀 수 있다 (순수 함수): 같은 배송지면 저장본과 같고, 미국이면 세금 표기가 달라진다
    const groups = logic.groupsOfPlan(after.plan as never).map((g) => g.group);
    expect(logic.solveFromRaw(raw, groups, 'KR')).toEqual(r);
    const us = logic.solveFromRaw(raw, groups, 'US');
    expect(us.balanced.landed.taxNote).toBe('estimated_origin'); expect(us.cheapest.assignment.takes.length).toBeGreaterThan(0);
    expect(logic.solveFromRaw(raw, groups, 'JP').balanced.landed.shipEstimated).toBe(logic.solveFromRaw(raw, groups, 'JP').balanced.landed.sellers); // 조건을 모르는 나라: 전부 추정
    expect(logic.solveFromRaw(raw, groups, 'US')).toEqual(logic.solveFromRaw(raw, groups, 'us'));
    // 같은 입력이면 같은 결과 (결정적)
    expect((await runJob(id)).result).toEqual(r);
  });

  it('a failing shipping lookup falls back to the estimate and does not make the plan partial', async () => {
    const id = await mk();
    const v = await runJob(id);
    expect(v.calls!.shipFailed).toBeGreaterThanOrEqual(1); // hk_harbor_bricks
    expect(v.state).toBe('ready');
    const raw = ((await planOf(id)).market as { sellers: SellersRaw }).sellers;
    const hk = raw.sellers.find((x) => x.seller === 'hk_harbor_bricks')!;
    expect(hk.ships).toEqual({ KR: null, US: null }); // 못 읽었다 — 풀이기는 추정으로
    for (const p of Object.values(v.result!)) for (const s of p.perSeller.filter((x) => x.seller === 'hk_harbor_bricks')) expect(s.shipBasis).toBe('estimated');
  });

  it('partial result: only the costliest maxGroups groups get sellers, the rest are "unreached" and counted', async () => {
    const id = await mk();
    const v = await runJob(id, { limits: { maxGroups: 2 } });
    expect(v.state).toBe('partial');
    expect(v.coverage).toMatchObject({ groups: 2, of: 6 });
    expect(v.rest!.groups).toBe(4); expect(v.rest!.parts).toBeGreaterThan(0);
    expect(v.calls!.lots).toBe(2);
    const short = v.result!.balanced.assignment.short;
    expect(short.filter((s) => s.why === 'unreached')).toHaveLength(4);
    expect(v.result!.balanced.assignment.takes.length).toBeGreaterThan(0);
  });

  it('time limit: stops asking, solves with what it has, and says so', async () => {
    const id = await mk();
    const v = await runJob(id, { limits: { jobMaxMs: -1 } });
    expect(v).toMatchObject({ state: 'partial', calls: { timedOut: true, lots: 0 }, coverage: { groups: 0, of: 6 } });
    expect(v.result!.cheapest.assignment.short).toHaveLength(6);
    expect((await planOf(id)).status).toBe('ready'); // 계획 A는 멀쩡하다
  });

  it('an unknown destination (USD plan, no profile country): lookups still cover KR and US (the data does not depend on the destination); tax is "not included"', async () => {
    const id = await mk('USD');
    const v = await runJob(id);
    expect(v).toMatchObject({ dest: null, state: 'ready' }); expect(v.calls!.shipping).toBeGreaterThan(0);
    expect(v.result!.balanced.landed).toMatchObject({ tax: null, taxNote: 'not_included' });
    // 프로필의 나라가 있으면 그 나라 (미국: 판매자 국가별 추가 관세율로 추정 — 원산지는 판매자 국가로 어림)
    await db.update(t.profiles).set({ country: 'us' }).where(o.eq(t.profiles.userId, me));
    try { expect(await runJob(id)).toMatchObject({ dest: 'US', result: { balanced: { landed: { taxNote: 'estimated_origin' } } } }); }
    finally { await db.update(t.profiles).set({ country: null }).where(o.eq(t.profiles.userId, me)); }
  });

  it('bricklink source: lots and shipping come through the real client; official catalog weights turn formula quotes into actual', async () => {
    const id = await mk();
    asBricklink(); const seen = mimic();
    const v = await runJob(id);
    expect(v.state).toBe('ready');
    expect(seen.lots).toBe(6); expect(seen.shipping).toBeGreaterThanOrEqual(16); // 판매자 × (KR · US)
    expect(seen.weights).toBe(6); // 품목마다 한 번
    expect(v.calls).toMatchObject({ weights: expect.any(Number), weightsMissing: expect.any(Number) });
    expect(v.calls!.weights! + v.calls!.weightsMissing!).toBe(6);
    const raw = ((await planOf(id)).market as { sellers: SellersRaw }).sellers;
    expect(Object.keys(raw.weights ?? {}).length).toBe(v.calls!.weights);
    for (const [item, w] of Object.entries(raw.weights ?? {})) expect(w).toBe(fake.fakeWeightG(item));
    const bases = Object.values(v.result!).flatMap((p) => p.perSeller.map((s) => s.shipBasis));
    expect(bases).toContain('actual'); expect(bases).toContain('estimated');
    // 같은 판매자 · 부품 · 무게를 안에서 다시 물으면 밖에 묻지 않는다 (캐시)
    const before = { ...seen };
    await runJob(id);
    expect(seen.lots).toBe(before.lots); expect(seen.weights).toBe(before.weights);
    expect(seen.shipping - before.shipping).toBeLessThanOrEqual(2); // 못 읽은 판매자(hk, KR · US)만 다시 묻는다 — 실패는 캐시하지 않는다
  });

  it('weights: absent catalog weights (0 / 404) and failing lookups mean estimated shipping, never a partial plan', async () => {
    const id = await mk();
    asBricklink(); const seen = mimic({ weightNone: true });
    const v = await runJob(id);
    expect(v.state).toBe('ready'); expect(seen.weights).toBe(6);
    expect(v.calls).toMatchObject({ weights: 0, weightsMissing: 6 });
    expect(((await planOf(id)).market as { sellers: SellersRaw }).sellers.weights).toEqual({});
    expect(Object.values(v.result!).flatMap((p) => p.perSeller.map((s) => s.shipBasis))).not.toContain('actual'); // 무게가 없으면 견적 공식을 못 쓴다
    job.clearWeightCache(); mimic({ weightFail: true });
    const f = await runJob(id);
    expect(f.state).toBe('ready'); expect(f.calls).toMatchObject({ weights: 0, weightsMissing: 6 });
  });

  it('weights: spend the same daily call budget, and failed calls are given back', async () => {
    const id = await mk();
    const calls: number[] = [];
    for (const fail of [true, false]) {
      asBricklink(); job.clearWeightCache(); job.clearShipCache(); price.clearLotsCache(); await db.delete(t.marketCalls);
      const seen = mimic({ weightFail: fail });
      await runJob(id);
      expect(seen.weights).toBe(6);
      calls.push((await db.select().from(t.marketCalls))[0]!.calls);
    }
    expect(calls[1]! - calls[0]!).toBe(6); // 성공한 무게 호출 6번만 셈에 남는다 (실패한 6번은 거뒀다)
  });

  it('fake source: weights come without any call (some items have none)', async () => {
    const id = await mk();
    const v = await runJob(id);
    const raw = ((await planOf(id)).market as { sellers: SellersRaw }).sellers;
    expect(Object.keys(raw.weights ?? {}).length).toBe(v.calls!.weights); expect(v.calls!.weights! + v.calls!.weightsMissing!).toBe(6);
  });

  it('per-user hourly limit is counted when the job is first queued, not when it runs: retries do not count again; past the limit nothing is queued and the state is limit', async () => {
    const { resetLimits } = await import('../src/lib/limits');
    const [n] = (await import('../src/lib/parts/seller-plans-config')).SELLER_PLANS_LIMITS.askLimit;
    await resetLimits(`seller-plans:${me}`);
    try {
      // 작업을 몇 번 다시 돌려도(재시도) 한도에 걸리지 않는다
      const id = await mk();
      for (let i = 0; i < n + 3; i++) expect((await runJob(id)).state).not.toBe('limit');
      await resetLimits(`seller-plans:${me}`);
      process.env.SELLER_PLANS = '1';
      const done = async (planId: string) => db.update(t.jobs).set({ status: 'done' }).where(o.sql`${t.jobs.payload}->>'planId' = ${planId}`);
      for (let i = 0; i < n; i++) { const r = await plans.startPlan(listId, undefined, 'KRW'); await done(r!.planId!); await run.runPlan(r!.planId!); await done(r!.planId!); expect((await planOf(r!.planId!)).plan).not.toHaveProperty('variants.state', 'limit'); }
      const r = await plans.startPlan(listId, undefined, 'KRW'); await done(r!.planId!); await run.runPlan(r!.planId!);
      expect(await sellerJobs(r!.planId!)).toEqual([]); // 큐에 넣지 않았다
      expect(((await planOf(r!.planId!)).plan as { variants: Variants }).variants).toMatchObject({ state: 'limit' });
      expect((await planOf(r!.planId!)).status).toBe('ready'); // 계획 A는 멀쩡하다
      asBricklink(); const seen = mimic();
      await job.runSellerPlans(r!.planId!); // 어쩌다 작업이 와도 이 파일은 한도를 다시 세지 않는다 (풀이는 정상)
      expect(seen.lots).toBeGreaterThan(0);
    } finally { await resetLimits(`seller-plans:${me}`); }
  });

  it('the same plan never has two seller jobs queued (a queued or running one makes the second enqueue a no-op)', async () => {
    process.env.SELLER_PLANS = '1';
    const id = await mk();
    expect((await sellerJobs(id)).filter((j) => j.status === 'queued')).toHaveLength(1);
    expect(await run.queueSellerPlans(id, me)).toBe('pending');
    await run.runPlan(id); // 같은 계획을 다시 만들어도 (워커 재시도) 두 번째가 들어가지 않는다
    expect((await sellerJobs(id)).filter((j) => ['queued', 'running'].includes(j.status))).toHaveLength(1);
    await db.update(t.jobs).set({ status: 'running' }).where(o.sql`${t.jobs.payload}->>'planId' = ${id}`);
    expect(await run.queueSellerPlans(id, me)).toBe('pending');
    await db.update(t.jobs).set({ status: 'done' }).where(o.sql`${t.jobs.payload}->>'planId' = ${id}`);
    expect(await run.queueSellerPlans(id, me)).toBe('queued'); // 끝난 뒤에는 다시 넣을 수 있다
  });

  it('a seller quote with negative or broken numbers is never trusted: quote becomes unknown → estimated shipping, never a negative cost', async () => {
    const id = await mk();
    asBricklink(); mimic({ negQuote: true });
    const v = await runJob(id);
    expect(v.state).toBe('ready');
    const raw = ((await planOf(id)).market as { sellers: SellersRaw }).sellers;
    const quotes = raw.sellers.flatMap((s) => Object.values(s.ships)).flatMap((x) => (x?.quote ? [x.quote] : []));
    expect(quotes.length).toBeGreaterThan(0);
    expect(quotes.every((q) => q.kind === 'unknown' && q.base === null && q.per100g === null)).toBe(true); // bricklink.ts에서 걸러진다
    for (const p of Object.values(v.result!)) { expect(p.landed.ship).toBeGreaterThan(0); for (const s of p.perSeller) { expect(s.ship).toBeGreaterThanOrEqual(0); expect(s.shipBasis).toBe('estimated'); } }
  });

  it('verification: sellers used by the result are asked for the destination and the ones that do not ship are dropped and re-solved (per destination, stored in the ships map)', async () => {
    const id = await mk();
    // 확인 단계가 없으면(rounds 0, 후보 2곳만 조회): KR 계획 A가 한국으로 안 보내는 판매자를 쓴다 — 고쳐야 할 문제
    const before = await runJob(id, { limits: { shipVerifyRounds: 0, maxShipQuotes: 2 } });
    expect(before.result!.cheapest.perSeller.map((x) => x.seller)).toContain('au_outback_bricks');
    expect(before.coverage!.shipsUnchecked).toBeGreaterThan(0);
    // 확인 단계: 쓰인 판매자의 KR 조건을 물어 au_outback_bricks를 빼고 다시 푼다
    const v = await runJob(id, { limits: { maxShipQuotes: 2 } });
    for (const p of Object.values(v.result!)) expect(p.perSeller.map((x) => x.seller)).not.toContain('au_outback_bricks'); // KR로 안 보내는 판매자는 KR 계획에 없다
    const raw = ((await planOf(id)).market as { sellers: SellersRaw }).sellers;
    const by = new Map(raw.sellers.map((x) => [x.seller, x] as const));
    expect(by.get('au_outback_bricks')!.ships.KR).toMatchObject({ shipsTo: false });
    for (const p of Object.values(v.result!)) for (const x of p.perSeller) if (x.seller !== 'hk_harbor_bricks') expect(by.get(x.seller)!.ships.KR, x.seller).toMatchObject({ shipsTo: true });
    // 조회에 실패한 판매자(hk)는 추정으로 남고 "확인 못 함"으로 센다 (null = 물었는데 못 읽었다)
    expect(by.get('hk_harbor_bricks')!.ships.KR).toBeNull();
    expect(v.coverage!.shipsUnchecked).toBe(1);
    expect(Object.values(v.result!).flatMap((p) => p.perSeller).filter((x) => x.seller === 'hk_harbor_bricks').every((x) => x.shipBasis === 'estimated')).toBe(true);
    // 원자료는 배송지 독립: US 조건은 US 확인에서 따로 채워진다 (같은 raw 안의 ships.US)
    const us = logic.solveFromRaw(((await planOf(id)).market as { sellers: SellersRaw }).sellers, logic.groupsOfPlan((await planOf(id)).plan as never).map((g) => g.group), 'US');
    for (const x of us.cheapest.perSeller) if (x.seller !== 'hk_harbor_bricks') expect(by.get(x.seller)!.ships.US, x.seller).not.toBeUndefined();
    // B와 C가 같은 계획일 때 표시한다 (여기서는 둘 다 hk 하나)
    expect(v.balancedSameAsFewest).toBe(true);
  });

  it('verification respects the call budget and the round limit: what could not be asked stays unchecked, nothing throws', async () => {
    const id = await mk();
    const v = await runJob(id, { limits: { maxShipQuotes: 0, shipVerifyRounds: 1, finalShipQuotes: 2 } });
    expect(v.state).toBeDefined(); expect(v.coverage!.shipsUnchecked).toBeGreaterThan(0); // 한 번에 2곳만 확인, 1회만 반복
    expect(v.result).toBeDefined();
  });

  it('daily call budget: stops asking when it runs out, counts what it asked, and the plan is partial', async () => {
    const id = await mk();
    asBricklink(); process.env.MARKET_DAILY_BUDGET = '4'; const seen = mimic();
    await db.delete(t.marketCalls);
    const v = await runJob(id);
    expect(v.state).toBe('partial');
    expect(v.calls!.limited).toBe(true);
    expect(seen.lots + seen.shipping).toBeLessThanOrEqual(4);
    const [c] = await db.select().from(t.marketCalls); expect(c!.calls).toBeLessThanOrEqual(4);
    expect(v.result).toBeDefined(); // 받은 만큼으로 푼다
  });

  it('failed lookups give the call back to the budget and leave the groups unreached', async () => {
    const id = await mk();
    asBricklink(); const seen = mimic({ lotsFail: true });
    await db.delete(t.marketCalls);
    const v = await runJob(id);
    expect(seen.lots).toBe(6);
    expect(v).toMatchObject({ state: 'partial', calls: { failed: 6, lots: 0 }, coverage: { groups: 0, of: 6 } });
    const [c] = await db.select().from(t.marketCalls); expect(c?.calls ?? 0).toBe(0);
  });

  it('production-like sources (no seller lookup) store "off"; and a missing source does too', async () => {
    const id = await mk();
    process.env.MARKET_PROVIDER = 'none';
    expect(await runJob(id)).toMatchObject({ state: 'off' });
    expect((await planOf(id)).progress).toBeNull();
  });

  it('only the owner sees the plan screen; the stored seller data never goes to the screen', async () => {
    process.env.SELLER_PLANS = '1';
    const id = await mk(); await runJob(id);
    const wire = await import('../src/wire');
    const ld = async () => wire.decode<{ notFound?: boolean; data?: { plan: { id: string; plan: { lines: unknown[]; variants?: unknown } | null; market: { sellers?: unknown } | null } } }>(await (await app.request(`/api/load/wanted-plan?${new URLSearchParams({ __p: JSON.stringify({ id: listId }), __path: `/library/wanted/${listId}/plan` })}`)).text());
    const d = (await ld()).data!;
    expect(d.plan.id).toBe(id);
    expect(d.plan.plan!.lines.length).toBeGreaterThan(0);
    expect(d.plan.plan).not.toHaveProperty('variants');
    expect(d.plan.market!.sellers).toBeUndefined();
    expect((await planOf(id)).market).toHaveProperty('sellers'); // 저장은 돼 있다
    viewer.id = (await db.insert(t.users).values({ email: `sp-other-${stamp}@t.local`, passwordHash: 'x' }).returning())[0]!.id;
    try { expect(await ld()).toMatchObject({ notFound: true }); expect(await plans.startPlan(listId)).toEqual({ error: 'That list is gone.' }); }
    finally { viewer.id = me; }
  });
});
