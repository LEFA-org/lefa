// 가격 계산 설정 (D37, lefa_test DB, 실제 웹 경로): 작품 전체 새것 / 새것과 중고 포함(저장값 used) + 줄마다 따로 고른 것. 주인만(남은 404) · 검증 · 한도 · 일괄 변경 · 중고 시세는 새것 캐시와 섞이지 않고 중고로 바꾼 줄만 묻는다 ·
// 싼 매물부터 채운 최저가 · 계정 삭제 · 데이터 내려받기
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('price plan (new / used per line)', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let bl: typeof import('../src/lib/bricklink'); let limits: typeof import('../src/lib/limits');
  type Who = { id: string; cookie: string };
  const stamp = Date.now(); const who = {} as Record<'maker' | 'visitor' | 'gone', Who>;
  let storage = ''; let project = ''; let v1 = '';
  const M = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const COLORS = [{ code: 4, name: 'Red', rgb: '#C91A09' }, { code: 71, name: 'Light Bluish Grey', rgb: '#A0A5A9' }, { code: 16, name: 'Main Colour', rgb: '#FFFF80' }, { code: 15, name: 'White', rgb: '#FFFFFF' }, { code: 14, name: 'Yellow', rgb: '#F2CD37' }];
  // 맞음(3001 빨강) · 이름이 바뀐 부품(3648) · 색을 모름(3023 본색, BrickLink 색 없음) · LDraw에 없음(custom-04) · BrickLink 번호 없음(3039p01)
  const V1: [string, string, number, number][] = [['3001', 'Brick 2 x 4', 4, 6], ['3648', 'Technic Gear 24 Tooth', 71, 4], ['3023', 'Plate 1 x 2', 16, 2], ['custom-04', 'Printed Tile 2 x 2 (custom)', 15, 2], ['3039p01', 'Slope 45 2 x 2 printed', 14, 3]];
  const model = (lines: typeof V1) => { let n = 0; return { parts: lines.map(([designation, name]) => ({ designation, name })), colors: COLORS, instances: lines.flatMap(([, , color, count], i) => Array.from({ length: count }, () => ({ id: String(++n), part: i, color, transform: M }))) }; };
  const web = (path: string, as: Who | null, init: RequestInit = {}) => { const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`); return app.request(`http://lefa.local${path}`, { ...init, headers }); };
  const rpcRaw = async (fn: string, args: unknown[], as: Who | null) => { const r = await web(`/api/rpc/part-checks/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } }); return { status: r.status, body: wire.decode<{ data?: any; notFound?: boolean }>(await r.text()) }; }; // eslint-disable-line @typescript-eslint/no-explicit-any
  // 이 파일의 숫자는 평균 기준으로 쓰여 있어 평균을 분명히 넘긴다 (기본 기준은 수량 기준 부품가 — 마지막 두 시험 근처에서 따로 본다)
  const estimate = (as: Who | null = who.maker, rev = v1) => rpcRaw('estimateWorkCost', [project, rev, 'average'], as);
  const load = async (basis?: string) => wire.decode<{ data: any }>(await (await web(`/api/load/studio-project?${new URLSearchParams({ __p: JSON.stringify({ id: project }), __path: `/studio/projects/${project}`, ...(basis ? { basis } : {}) })}`, who.maker)).text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
  const editor = (basis = 'average') => load(basis); // 기준을 안 넘기면 평균 (load()는 기본 기준)
  const asked: string[] = []; let delay = 0;
  // 새것 평균 0.25 · 최저 0.10 · 싼 lot [2×0.10, 3×0.12, 4×0.20] (줄 수량 6이면 (0.2 + 0.36 + 0.2) / 6 = 0.1267), 중고 평균 0.15 · 최저 0.05 · 싼 lot [3×0.05, 3×0.08]. 중고로 파는 3039p01은 없다
  const bricklink = (stock: (item: string) => number) => bl.setBricklinkFetch(async (input) => {
    const u = new URL(String(input)); const item = decodeURIComponent(u.pathname.split('/PART/')[1]!.split('/')[0]!); const cond = u.searchParams.get('new_or_used'); asked.push(`${item}:${u.searchParams.get('color_id')}:${cond}`);
    if (delay) await new Promise((r) => setTimeout(r, delay));
    const qty = stock(item);
    if (cond === 'U' && item === '3039p01') return Response.json({ meta: { code: 404, message: 'NOT_FOUND' } }, { status: 404 });
    const used = cond === 'U';
    return Response.json({ meta: { code: 200, message: 'OK' }, data: { qty_avg_price: used ? '0.1500' : '0.2500', min_price: used ? '0.0500' : '0.1000', unit_quantity: Math.ceil(qty / 40), total_quantity: qty,
      price_detail: used ? [{ quantity: 3, unit_price: '0.0500' }, { quantity: 3, unit_price: '0.0800' }] : [{ quantity: 4, unit_price: '0.2000' }, { quantity: 2, unit_price: '0.1000' }, { quantity: 3, unit_price: '0.1200' }] } });
  });
  const reset = async () => { asked.length = 0; await limits.resetLimits('estimate'); await limits.resetLimits('price-plan:'); await db.delete(t.marketCalls); await db.delete(t.partConditions); await db.delete(t.workPricePlans); await db.delete(t.marketQuotes); await db.delete(t.marketColors); };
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
    for (const name of ['maker', 'visitor', 'gone'] as const) {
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
  afterAll(async () => { bl?.setBricklinkFetch(null); for (const k of ['MARKET_PROVIDER', 'MARKET_DAILY_BUDGET', 'BRICKLINK_CONSUMER_KEY', 'BRICKLINK_CONSUMER_SECRET', 'BRICKLINK_TOKEN', 'BRICKLINK_TOKEN_SECRET']) delete process.env[k]; await limits?.resetLimits('estimate'); await limits?.resetLimits('price-plan:'); });

  const set = (part: string, color: number, cond: string | null, as: Who | null = who.maker, pid = project) => rpcRaw('setPartCondition', [pid, part, color, cond], as);
  const setAll = (cond: string, as: Who | null = who.maker) => rpcRaw('setAllPartConditions', [project, cond], as);
  const clear = (as: Who | null = who.maker) => rpcRaw('clearPartConditions', [project], as);
  const line = async (part: string, basis?: string) => (await editor(basis)).parts.lines.find((l: any) => l.part === part); // eslint-disable-line @typescript-eslint/no-explicit-any
  const stored = () => db.select().from(t.partConditions).where(o.eq(t.partConditions.projectId, project));
  const cache = async (item: string, cond: 'N' | 'U') => (await db.select().from(t.marketQuotes).where(o.and(o.eq(t.marketQuotes.itemId, item), o.eq(t.marketQuotes.condition, cond))))[0];

  it('only the owner can change the price settings: others get 404, a logged-out person is asked to log in, bad input is refused', async () => {
    await reset(); bricklink(() => 5000);
    for (const call of [() => set('3001', 4, 'used', who.visitor), () => setAll('used', who.visitor), () => clear(who.visitor), () => set('3001', 4, 'used', who.maker, 'not-a-uuid'), () => set('3001', 4, 'used', who.maker, '00000000-0000-4000-8000-000000000000')])
      expect((await call()).body.notFound).toBe(true);
    expect((await set('3001', 4, 'used', null)).body.data).toEqual({ error: 'Log in first.' });
    expect((await set('3001', 4, 'cheap')).body.data).toEqual({ error: 'Pick new or used.' });
    expect((await setAll('any')).body.data).toEqual({ error: 'Pick new or used.' });
    expect((await set('3001', 4.5, 'used')).body.data).toEqual({ error: 'That line is gone.' });
    expect((await set('9999', 4, 'used')).body.data).toEqual({ error: 'That line is no longer in the model.' });
    expect(await stored()).toEqual([]); expect(await db.select().from(t.workPricePlans)).toEqual([]); expect(asked).toEqual([]);
    // 줄마다 한 칸 · 값은 new / used만 — DB도 막는다
    await expect(db.execute(o.sql`insert into part_conditions (project_id, part, color, cond) values (${project}, 'x', 1, 'any')`)).rejects.toThrow();
  });

  it('starts as new for every line; the lowest price fills the need from the cheapest lots, and the average ignores them', async () => {
    await reset(); bricklink((item) => (item === '3648' ? 0 : 5000));
    const d0 = (await editor()).parts; expect(d0.plan).toEqual({ cond: 'new', picked: 0 }); expect(d0.lines.every((l: any) => l.cond === 'new' && !l.picked)).toBe(true); // eslint-disable-line @typescript-eslint/no-explicit-any
    await estimate();
    expect(asked.sort()).toEqual(['3001:5:N', '3039p01:3:N', '3648:86:N']); // 새것만, 줄마다 한 번 (공식 API는 lot 목록이 시세와 같이 온다)
    expect((await cache('3001', 'N'))?.quote?.ladder).toEqual([[2, 0.1], [3, 0.12], [4, 0.2]]);
    const avg = await line('3001'); expect(avg.price).toMatchObject({ unit: 0.25, subtotal: 1.5, cond: 'new', basisFell: false, usedFell: false, short: null, alt: { new: 0.25, used: null } });
    const low = await line('3001', 'lowest'); expect(low.price.unit).toBeCloseTo(0.76 / 6, 4); expect(low.price).toMatchObject({ basisFell: false, short: null });
    const e = (await editor('lowest')).parts.estimate; expect(e.total).toBeCloseTo(0.76 + 0.32, 1); expect(e.basisFallback).toBe(0);
    expect(low.price.unit).toBeLessThan(0.25); expect(low.price.unit).toBeGreaterThanOrEqual(0.1);
  });

  it('turns a line to used: saves it, asks the used price of only that line, and keeps the new price in its own cache', async () => {
    asked.length = 0; const callsBefore = await calls();
    const r = (await set('3001', 4, 'used')).body.data;
    expect(r).toMatchObject({ ok: true, picked: 1, lookup: { asked: 1, left: 0 } });
    expect(asked).toEqual(['3001:5:U']); expect(await calls()).toBe(callsBefore + 1); // 이 줄 하나만 — 새것은 다시 묻지 않고, 다른 줄의 중고도 미리 받지 않는다
    expect((await stored()).map((s) => [s.part, s.color, s.cond])).toEqual([['3001', 4, 'used']]);
    const l = await line('3001'); expect(l).toMatchObject({ cond: 'used', picked: true });
    expect(l.price).toMatchObject({ unit: 0.15, subtotal: 0.9, cond: 'used', usedFell: false, alt: { new: 0.25, used: 0.15 } });
    expect((await cache('3001', 'N'))?.quote?.unit).toBe(0.25); expect((await cache('3001', 'U'))?.quote?.unit).toBe(0.15); // 섞이지 않는다
    expect((await line('3648')).cond).toBe('new'); // 다른 줄은 그대로
    const e = (await editor()).parts; expect(e.plan).toEqual({ cond: 'new', picked: 1 }); expect(e.estimate.total).toBeCloseTo(0.9 + 0.75, 4);
    // 중고도 같은 방법으로 싼 매물부터: 3 × 0.05 + 3 × 0.08 = 0.39 / 6
    expect((await line('3001', 'lowest')).price.unit).toBeCloseTo(0.39 / 6, 4);
    // 같은 값을 또 골라도 다시 묻지 않는다
    asked.length = 0; expect((await set('3001', 4, 'used')).body.data).toMatchObject({ ok: true, picked: 1 }); expect(asked).toEqual([]);
  });

  it('“new and used” on a line nobody sells used is priced from the new listings — never worse than new — and the used lookup is remembered', async () => {
    asked.length = 0;
    expect((await set('3039p01', 14, 'used')).body.data).toMatchObject({ ok: true, picked: 2, lookup: { asked: 1 } });
    expect(asked).toEqual(['3039p01:3:U']); expect((await cache('3039p01', 'U'))?.quote).toBeNull(); // 물어봤는데 중고는 없다
    const l = await line('3039p01'); expect(l.cond).toBe('used'); // 저장값 used = 새것과 중고 포함
    // 중고가 없으면 새것 매물로 채운다 (예전에는 "지정 중고 없음"으로 미확인이었다). 새것만의 값과 같다
    expect(l.price).toMatchObject({ state: 'priced', unit: 0.25, subtotal: 0.75, cond: 'used', usedFell: false, pricedQty: 3, unpricedQty: 0, alt: { new: 0.25, used: 0.25 } });
    const e = (await editor()).parts.estimate; expect(e.usedFallback).toBe(0); expect(e.total).toBeCloseTo(0.9 + 0.75, 4); expect(e.calc.fullPartsTotal).toBeNull(); // 3648은 파는 곳이 없어 아직 미확인
    asked.length = 0; await set('3039p01', 14, 'used'); expect(asked).toEqual([]); // 없다는 답도 하루는 기억한다
  });

  it('changes the whole work: lines picked by hand stay, only the lines that follow the work are asked, and “change all” clears the picks', async () => {
    asked.length = 0;
    const r = (await setAll('used')).body.data;
    expect(r).toMatchObject({ ok: true, picked: 2 }); // 따로 고른 2줄은 그대로 — 화면이 "전부 바꾸기 / 내가 고른 건 두기"를 묻는다
    expect(asked).toEqual(['3648:86:U']); // 이미 본 중고(3001 · 3039p01)는 다시 묻지 않고, 색을 모르는 줄 · LDraw에 없는 줄은 묻지 않는다
    expect((await editor()).parts.plan).toEqual({ cond: 'used', picked: 2 });
    expect((await line('3023')).cond).toBe('used'); expect((await stored()).length).toBe(2);
    // 한 줄은 새것으로 따로 골라 둔다 (전체가 중고여도 그 줄은 새것)
    expect((await set('3001', 4, 'new')).body.data).toMatchObject({ ok: true, picked: 2 });
    expect(await line('3001')).toMatchObject({ cond: 'new', picked: true }); expect((await line('3001')).price.unit).toBe(0.25);
    asked.length = 0; const c = (await clear()).body.data; expect(c).toMatchObject({ ok: true, picked: 0 }); expect(await stored()).toEqual([]);
    expect(asked).toEqual([]); // 3001 · 3039p01의 중고는 이미 캐시에 있다
    expect(await line('3001')).toMatchObject({ cond: 'used', picked: false }); expect((await line('3001')).price.unit).toBe(0.15);
    // 줄을 직접 골랐던 것을 지우면 전체 상태를 따른다
    await set('3001', 4, 'new'); expect(await line('3001')).toMatchObject({ cond: 'new', picked: true });
    expect((await set('3001', 4, null)).body.data).toMatchObject({ ok: true, picked: 0 }); expect(await line('3001')).toMatchObject({ cond: 'used', picked: false });
    expect((await setAll('new')).body.data).toMatchObject({ ok: true, picked: 0 }); expect((await line('3001')).cond).toBe('new'); expect((await editor()).parts.plan.cond).toBe('new');
  });

  it('“Calculate again” asks the new price of every line and the used price of the lines that are used', async () => {
    await setAll('used'); await set('3001', 4, 'new'); await age(2 * 24 * 3600_000); asked.length = 0;
    const r = (await estimate()).body.data; expect(r).toMatchObject({ ok: true });
    expect(asked.sort()).toEqual(['3001:5:N', '3039p01:3:N', '3039p01:3:U', '3648:86:N', '3648:86:U']); // 3001은 새것으로 골랐으니 중고는 안 묻는다
    await clear(); await setAll('new');
  });

  it('keeps the settings when the lookup cannot run, and says why: its own tries per hour, the daily budget, no source', async () => {
    await reset(); bricklink(() => 5000); await estimate();
    const used = t.PART_CONDITIONS; expect(used).toEqual(['new', 'used']);
    const { PRICE_PLAN } = await import('../src/lib/parts/estimate-lookup-config'); const cfg = PRICE_PLAN as unknown as { usedLookups: { limit: number }; writes: { limit: number } };
    const was = { ...cfg.usedLookups }; cfg.usedLookups.limit = 1;
    expect((await set('3001', 4, 'used')).body.data).toMatchObject({ ok: true, lookup: { asked: 1 } });
    await db.delete(t.marketQuotes).where(o.and(o.eq(t.marketQuotes.itemId, '3648'), o.eq(t.marketQuotes.condition, 'U'))); asked.length = 0;
    const r = (await setAll('used')).body.data; expect(r).toMatchObject({ ok: true, lookup: { asked: 0, reason: 'rate' } }); expect(asked).toEqual([]);
    expect((await editor()).parts.plan.cond).toBe('used'); // 저장은 됐다 — 값이 없는 줄은 새것으로 칠해진다
    // 중고 값을 못 물었다: "새것과 중고 포함"이라 새것 매물로 채운 값이 나온다 (화면은 "그 줄은 우선 새것 매물로만 계산했어요"라고 알린다). 새것으로 채울 수 없는 수량이면 미조회로 남는다
    expect((await line('3648')).price).toMatchObject({ state: 'priced', cond: 'used', usedFell: false, unit: 0.25, pricedQty: 4, missing: { not_looked_up: 0 }, alt: { new: 0.25, used: null } });
    Object.assign(cfg.usedLookups, was); await limits.resetLimits('estimate-used:');
    process.env.MARKET_DAILY_BUDGET = '0'; expect((await setAll('used')).body.data).toMatchObject({ ok: true, lookup: { reason: 'budget' } }); process.env.MARKET_DAILY_BUDGET = '100';
    // 쓰기 한도: 한 작품에서 짧은 시간에 너무 많이 바꾸면 막는다
    const w = { ...cfg.writes }; cfg.writes.limit = 2; await limits.resetLimits('price-plan:');
    expect((await setAll('new')).body.data.ok).toBe(true); expect((await setAll('used')).body.data.ok).toBe(true);
    expect((await setAll('new')).body.data).toEqual({ error: 'Too many changes. Try again in a moment.' });
    Object.assign(cfg.writes, w); await limits.resetLimits('price-plan:');
    // 따로 고른 줄 수 한도
    const maxCfg = PRICE_PLAN as unknown as { maxLineChoices: number }; const wasMax = maxCfg.maxLineChoices; maxCfg.maxLineChoices = 1;
    await clear(); expect((await set('3001', 4, 'new')).body.data.ok).toBe(true);
    expect((await set('3648', 71, 'new')).body.data).toEqual({ error: 'You’ve chosen for too many lines. Reset some of them first.' });
    expect((await set('3001', 4, 'used')).body.data.ok).toBe(true); // 이미 고른 줄을 바꾸는 것은 한도와 상관없다
    maxCfg.maxLineChoices = wasMax; await clear(); await setAll('new');
    process.env.MARKET_PROVIDER = 'none'; expect((await set('3001', 4, 'used')).body.data).toMatchObject({ ok: true, lookup: { reason: 'unavailable' } }); process.env.MARKET_PROVIDER = 'bricklink';
    await clear(); await setAll('new');
  });

  it('visitors only see the plan’s total: the saved settings decide the value, the basis stays the default (the lowest)', async () => {
    await reset(); bricklink((item) => (item === '3648' ? 0 : 5000)); await estimate();
    const { publicChecks, pricePlanOf } = await import('../src/lib/queries/part-checks'); const { bom } = await import('../src/lib/queries/project');
    const parts = (await bom(v1))!;
    const before = (await publicChecks(project, parts.lines)).estimate;
    expect(before.basis).toBe('lowest'); // 저장하지 않은 작품은 기본 기준(수량 기준 부품가)으로 열린다
    await set('3001', 4, 'used');
    const after = (await publicChecks(project, parts.lines)).estimate;
    expect(after.total).toBeCloseTo(before.total! - (0.76 - 0.39), 4); expect(after.basis).toBe('lowest'); // 3001 × 6: 새것 싼 매물 0.76 → 새것과 중고 중 싼 매물 0.39
    expect((await pricePlanOf(project)).own.size).toBe(1); await clear();
  });

  it('is removed with the account and goes into the data download', async () => {
    const [p2] = await db.insert(t.projects).values({ ownerId: who.gone.id, slug: `ppp-gone-${stamp}`, title: 'Gone work', permissions: t.DEFAULT_PERMISSIONS, status: 'draft' }).returning();
    await db.insert(t.workPricePlans).values({ projectId: p2!.id, cond: 'used' }); await db.insert(t.partConditions).values({ projectId: p2!.id, part: '3001', color: 4, cond: 'new' });
    const ex = await import('../src/lib/data-export'); const storageLib = await import('../src/lib/storage'); const del = await import('../src/lib/account-delete'); const { strFromU8, unzipSync } = await import('fflate'); const { readFileSync } = await import('node:fs');
    const e = await ex.requestExport(who.gone.id); await ex.buildExport(e.id);
    const files = unzipSync(new Uint8Array(readFileSync(storageLib.storagePath(`exports/${who.gone.id}/${e.id}.zip`))));
    const data = JSON.parse(strFromU8(files['lefa-data.json']!));
    expect(data.partsPricePlans).toEqual([{ project_id: p2!.id, title: 'Gone work', overall: 'any', price_basis: null, lines: [{ part: '3001', color: 4, condition: 'new' }] }]); // 저장된 used는 "새것과 중고 포함"이라 내려받는 파일에는 any로 적는다
    expect(strFromU8(files['README.txt']!)).toMatch(/price settings: new, or new and used \(any\)/);
    expect(await del.deleteAccount(who.gone.id)).toMatchObject({ ok: true });
    expect(await db.select().from(t.workPricePlans).where(o.eq(t.workPricePlans.projectId, p2!.id))).toEqual([]);
    expect(await db.select().from(t.partConditions).where(o.eq(t.partConditions.projectId, p2!.id))).toEqual([]);
  });
});
