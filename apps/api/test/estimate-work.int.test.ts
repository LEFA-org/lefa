// 작품 예상 비용 계산하기 (D32, lefa_test DB, 실제 웹 경로): 주인만(남은 404), 지금 버전만, 시세를 물어 캐시에 넣고 예상 비용을 채운다,
// 새것은 다시 묻지 않고, 작품마다 속도 제한, BrickLink 하루 한도가 끝나면 묻지 않고 전에 저장한 시세 그대로, 도중에 또 누르면 한 번만 묻는다
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('estimate work cost', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let bl: typeof import('../src/lib/bricklink'); let limits: typeof import('../src/lib/limits');
  type Who = { id: string; cookie: string };
  const stamp = Date.now(); const who = {} as Record<'maker' | 'visitor', Who>;
  let storage = ''; let project = ''; let v1 = '';
  const M = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const COLORS = [{ code: 4, name: 'Red', rgb: '#C91A09' }, { code: 71, name: 'Light Bluish Grey', rgb: '#A0A5A9' }, { code: 16, name: 'Main Colour', rgb: '#FFFF80' }, { code: 15, name: 'White', rgb: '#FFFFFF' }, { code: 14, name: 'Yellow', rgb: '#F2CD37' }];
  // 맞음(3001 빨강) · 이름이 바뀐 부품(3648) · 색을 모름(3023 본색, BrickLink 색 없음) · LDraw에 없음(custom-04) · BrickLink 번호 없음(3039p01)
  const V1: [string, string, number, number][] = [['3001', 'Brick 2 x 4', 4, 6], ['3648', 'Technic Gear 24 Tooth', 71, 4], ['3023', 'Plate 1 x 2', 16, 2], ['custom-04', 'Printed Tile 2 x 2 (custom)', 15, 2], ['3039p01', 'Slope 45 2 x 2 printed', 14, 3]];
  const model = (lines: typeof V1) => { let n = 0; return { parts: lines.map(([designation, name]) => ({ designation, name })), colors: COLORS, instances: lines.flatMap(([, , color, count], i) => Array.from({ length: count }, () => ({ id: String(++n), part: i, color, transform: M }))) }; };
  const web = (path: string, as: Who | null, init: RequestInit = {}) => { const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`); return app.request(`http://lefa.local${path}`, { ...init, headers }); };
  const rpcRaw = async (fn: string, args: unknown[], as: Who | null) => { const r = await web(`/api/rpc/part-checks/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } }); return { status: r.status, body: wire.decode<{ data?: any; notFound?: boolean }>(await r.text()) }; }; // eslint-disable-line @typescript-eslint/no-explicit-any
  // 이 파일의 시세 조회 · 캐시 · 속도 제한 시험은 평균 기준의 숫자로 쓰여 있어 평균을 분명히 넘긴다 (기본 기준은 수량 기준 부품가 — 아래 "price basis" 시험)
  const estimate = (as: Who | null = who.maker, rev = v1) => rpcRaw('estimateWorkCost', [project, rev, 'average'], as);
  const load = async (basis?: string) => wire.decode<{ data: any }>(await (await web(`/api/load/studio-project?${new URLSearchParams({ __p: JSON.stringify({ id: project }), __path: `/studio/projects/${project}`, ...(basis ? { basis } : {}) })}`, who.maker)).text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
  const editor = (basis = 'average') => load(basis); // 기준을 안 넘기면 평균 (아래 "price basis" 시험만 load()로 기본 기준을 본다)
  const asked: string[] = []; let delay = 0;
  const bricklink = (stock: (item: string) => number) => bl.setBricklinkFetch(async (input) => {
    const u = new URL(String(input)); const item = decodeURIComponent(u.pathname.split('/PART/')[1]!.split('/')[0]!); asked.push(`${item}:${u.searchParams.get('color_id')}`);
    if (delay) await new Promise((r) => setTimeout(r, delay));
    const qty = stock(item);
    // 3001은 싼 lot 목록(10개 × 0.10, 20개 × 0.20)을 같이 준다. 3039p01은 목록도 최저가도 없다 (공식 주소만 있어 /lots도 없다)
    return Response.json({ meta: { code: 200, message: 'OK' }, data: { qty_avg_price: '0.2500', min_price: item === '3039p01' ? '0.0000' : '0.1000', unit_quantity: Math.ceil(qty / 40), total_quantity: qty,
      ...(item === '3001' ? { price_detail: [{ quantity: 20, unit_price: '0.2000' }, { quantity: 10, unit_price: '0.1000' }] } : {}) } });
  });
  const reset = async () => { asked.length = 0; await limits.resetLimits('estimate:'); await db.delete(t.marketCalls); await db.delete(t.marketQuotes); await db.delete(t.marketColors); };
  const age = (ms: number) => db.update(t.marketQuotes).set({ fetchedAt: new Date(Date.now() - ms) });
  const calls = async () => (await db.select().from(t.marketCalls).where(o.eq(t.marketCalls.source, 'bricklink')))[0]?.calls ?? 0;

  beforeAll(async () => {
    storage = mkdtempSync(join(tmpdir(), 'lefa-est-')); process.env.STORAGE_DIR = storage;
    process.env.MARKET_PROVIDER = 'bricklink'; process.env.MARKET_DAILY_BUDGET = '100';
    Object.assign(process.env, { BRICKLINK_CONSUMER_KEY: 'ck', BRICKLINK_CONSUMER_SECRET: 'cs', BRICKLINK_TOKEN: 'tk', BRICKLINK_TOKEN_SECRET: 'ts' });
    mkdirSync(join(storage, 'catalog'), { recursive: true });
    writeFileSync(join(storage, 'catalog/ldraw.json'), JSON.stringify({ builtAt: '',
      colors: { 0: ['Black', '#000000'], 4: ['Red', '#C91A09'], 14: ['Yellow', '#F2CD37'], 15: ['White', '#FFFFFF'], 16: ['Main Colour', '#FFFF80'], 24: ['Edge Colour', '#7F7F7F'], 71: ['Light Bluish Grey', '#A0A5A9'] },
      parts: { '3001': ['Brick 2 x 4', '3001', null], '3648': ['~Moved to 3648b', null, '3648b'], '3648b': ['Technic Gear 24 Tooth', '3648b', null], '3023': ['Plate 1 x 2', '3023', null], '3039p01': ['Slope 45 2 x 2 printed', null, null] } }));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default; wire = await import('../src/wire');
    bl = await import('../src/lib/bricklink'); limits = await import('../src/lib/limits');
    (await import('../src/lib/parts/market')).setFxFetch(async () => Response.json({ amount: 1, base: 'USD', date: '2026-12-19', rates: { KRW: 1300, EUR: 0.9, GBP: 0.8, JPY: 150, CAD: 1.4, AUD: 1.5 } }));
    for (const name of ['maker', 'visitor'] as const) {
      const [u] = await db.insert(t.users).values({ email: `est-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: name, handle: `est-${name}-${stamp}` });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const [p] = await db.insert(t.projects).values({ ownerId: who.maker.id, slug: `est-${stamp}`, title: 'Estimate me', permissions: t.DEFAULT_PERMISSIONS, status: 'published', publishedAt: new Date() }).returning();
    project = p!.id;
    const key = `packages/${project}/v1`; mkdirSync(join(storage, key), { recursive: true }); writeFileSync(join(storage, key, 'parts.json'), JSON.stringify(model(V1)));
    const [rv] = await db.insert(t.revisions).values({ projectId: project, number: 1, source: 'litor', sourceFileKey: 'x', sourceFileName: 'm.litor', status: 'ready', packageKey: key, partCount: 1, publishedAt: new Date() }).returning();
    v1 = rv!.id; await db.update(t.projects).set({ currentRevisionId: v1 }).where(o.eq(t.projects.id, project));
  });
  afterAll(async () => { bl?.setBricklinkFetch(null); for (const k of ['MARKET_PROVIDER', 'MARKET_DAILY_BUDGET', 'BRICKLINK_CONSUMER_KEY', 'BRICKLINK_CONSUMER_SECRET', 'BRICKLINK_TOKEN', 'BRICKLINK_TOKEN_SECRET']) delete process.env[k]; await limits?.resetLimits('estimate:'); });

  it('only the owner can calculate; others get 404, a logged-out person is asked to log in, and only the current version counts', async () => {
    await reset(); bricklink(() => 5000);
    expect((await estimate(who.visitor)).body.notFound).toBe(true);
    expect((await rpcRaw('estimateWorkCost', ['not-a-uuid', v1], who.maker)).body.notFound).toBe(true);
    expect((await estimate(null)).body.data).toEqual({ error: 'Log in first.' });
    expect((await estimate(who.maker, '00000000-0000-4000-8000-000000000000')).body.data).toEqual({ error: 'This version isn’t the current one. Reload the page.' });
    expect(asked).toEqual([]); expect(await calls()).toBe(0);
  });

  it('asks BrickLink only for lines it can look up, fills the estimate, and returns the counts', async () => {
    await reset(); bricklink((item) => (item === '3648' ? 0 : 5000)); // 3648은 파는 곳이 없다
    const before = (await editor()).parts.estimate;
    expect([before.total, before.priced, before.unknown]).toEqual([null, 0, 5]);
    // 아직 계산 전: 모든 줄이 "시세를 못 봄" — 0이 아니라 null
    const lineOf = (d: any, part: string) => d.parts.lines.find((l: any) => l.part === part); // eslint-disable-line @typescript-eslint/no-explicit-any
    const d0 = await editor();
    expect(d0.parts.lines.map((l: any) => l.price)).toEqual(d0.parts.lines.map((l: any) => ({ state: 'unknown', unit: null, subtotal: null, pricedQty: 0, unpricedQty: l.qty, missing: { out_of_stock: 0, detail_unconfirmed: 0, needs_mapping: l.blColor === null || l.part === 'custom-04' ? l.qty : 0, not_looked_up: l.blColor === null || l.part === 'custom-04' ? 0 : l.qty }, cond: 'new', basisFell: false, usedFell: false, short: null, alt: { new: null, used: null }, altFull: { new: false, used: false }, hard: null, supply: null, lots: null, at: null, referenceMin: null, detailRetryable: false }))); // eslint-disable-line @typescript-eslint/no-explicit-any
    const r = (await estimate()).body.data;
    // 색을 모르는 줄(3023) · LDraw에 없는 줄(custom-04)은 묻지 않는다
    expect(asked.sort()).toEqual(['3001:5', '3039p01:3', '3648:86']);
    expect(r).toMatchObject({ ok: true, message: 'Prices updated.', counts: { priced: 2, unpriced: 3, hard: 1, asked: 3, left: 0, confirmed: 2, total: 5, remaining: 0 } });
    expect(r.inputHash).toMatch(/^[0-9a-f]{64}$/); expect(r.retryAt).toBeUndefined();
    expect(await calls()).toBe(3);
    const after = (await editor()).parts.estimate;
    expect(after.total).toBeCloseTo(0.25 * 6 + 0.25 * 3, 4); // 3001 × 6 + 3039p01 × 3, 3648은 파는 곳이 없어 값이 없다
    expect([after.priced, after.noStock, after.unknown, after.hard.map((h: { part: string }) => h.part)]).toEqual([2, 1, 2, ['3648']]);
    // 새 계산 결과 (PRD §5.1): 평균 기준이라 확인한 수량으로 전량(미확인이 남은 줄이 있어 완성 합계는 null), 배송 포함 합계는 늘 null
    expect(after.calc).toMatchObject({ scope: 'work', engineVersion: 2, basis: 'average', priceKind: 'average_estimate', buyQty: 17, pricedQty: 9, unpricedQty: 8, fullPartsTotal: null, landedTotal: null, shippingStatus: 'not_included', pricedSubtotal: after.total });
    expect(after.calc.missingByReason).toEqual({ out_of_stock: 4, detail_unconfirmed: 0, not_looked_up: 0, needs_mapping: 4 }); // 3648 파는 곳 없음 4, 색을 모르는 3023 · LDraw에 없는 custom-04는 매핑 필요 4
    expect(after.calc.inputHash).toMatch(/^[0-9a-f]{64}$/); expect((await editor()).parts.estimate.calc.inputHash).toBe(after.calc.inputHash); // 같은 입력 · 같은 시세면 같은 해시
    expect(after.newest).not.toBeNull();
    // 줄마다: 값 있음(단가 × 개수 = 줄 합계) · 파는 곳 없음(구하기 어려움) · 못 봄(묻지 않은 줄)
    const d1 = await editor(); const brick = lineOf(d1, '3001').price; const gear = lineOf(d1, '3648').price;
    expect(brick).toMatchObject({ state: 'priced', unit: 0.25, subtotal: 1.5, hard: null }); expect(brick.at).not.toBeNull();
    expect(gear).toMatchObject({ state: 'nostock', unit: null, subtotal: null, hard: 'unavailable' });
    expect(lineOf(d1, '3023').price).toMatchObject({ state: 'unknown', unit: null, subtotal: null });
    // 값 있는 줄의 합계를 더하면 위 큰 금액과 같다
    const sum = d1.parts.lines.reduce((s: number, l: any) => s + (l.price.subtotal ?? 0), 0); // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(sum).toBeCloseTo(after.total, 2);
  });

  it('does not ask again for prices that are fresh, and that does not use up the creator’s tries', async () => {
    const callsBefore = await calls(); asked.length = 0;
    for (let i = 0; i < 5; i++) expect((await estimate()).body.data).toMatchObject({ ok: true, message: 'Prices are already up to date.', counts: { priced: 2, asked: 0 } });
    expect(asked).toEqual([]); expect(await calls()).toBe(callsBefore);
  });

  it('price basis: the lowest (parts price by quantity) is the default, the average is a choice, and the payload says which one it used', async () => {
    const def = (await load()).parts.estimate; const avg = (await editor('average')).parts.estimate; const low = (await editor('lowest')).parts.estimate;
    expect([def.basis, def.basisFallback]).toEqual(['lowest', 0]); // 고르지 않았으면 가장 싼 쪽 (2026-12-22)
    expect([avg.basis, avg.basisFallback]).toEqual(['average', 0]);
    expect([low.basis, low.basisFallback]).toEqual(['lowest', 0]); // 평균으로 대신 계산하는 줄은 없다
    expect(def.total).toBe(low.total); expect(def.calc.inputHash).toBe(low.calc.inputHash); // 기본은 ?basis=lowest와 같은 계산이다 (옛 링크가 그대로 맞는다)
    // 3001 × 6은 싼 lot 목록으로 0.10 × 6. 3039p01 × 3은 단가별 수량을 못 봐서 평균으로 잇지 않고 상세 미확인으로 남는다
    expect(low.total).toBeCloseTo(0.1 * 6, 4);
    expect(low.total).toBeLessThan(avg.total); expect([low.priced, low.noStock, low.unknown]).toEqual([1, 1, 3]);
    expect(low.calc).toMatchObject({ priceKind: 'quantity_fill', fullPartsTotal: null, pricedQty: 6 }); expect(low.calc.missingByReason.detail_unconfirmed).toBe(3);
    const lines = (await editor('lowest')).parts.lines; const price = (part: string) => lines.find((l: any) => l.part === part).price; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(price('3001')).toMatchObject({ state: 'priced', unit: 0.1, subtotal: 0.6 });
    expect(price('3039p01')).toMatchObject({ state: 'unknown', unit: null, subtotal: null, pricedQty: 0, unpricedQty: 3, missing: { detail_unconfirmed: 3 } });
    // 모르는 값 · 알 수 없는 기준은 기본(수량 기준 부품가)으로, 시세 조회에는 영향이 없다
    expect((await editor('cheapest')).parts.estimate.basis).toBe('lowest');
    expect(asked).toEqual([]);
  });

  it('counts the lines a new lookup can fill against the basis on screen: an empty list (no /lots here) is “can’t be filled by asking again”, not “remaining”', async () => {
    await limits.resetLimits('estimate:');
    const low = (await rpcRaw('estimateWorkCost', [project, v1, 'lowest'], who.maker)).body.data;
    expect(low.counts).toMatchObject({ remaining: 0, unfillable: 1, confirmed: 1 }); // 3039p01은 목록이 비어 있다(빈 응답) — 다시 조회해도 같다
    const avg = (await estimate()).body.data;
    expect(avg.counts).toMatchObject({ remaining: 0, unfillable: 0 }); // 평균 기준에는 단가별 수량이 필요 없다
    expect(low.inputHash).not.toBe(avg.inputHash); // 기준이 다르면 다른 입력이다
  });

  it('asks again for prices older than a day, but only so many times per hour for one work; the saved estimate stays', async () => {
    await limits.resetLimits('estimate:'); asked.length = 0;
    const total = (await editor()).parts.estimate.total;
    for (let i = 0; i < 3; i++) { await age(2 * 24 * 3600_000); expect((await estimate()).body.data).toMatchObject({ ok: true, counts: { asked: 3 } }); }
    expect(asked).toHaveLength(9);
    await age(2 * 24 * 3600_000); asked.length = 0;
    expect((await estimate()).body.data).toMatchObject({ reason: 'rate', error: 'You calculated this a moment ago. Try again in a while.', counts: { priced: 2 } });
    expect(asked).toEqual([]);
    expect((await editor()).parts.estimate.total).toBe(total); // 2일 된 시세도 14일 안이라 그대로 보인다
  });

  it('when the BrickLink daily budget is used up it asks nothing, says so, and keeps the saved estimate', async () => {
    await limits.resetLimits('estimate:'); await db.delete(t.marketCalls); asked.length = 0;
    process.env.MARKET_DAILY_BUDGET = '0'; await age(2 * 24 * 3600_000);
    const total = (await editor()).parts.estimate.total;
    const r = (await estimate()).body.data;
    expect(r).toMatchObject({ reason: 'budget', counts: { priced: 2, asked: 0 } }); expect(r.error).toMatch(/used up/); expect(Date.parse(r.retryAt)).toBeGreaterThan(Date.now()); // 한도가 풀리는 시각(UTC 자정)을 알려 준다
    expect(asked).toEqual([]); expect((await editor()).parts.estimate.total).toBe(total);
    // 도중에 끝나면 일부만 — 앞의 것(수량이 많은 줄)부터 묻는다
    await limits.resetLimits('estimate:'); process.env.MARKET_DAILY_BUDGET = '2';
    const p = (await estimate()).body.data;
    expect(p).toMatchObject({ ok: true, partial: true, counts: { asked: 2 } }); expect(asked).toHaveLength(2);
    process.env.MARKET_DAILY_BUDGET = '100';
  });

  it('a second press while the first is still asking waits for it instead of asking twice', async () => {
    await limits.resetLimits('estimate:'); await db.delete(t.marketCalls); asked.length = 0; delay = 40; await age(2 * 24 * 3600_000);
    const [a, b] = await Promise.all([estimate(), estimate()]);
    delay = 0;
    expect(a.body.data.ok && b.body.data.ok).toBe(true);
    expect(asked).toHaveLength(3); expect(await calls()).toBe(3);
    const hits = await db.select().from(t.rateHits).where(o.like(t.rateHits.key, 'estimate:%'));
    expect(hits).toHaveLength(1);
  });

  it('says so when BrickLink cannot be reached, and gives the tries back without spending the budget', async () => {
    await limits.resetLimits('estimate:'); await db.delete(t.marketCalls); await age(2 * 24 * 3600_000);
    bl.setBricklinkFetch(async () => new Response('nope', { status: 500 }));
    const r = (await estimate()).body.data;
    expect(r).toMatchObject({ reason: 'failed', counts: { priced: 2 } });
    expect(await calls()).toBe(0); // 실패한 호출은 오늘 셈에서 거둔다
  });

  it('with no price source it says prices are unavailable and changes nothing', async () => {
    process.env.MARKET_PROVIDER = 'none';
    expect((await estimate()).body.data).toMatchObject({ reason: 'unavailable' });
    process.env.MARKET_PROVIDER = 'bricklink';
  });
});
