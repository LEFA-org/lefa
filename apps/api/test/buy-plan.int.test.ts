// 구매 계획 통합 테스트 — lefa_test DB: 3D 모델의 가시성으로 안 보이는 자리를 아무 색으로, 내 부품 나눠 쓰기, 시세 캐시 · 하루 한도, BrickLink 응답 읽기, XML 내보내기
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const viewer = vi.hoisted(() => ({ id: '' }));
vi.mock('@api/lib/auth', () => ({
  getViewer: async () => (viewer.id ? { id: viewer.id, email: 'x', handle: null, displayName: 'x', avatarKey: null, role: 'member' } : null),
  requireViewer: async () => ({ id: viewer.id }),
}));

// 금액 내역(steps) 계산이 던져도 계획은 만들어진다 (아래 테스트가 boom을 켠다)
const boom = vi.hoisted(() => ({ on: false }));
vi.mock('../src/lib/parts/optimize', async (orig) => { const m = await orig<typeof import('../src/lib/parts/optimize')>(); return { ...m, costSteps: (...a: Parameters<typeof m.costSteps>) => { if (boom.on) throw new Error('steps boom'); return m.costSteps(...a); } }; });

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('buy plans', () => {
  let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let plans: typeof import('../src/actions/plans'); let run: typeof import('../src/lib/parts/plan'); let bl: typeof import('../src/lib/bricklink');
  let app: typeof import('../src/server')['default']; let market: typeof import('../src/lib/parts/market');
  let me = ''; let listId = ''; let storage = '';
  const stamp = Date.now();

  beforeAll(async () => {
    storage = mkdtempSync(join(tmpdir(), 'lefa-plan-'));
    process.env.STORAGE_DIR = storage;
    // 카탈로그: 3001(BrickLink 3001), 3023 · 3023b(몰드 둘), 3069b
    mkdirSync(join(storage, 'catalog'), { recursive: true });
    writeFileSync(join(storage, 'catalog/ldraw.json'), JSON.stringify({ builtAt: '', colors: { 0: ['Black', '#000000'], 4: ['Red', '#FF0000'], 71: ['Light Bluish Grey', '#A0A5A9'] },
      parts: { '3001': ['Brick 2 x 4', '3001', null], '3023': ['Plate 1 x 2', '3023', null], '3023b': ['Plate 1 x 2 with Groove', '3023b', null], '3069b': ['Tile 1 x 2', '3069b', null] } }));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db'));
    plans = await import('../src/actions/plans'); run = await import('../src/lib/parts/plan'); bl = await import('../src/lib/bricklink'); market = await import('../src/lib/parts/market');
    // 환율: 네트워크 대신 (1 USD = 1,300원)
    market.setFxFetch(async () => Response.json({ amount: 1, base: 'USD', date: '2026-11-30', rates: { KRW: 1300, EUR: 0.9, GBP: 0.8, JPY: 150, CAD: 1.4, AUD: 1.5 } }));
    await db.delete(t.marketFx);
    ({ default: app } = await import('../src/server'));
    const [u] = await db.insert(t.users).values({ email: `plan-${stamp}@t.local`, passwordHash: 'x' }).returning(); me = u!.id; viewer.id = me;
    await db.insert(t.profiles).values({ userId: me, displayName: 'Planner' });
    // 모델: 빨강 2×4 열 개 중 여섯 개는 안에 묻혀 있다, 빨강 타일 네 개는 겉에
    const [p] = await db.insert(t.projects).values({ ownerId: me, slug: `plan-${stamp}`, title: 'Plan me', permissions: t.DEFAULT_PERMISSIONS }).returning();
    const key = `packages/${p!.id}/v1`; mkdirSync(join(storage, key), { recursive: true });
    const inst = [...Array.from({ length: 10 }, (_, i) => ({ id: String(i + 1), part: 0, color: 4, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, i * 20, 0, 0, 1] })), ...Array.from({ length: 4 }, (_, i) => ({ id: String(i + 11), part: 1, color: 4, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 24, i * 20, 1] }))];
    writeFileSync(join(storage, key, 'parts.json'), JSON.stringify({ parts: [{ designation: '3001', name: 'Brick 2 x 4' }, { designation: '3069b', name: 'Tile 1 x 2' }], colors: [], instances: inst }));
    writeFileSync(join(storage, key, 'analysis.json'), JSON.stringify({ estimate: true, weight_g: 0, center_of_mass: [0, 0, 0], visibility: { method: 'rays-v1', directions: 64, ray_spacing_mm: 1.6, instances: Object.fromEntries(inst.map((x, i) => [x.id, i < 6 ? 0 : 0.5])) } }));
    const [rv] = await db.insert(t.revisions).values({ projectId: p!.id, number: 1, source: 'litor', sourceFileKey: 'x', sourceFileName: 'm.litor', status: 'ready', packageKey: key }).returning();
    const [l] = await db.insert(t.wantedLists).values({ ownerId: me, name: 'Plan me — parts', projectId: p!.id, revisionId: rv!.id, basis: 'average' /* 이 파일의 숫자는 평균 기준이다 (기준이 없는 목록의 기본은 lowest) */ }).returning(); listId = l!.id;
    await db.insert(t.wantedLines).values([{ listId, part: '3001', color: 4, qty: 10 }, { listId, part: '3069b', color: 4, qty: 4 }]);
    // 내 부품: 빨강 2×4 둘, 검정 2×4 셋 (안 보이는 자리에 쓸 수 있다), 확인이 필요한 것은 쓰지 않는다
    await db.insert(t.inventoryItems).values([
      { userId: me, part: '3001', color: 4, qty: 2, source: 'manual' }, { userId: me, part: '3001', color: 0, qty: 3, source: 'manual' },
      { userId: me, part: '3069b', color: 4, qty: 9, source: 'bricklink', needsCheck: 'two LDraw matches' },
    ]);
  });
  afterAll(() => { delete process.env.MARKET_PROVIDER; delete process.env.MARKET_DAILY_BUDGET; bl.setBricklinkFetch(null); market.setFxFetch(null); });

  const planOf = async (id: string) => (await db.select().from(t.wantedPlans).where(o.eq(t.wantedPlans.id, id)))[0]!;
  const go = async (prefs?: Record<string, unknown>, currency = 'KRW') => {
    const r = await plans.startPlan(listId, prefs, currency);
    expect(r?.ok).toBe(true);
    const [job] = await db.select().from(t.jobs).where(o.and(o.eq(t.jobs.kind, 'wanted_optimize'), o.sql`${t.jobs.payload}->>'planId' = ${r!.planId!}`));
    expect(job!.status).toBe('queued');
    await db.update(t.jobs).set({ status: 'done' }).where(o.eq(t.jobs.id, job!.id)); // 워커 대신 여기서 돌린다
    await run.runPlan(r!.planId!);
    return planOf(r!.planId!);
  };

  it('plans with the model’s hidden parts and my own parts, using the fake market', async () => {
    process.env.MARKET_PROVIDER = 'fake';
    const p = await go();
    expect([p.status, p.error]).toEqual(['ready', null]);
    const plan = p.plan as import('../src/lib/parts/optimize').Plan;
    const brick = plan.lines.find((l) => l.part === '3001')!;
    // 보이는 4 - 내 빨강 2 = 빨강 2개 새것, 안 보이는 6 - 내 검정 3 = 3개를 아무 색으로
    expect([brick.hidden, brick.ownSame, brick.ownOther]).toEqual([6, 2, [{ part: '3001', color: 0, qty: 3 }]]);
    expect(brick.buys.map((b) => [b.qty, b.hidden, b.blColor === 5 ? 'red' : 'other'])).toEqual([[2, false, 'red'], [3, true, expect.any(String)]]);
    expect(brick.buys.every((b) => b.unit !== null && b.maxPrice! >= b.unit!)).toBe(true);
    // 확인이 필요한 내 타일은 쓰지 않았다
    expect(plan.lines.find((l) => l.part === '3069b')!.buys[0]!.qty).toBe(4);
    expect(plan.totals).toMatchObject({ pieces: 14, hiddenPieces: 6, ownedPieces: 5, unpriced: 0 });
    expect(p.market).toMatchObject({ source: 'fake', skipped: 0 });
    // 같은 질문은 캐시에서: 다시 계획해도 새로 묻지 않는다
    const rows = await db.select({ n: o.sql<number>`count(*)::int` }).from(t.marketQuotes).where(o.eq(t.marketQuotes.source, 'fake'));
    const again = await go();
    expect((again.plan as typeof plan).totals.cost).toBe(plan.totals.cost);
    expect((await db.select({ n: o.sql<number>`count(*)::int` }).from(t.marketQuotes).where(o.eq(t.marketQuotes.source, 'fake')))[0]!.n).toBe(rows[0]!.n);
  });

  it('without hidden-part colours or my parts, buys exactly the list', async () => {
    process.env.MARKET_PROVIDER = 'fake';
    const p = await go({ hiddenAnyColor: false, useMyParts: false });
    const brick = (p.plan as import('../src/lib/parts/optimize').Plan).lines.find((l) => l.part === '3001')!;
    expect(brick.buys.map((b) => [b.qty, b.blColor])).toEqual([[4, 5], [6, 5]]);
  });

  it('reads BrickLink’s answers, keeps to the daily budget, and still plans with what it has', async () => {
    process.env.MARKET_PROVIDER = 'bricklink'; process.env.MARKET_DAILY_BUDGET = '3';
    Object.assign(process.env, { BRICKLINK_CONSUMER_KEY: 'ck', BRICKLINK_CONSUMER_SECRET: 'cs', BRICKLINK_TOKEN: 'tk', BRICKLINK_TOKEN_SECRET: 'ts' });
    const asked: string[] = [];
    bl.setBricklinkFetch(async (input, init) => {
      const u = new URL(String(input)); asked.push(`${u.pathname}?${u.searchParams}`);
      expect(String((init?.headers as Record<string, string>).authorization)).toMatch(/^OAuth oauth_consumer_key="ck"/);
      const data = u.pathname.endsWith('/colors') ? [{ color_id: 86, quantity: 900 }, { color_id: 11, quantity: 500 }]
        : { qty_avg_price: '123.4567', min_price: '80.0000', unit_quantity: 12, total_quantity: 3400 };
      return Response.json({ meta: { code: 200, message: 'OK' }, data });
    });
    for (const tb of [t.marketCalls, t.marketQuotes, t.marketColors]) await db.delete(tb).where(o.eq(tb.source, 'bricklink')); // 전에 돈 테스트의 캐시 · 횟수
    const p = await go({}, 'USD');
    expect(p.status).toBe('ready');
    expect(asked).toHaveLength(3);
    expect(asked[0]).toMatch(/^\/api\/store\/v1\/items\/PART\/.+\/(price\?color_id=\d+&guide_type=stock&new_or_used=[NU]&currency_code=USD|colors\?)/);
    expect((p.market as { skipped: number }).skipped).toBeGreaterThan(0);
    const [calls] = await db.select().from(t.marketCalls).where(o.eq(t.marketCalls.source, 'bricklink'));
    expect(calls!.calls).toBe(3);
    const [q] = await db.select().from(t.marketQuotes).where(o.and(o.eq(t.marketQuotes.source, 'bricklink'), o.eq(t.marketQuotes.currency, 'USD'), o.sql`${t.marketQuotes.quote} is not null`)).limit(1);
    expect(q!.quote).toEqual({ unit: 123.4567, min: 80, qty: 3400, lots: 12 }); // 소수 넷째 자리까지 저장 (싼 부품이 0으로 사라지지 않게)
    // 한도를 다 쓰면 묻지 않는다
    asked.length = 0;
    const p2 = await go({}, 'USD');
    expect([p2.status, asked.length]).toEqual(['ready', 0]);
  });

  it('asks BrickLink in dollars once, shares that across currencies and for a week, and counts only the calls it made', async () => {
    process.env.MARKET_PROVIDER = 'bricklink'; process.env.MARKET_DAILY_BUDGET = '100';
    const asked: string[] = [];
    bl.setBricklinkFetch(async (input) => {
      const u = new URL(String(input)); asked.push(`${u.pathname}?${u.searchParams}`);
      const data = u.pathname.endsWith('/colors') ? [{ color_id: 86, quantity: 900 }, { color_id: 11, quantity: 500 }]
        : { qty_avg_price: '0.2000', min_price: '0.0500', unit_quantity: 40, total_quantity: 5000 };
      return Response.json({ meta: { code: 200, message: 'OK' }, data });
    });
    for (const tb of [t.marketCalls, t.marketQuotes, t.marketColors]) await db.delete(tb).where(o.eq(tb.source, 'bricklink'));
    const usd = await go({}, 'USD');
    expect(usd.status).toBe('ready');
    // 줄 둘: 2×4(보이는 2 · 안 보이는 3) — 견줄 값 · 색 목록 · 가장 많이 나온 색 중고 / 타일 — 견줄 값. 다른 몰드 · 다른 색은 묻지 않는다.
    // 새것만이라 보이는 줄의 중고도 (“중고를 허용하면” 안내)
    expect(asked.map((a) => a.replace(/^\/api\/store\/v1\/items\/PART\//, '').replace(/&guide_type=stock|&currency_code=USD/g, '')).sort())
      .toEqual(['3001/colors?', '3001/price?color_id=5&new_or_used=N', '3001/price?color_id=5&new_or_used=U', '3001/price?color_id=86&new_or_used=U', '3069b/price?color_id=5&new_or_used=N', '3069b/price?color_id=5&new_or_used=U']);
    expect(asked.every((a) => !a.includes('/price') || a.includes('currency_code=USD'))).toBe(true);
    expect((await db.select().from(t.marketCalls).where(o.eq(t.marketCalls.source, 'bricklink')))[0]!.calls).toBe(asked.length); // 실제로 물은 만큼만 센다
    // 원화로 다시: BrickLink에 묻지 않고 환율(ECB 날짜)로 바꾼다
    asked.length = 0;
    const krw = await go({}, 'KRW');
    expect(asked).toEqual([]);
    expect(krw.market).toMatchObject({ source: 'bricklink', fx: { date: '2026-11-30', from: 'ecb' } });
    const unit = (p: typeof krw) => (p.plan as import('../src/lib/parts/optimize').Plan).lines.find((l) => l.part === '3069b')!.buys[0]!.unit;
    expect([unit(usd), unit(krw)]).toEqual([0.2, 260]);
    // 14일 안의 시세는 그대로 쓰고, 지나면 다시 묻는다
    await db.update(t.marketQuotes).set({ fetchedAt: new Date(Date.now() - 3 * 86_400_000) }).where(o.eq(t.marketQuotes.source, 'bricklink'));
    await go({}, 'KRW'); expect(asked).toEqual([]);
    await db.update(t.marketQuotes).set({ fetchedAt: new Date(Date.now() - 16 * 86_400_000) }).where(o.eq(t.marketQuotes.source, 'bricklink'));
    await go({}, 'KRW'); expect(asked.length).toBe(5); // 시세 다섯 (색 목록은 아직 14일 안)
    // 환율을 못 받으면 마지막으로 받은 값, 그것도 없으면 대략값이라고 적는다
    market.setFxFetch(async () => { throw new Error('offline'); });
    await db.update(t.marketFx).set({ fetchedAt: new Date(Date.now() - 2 * 86_400_000) });
    expect((await go({}, 'KRW')).market).toMatchObject({ fx: { date: '2026-11-30', from: 'ecb' } });
    await db.delete(t.marketFx);
    expect((await go({}, 'KRW')).market).toMatchObject({ fx: { date: null, from: 'builtin' } });
    market.setFxFetch(async () => Response.json({ amount: 1, base: 'USD', date: '2026-11-30', rates: { KRW: 1300, EUR: 0.9, GBP: 0.8, JPY: 150, CAD: 1.4, AUD: 1.5 } }));
  });

  it('exports the plan as a BrickLink Wanted List, only to its owner', async () => {
    process.env.MARKET_PROVIDER = 'fake';
    await go();
    const r = await app.request(`/api/wanted/${listId}/plan.xml?which=all`);
    expect(r.status).toBe(200);
    const xml = await r.text();
    expect(xml).toMatch(/<ITEMID>3001<\/ITEMID>/);
    expect(xml).not.toMatch(/MAXPRICE/); // 상한가는 기본 꺼짐 (PRD S4)
    expect(await (await app.request(`/api/wanted/${listId}/plan.xml?which=all&max=1`)).text()).toMatch(/<MAXPRICE>\d+\.\d\d<\/MAXPRICE>/);
    expect(xml).toMatch(/<REMARKS>LEFA: LDraw 3001\/4/);
    expect(xml).not.toMatch(/You approved a substitute/); // 제안은 승인해야 들어간다 (plan-edits 테스트)
    viewer.id = (await db.insert(t.users).values({ email: `plan-other-${stamp}@t.local`, passwordHash: 'x' }).returning())[0]!.id;
    try { expect((await app.request(`/api/wanted/${listId}/plan.xml`)).status).toBe(404); expect(await plans.startPlan(listId)).toEqual({ error: 'That list is gone.' }); }
    finally { viewer.id = me; }
  });

  it('D38: plan keeps same-price steps, the file summary reconciles, and checked-only leaves out unconfirmed lines (owner only)', async () => {
    process.env.MARKET_PROVIDER = 'fake';
    const [l2] = await db.insert(t.wantedLists).values({ ownerId: me, name: 'D38 prep' }).returning();
    await db.insert(t.wantedLines).values([{ listId: l2!.id, part: '3001', color: 4, qty: 5 }, { listId: l2!.id, part: '3069b', color: 4, qty: 3 }, { listId: l2!.id, part: '3829c01', color: 4, qty: 2 }]);
    const r = await plans.startPlan(l2!.id, undefined, 'KRW'); expect(r?.ok).toBe(true);
    await db.update(t.jobs).set({ status: 'done' }).where(o.sql`${t.jobs.payload}->>'planId' = ${r!.planId!}`);
    await run.runPlan(r!.planId!);
    const plan = (await planOf(r!.planId!)).plan as import('../src/lib/parts/optimize').Plan;
    expect(plan.steps).toBeDefined();
    const sum = async (q: string) => (await app.request(`/api/wanted/${l2!.id}/plan.xml?summary=1&${q}`)).json() as Promise<{ file: { items: number; qty: number }; excluded: unknown[]; leftOut: { items: number; qty: number }; files: Record<'all' | 'rare' | 'common', { items: number; qty: number }>; overlap: number; splitMatches: boolean }>;
    const whole = await sum('which=all'); const checked = await sum('which=all&unconfirmed=0');
    expect(whole.excluded).toEqual([]); expect(whole.leftOut).toEqual({ items: 0, qty: 0 });
    expect(checked.excluded).toEqual([{ part: expect.any(String), colour: 'Red', qty: 2, why: 'unconfirmed' }]);
    expect(checked.leftOut.qty).toBe(2); expect(checked.file.items).toBe(whole.file.items - 1);
    expect(checked.files.rare.qty + checked.files.common.qty + checked.leftOut.qty).toBe(whole.file.qty); // 희귀 + 나머지 + 뺀 것 = 내 구매 목록
    expect([checked.overlap, checked.splitMatches]).toEqual([0, true]);
    // 파일: 기본은 확인 안 된 줄도 넣고, 고르면 빼고 끝에 메모를 남긴다
    const all = await (await app.request(`/api/wanted/${l2!.id}/plan.xml?which=all`)).text();
    const only = await (await app.request(`/api/wanted/${l2!.id}/plan.xml?which=all&unconfirmed=0`)).text();
    expect(all).toMatch(/3829c01/); expect(only).not.toMatch(/<ITEMID>3829c01<\/ITEMID>/); expect(only).toMatch(/Left out because you chose to export checked lines only/);
    expect(all).not.toMatch(/Left out because/);
    // 둘로 나눈 파일에는 전체 파일과 함께 가져오지 말라는 메모
    expect(await (await app.request(`/api/wanted/${l2!.id}/plan.xml?which=rare`)).text()).toMatch(/Don't import it together with the whole list/);
    // 계획 화면 데이터: 금액 내역은 계산한 시세로만, 서랍이 읽는 파일 수는 표와 같다
    const wire = await import('../src/wire');
    const ld = async () => wire.decode<{ notFound?: boolean; data?: { stock: string; breakdown: { whole: number; own: number; changes: number; price: number; total: number } | null; prep: { kinds: number; pieces: number; unconfirmed: number; unconfirmedPieces: number }; plan: { plan: { totals: { cost: number | null; buyPieces: number } } } } }>(await (await app.request(`/api/load/wanted-plan?${new URLSearchParams({ __p: JSON.stringify({ id: l2!.id }), __path: `/library/wanted/${l2!.id}/plan` })}`)).text());
    const d = (await ld()).data!;
    expect(d.stock).toBe('ok');
    expect(d.prep).toMatchObject({ kinds: whole.file.items, pieces: whole.file.qty, unconfirmed: 1, unconfirmedPieces: 2 });
    expect(d.plan.plan.totals.buyPieces).toBe(whole.file.qty);
    if (d.breakdown) expect(d.breakdown.whole + d.breakdown.own + d.breakdown.changes + d.breakdown.price).toBe(d.breakdown.total);
    // 남의 목록은 요약도 파일도 404
    viewer.id = (await db.insert(t.users).values({ email: `plan-d38-${stamp}@t.local`, passwordHash: 'x' }).returning())[0]!.id;
    try { for (const q of ['summary=1', 'unconfirmed=0', 'which=rare']) expect((await app.request(`/api/wanted/${l2!.id}/plan.xml?${q}`)).status, q).toBe(404); expect(await ld()).toMatchObject({ notFound: true }); }
    finally { viewer.id = me; }
  });

  it('D38: a failing steps calculation only drops the breakdown, the plan itself is made', async () => {
    process.env.MARKET_PROVIDER = 'fake'; boom.on = true;
    try { const p = await go(); expect([p.status, p.error]).toEqual(['ready', null]); expect((p.plan as import('../src/lib/parts/optimize').Plan).steps).toBeUndefined(); }
    finally { boom.on = false; }
  });

  it('a second start while one is waiting returns the same plan', async () => {
    const a = await plans.startPlan(listId); const b = await plans.startPlan(listId);
    expect(b?.planId).toBe(a?.planId);
    await db.update(t.wantedPlans).set({ status: 'failed' }).where(o.eq(t.wantedPlans.id, a!.planId!));
    await db.update(t.jobs).set({ status: 'done' }).where(o.sql`${t.jobs.payload}->>'planId' = ${a!.planId!}`);
  });
});
