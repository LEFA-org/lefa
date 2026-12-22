// 시세 새로고침 · 가격 상태 두 가지 (2026-12-22, lefa_test DB, 실제 웹 경로): 새로고침은 주인만(남은 404) · 지금 버전만 · 24시간 안의 시세도 다시 묻는다 · 작품마다 간격에 한 번(서버가 센다) ·
// 간격이 지나면 다시 · 하루 한도로 못 물으면 간격을 쓰지 않는다. 새것과 중고 포함(저장값 used)은 늘 새것만보다 같거나 싸다 · 옛 저장값 used는 중고만이 아니라 새것과 중고 포함으로 읽힌다
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('price refresh and the two price states', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let bl: typeof import('../src/lib/bricklink'); let limits: typeof import('../src/lib/limits');
  type Who = { id: string; cookie: string };
  const stamp = Date.now(); const who = {} as Record<'maker' | 'visitor', Who>;
  let storage = ''; let project = ''; let v1 = '';
  const M = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const COLORS = [{ code: 4, name: 'Red', rgb: '#C91A09' }, { code: 71, name: 'Light Bluish Grey', rgb: '#A0A5A9' }, { code: 16, name: 'Main Colour', rgb: '#FFFF80' }, { code: 15, name: 'White', rgb: '#FFFFFF' }, { code: 14, name: 'Yellow', rgb: '#F2CD37' }];
  // 맞음(3001 빨강) · 이름이 바뀐 부품(3648) · 색을 모름(3023 본색, BrickLink 색 없음) · LDraw에 없음(custom-04) · BrickLink 번호 없음(3039p01)
  const V1: [string, string, number, number][] = [['3001', 'Brick 2 x 4', 4, 6], ['3648', 'Technic Gear 24 Tooth', 71, 4]];
  const model = (lines: typeof V1) => { let n = 0; return { parts: lines.map(([designation, name]) => ({ designation, name })), colors: COLORS, instances: lines.flatMap(([, , color, count], i) => Array.from({ length: count }, () => ({ id: String(++n), part: i, color, transform: M }))) }; };
  const web = (path: string, as: Who | null, init: RequestInit = {}) => { const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`); return app.request(`http://lefa.local${path}`, { ...init, headers }); };
  const rpcRaw = async (fn: string, args: unknown[], as: Who | null) => { const r = await web(`/api/rpc/part-checks/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } }); return { status: r.status, body: wire.decode<{ data?: any; notFound?: boolean }>(await r.text()) }; }; // eslint-disable-line @typescript-eslint/no-explicit-any
  // 이 파일의 숫자는 평균 기준으로 쓰여 있어 평균을 분명히 넘긴다 (기본 기준은 수량 기준 부품가 — 마지막 두 시험 근처에서 따로 본다)
  const estimate = (as: Who | null = who.maker, rev = v1) => rpcRaw('estimateWorkCost', [project, rev, 'average'], as);
  const load = async (basis?: string) => wire.decode<{ data: any }>(await (await web(`/api/load/studio-project?${new URLSearchParams({ __p: JSON.stringify({ id: project }), __path: `/studio/projects/${project}`, ...(basis ? { basis } : {}) })}`, who.maker)).text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
  const editor = (basis = 'average') => load(basis); // 기준을 안 넘기면 평균 (load()는 기본 기준)
  const asked: string[] = []; let delay = 0;
  // 새것 평균 0.25 · 싼 lot [2×0.10, 3×0.12, 4×0.20], 중고 평균 0.15 · 싼 lot [3×0.05, 3×0.08]. thinUsed면 중고는 얇다: [2×0.05, 4×0.90] (중고만 쓰면 새것보다 비싸다). price는 새것 가격에 곱하는 값 (시세가 바뀌었다고 치는 용도)
  let price = 1; let thinUsed = false;
  const bricklink = (stock: (item: string) => number) => bl.setBricklinkFetch(async (input) => {
    const u = new URL(String(input)); const item = decodeURIComponent(u.pathname.split('/PART/')[1]!.split('/')[0]!); const cond = u.searchParams.get('new_or_used'); asked.push(`${item}:${u.searchParams.get('color_id')}:${cond}`);
    const qty = stock(item); const used = cond === 'U'; const k = used ? 1 : price;
    const lots = used ? (thinUsed ? [[2, 0.05], [4, 0.9]] : [[3, 0.05], [3, 0.08]]) : [[4, 0.2], [2, 0.1], [3, 0.12]];
    return Response.json({ meta: { code: 200, message: 'OK' }, data: { qty_avg_price: String((used ? 0.15 : 0.25) * k), min_price: String((used ? 0.05 : 0.1) * k), unit_quantity: Math.ceil(qty / 40), total_quantity: qty,
      price_detail: lots.map(([quantity, unit]) => ({ quantity, unit_price: String(unit! * k) })) } });
  });
  const reset = async () => { asked.length = 0; price = 1; thinUsed = false; await limits.resetLimits('estimate'); await limits.resetLimits('price-plan:'); await limits.resetLimits('estimate-refresh:'); await db.delete(t.marketCalls); await db.delete(t.partConditions); await db.delete(t.workPricePlans); await db.delete(t.marketQuotes); await db.delete(t.marketColors); };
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
  afterAll(async () => { bl?.setBricklinkFetch(null); for (const k of ['MARKET_PROVIDER', 'MARKET_DAILY_BUDGET', 'BRICKLINK_CONSUMER_KEY', 'BRICKLINK_CONSUMER_SECRET', 'BRICKLINK_TOKEN', 'BRICKLINK_TOKEN_SECRET']) delete process.env[k]; await limits?.resetLimits('estimate'); await limits?.resetLimits('price-plan:'); await limits?.resetLimits('estimate-refresh:'); });

  const refresh = (as: Who | null = who.maker, rev = v1, basis = 'lowest') => rpcRaw('refreshWorkCost', [project, rev, basis], as);
  const set = (part: string, color: number, cond: string | null) => rpcRaw('setPartCondition', [project, part, color, cond], who.maker);
  const setAll = (cond: string) => rpcRaw('setAllPartConditions', [project, cond], who.maker);
  const total = async (basis = 'lowest') => (await editor(basis)).parts.estimate.total as number;
  const hits = async () => Number((await db.execute(o.sql`select count(*)::int as n from rate_hits where key = ${`estimate-refresh:${project}`}`) as unknown as { n: number }[])[0]!.n);
  const MIN = 60_000;

  it('only the owner can refresh: others get 404, a logged-out person is asked to log in, only the current version counts — and none of that asks BrickLink or uses the interval', async () => {
    await reset(); bricklink(() => 5000);
    expect((await refresh(who.visitor)).body.notFound).toBe(true);
    expect((await rpcRaw('refreshWorkCost', ['not-a-uuid', v1], who.maker)).body.notFound).toBe(true);
    expect((await refresh(null)).body.data).toEqual({ error: 'Log in first.' });
    expect((await refresh(who.maker, '00000000-0000-4000-8000-000000000000')).body.data).toEqual({ error: 'This version isn’t the current one. Reload the page.' });
    expect(asked).toEqual([]); expect(await hits()).toBe(0); expect((await editor()).parts.refreshAt).toBeNull();
  });

  it('asks again for prices that are still fresh (the normal calculation would not), recalculates the values, and returns when it can be pressed next', async () => {
    await reset(); bricklink(() => 5000);
    await estimate(); const first = await total('lowest'); asked.length = 0;
    expect((await estimate()).body.data).toMatchObject({ ok: true, message: 'Prices are already up to date.', counts: { asked: 0 } }); expect(asked).toEqual([]); // 24시간 안: 다시 묻지 않는다
    price = 2; // 그 사이 시세가 두 배가 됐다
    const r = (await refresh()).body.data;
    expect(r).toMatchObject({ ok: true, message: 'Prices updated.', counts: { asked: 2 } }); // 3001 · 3648 새것 — 이미 받은 것도 다시
    expect(asked.sort()).toEqual(['3001:5:N', '3648:86:N']);
    expect(Date.parse(r.refreshAt) - Date.now()).toBeGreaterThan(59 * MIN); expect(Date.parse(r.refreshAt) - Date.now()).toBeLessThanOrEqual(60 * MIN);
    expect(await total('lowest')).toBeGreaterThan(first * 1.9); // 값이 새로 계산됐다
    expect((await editor()).parts.refreshAt).toBe(r.refreshAt); // Parts 탭이 같은 시각을 읽어 단추를 잠근다
  });

  it('refuses a second refresh for the same work inside the interval — on the server — and says when it opens; another work is not affected', async () => {
    asked.length = 0; const hitsBefore = await hits();
    const r = (await refresh()).body.data;
    expect(r).toMatchObject({ error: 'You refreshed the prices a moment ago.', reason: 'cooldown' }); expect(Date.parse(r.refreshAt)).toBeGreaterThan(Date.now());
    expect(asked).toEqual([]); expect(await hits()).toBe(hitsBefore);
    // 간격은 작품마다 센다: 다른 작품의 키는 따로다
    expect(await (await import('../src/lib/parts/estimate-refresh')).refreshEndsAt('00000000-0000-4000-8000-000000000000')).toBeNull();
  });

  it('opens again after the interval (the hour counts from the last refresh)', async () => {
    await db.execute(o.sql`update rate_hits set at = now() - interval '59 minutes' where key = ${`estimate-refresh:${project}`}`);
    expect((await refresh()).body.data).toMatchObject({ reason: 'cooldown' }); const left = Date.parse((await editor()).parts.refreshAt) - Date.now(); expect(left).toBeGreaterThan(0); expect(left).toBeLessThanOrEqual(MIN);
    await db.execute(o.sql`update rate_hits set at = now() - interval '61 minutes' where key = ${`estimate-refresh:${project}`}`);
    expect((await editor()).parts.refreshAt).toBeNull(); asked.length = 0;
    expect((await refresh()).body.data).toMatchObject({ ok: true, counts: { asked: 2 } }); expect(asked).toHaveLength(2);
    expect((await editor()).parts.refreshAt).not.toBeNull();
  });

  it('the interval is exact: 3598 s ago is still closed, 3600 s ago is open', async () => {
    const key = `estimate-refresh:${project}`;
    await db.execute(o.sql`update rate_hits set at = now() - interval '3598 seconds' where key = ${key}`);
    asked.length = 0; expect((await refresh()).body.data).toMatchObject({ reason: 'cooldown' }); expect(asked).toEqual([]);
    expect((await editor()).parts.refreshAt).not.toBeNull();
    await db.execute(o.sql`update rate_hits set at = now() - interval '3600 seconds' where key = ${key}`);
    expect((await editor()).parts.refreshAt).toBeNull();
    expect((await refresh()).body.data).toMatchObject({ ok: true }); expect(asked).toHaveLength(2);
  });

  it('two refreshes at the same moment use the interval once: BrickLink is asked for one round only', async () => {
    await db.execute(o.sql`delete from rate_hits where key = ${`estimate-refresh:${project}`}`); asked.length = 0;
    const both = await Promise.all([refresh(), refresh()]);
    expect(await hits()).toBe(1); expect(asked).toHaveLength(2); // 2 품목 × 1회 (두 번 묻지 않는다)
    for (const r of both) expect(r.body.data.ok === true || r.body.data.reason === 'cooldown').toBe(true);
    expect((await refresh()).body.data).toMatchObject({ reason: 'cooldown' });
  });

  it('does not use up the interval when BrickLink was never asked (the day’s budget is gone) or when everything failed', async () => {
    await reset(); bricklink(() => 5000); process.env.MARKET_DAILY_BUDGET = '0';
    expect((await refresh()).body.data).toMatchObject({ reason: 'budget' }); expect(await hits()).toBe(0); expect((await editor()).parts.refreshAt).toBeNull();
    process.env.MARKET_DAILY_BUDGET = '100';
    bl.setBricklinkFetch(async () => { throw new Error('down'); });
    expect((await refresh()).body.data).toMatchObject({ reason: 'failed' }); expect(await hits()).toBe(0);
    bricklink(() => 5000);
    expect((await refresh()).body.data).toMatchObject({ ok: true }); expect(await hits()).toBe(1); // 이제 센다
  });

  it('new and used together is never dearer than new — thin used stock included — and a work saved as “used” before this change reads as new and used, not used only', async () => {
    await reset(); thinUsed = true; bricklink(() => 5000); await estimate();
    const asNew = await total('lowest');
    // 예전 방식 그대로 저장된 값: work_price_plans.cond = 'used' (마이그레이션 없음 — 읽는 쪽이 새것과 중고 포함으로 읽는다)
    await db.insert(t.workPricePlans).values({ projectId: project, cond: 'used' }).onConflictDoUpdate({ target: t.workPricePlans.projectId, set: { cond: 'used' } });
    // 중고 시세는 아직 안 물었다: 새것 매물로만 채운 값 (새것만과 같다 — 더 비싸지 않다)
    expect(await total('lowest')).toBeCloseTo(asNew, 6);
    const asked1 = (await setAll('used')).body.data; expect(asked1).toMatchObject({ ok: true, lookup: { asked: 2 } }); // 중고 시세를 묻는다 (새것은 다시 묻지 않는다)
    const both = await total('lowest');
    expect(asNew).toBeCloseTo(0.76 + 0.44, 4); // 3001 × 6: 새것 2×0.10 + 3×0.12 + 1×0.20 · 3648 × 4: 새것 2×0.10 + 2×0.12
    expect(both).toBeLessThan(asNew);
    expect(both).toBeCloseTo(0.54 + 0.3, 4); // 3001: 중고 2×0.05 + 새것 2×0.10 + 2×0.12 · 3648: 중고 2×0.05 + 새것 2×0.10
    // 중고만 썼다면 3001은 2 × 0.05 + 4 × 0.90 = 3.70으로 새것(0.76)보다 훨씬 비쌌을 것이다 — 그 선택지는 이제 없다
    const line = (await editor('lowest')).parts.lines.find((l: any) => l.part === '3001'); // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(line.cond).toBe('used'); expect(line.price.unit! * 6).toBeCloseTo(0.54, 4); expect(line.price.alt.used).toBeLessThanOrEqual(line.price.alt.new);
    // 평균 기준도 같다 (중고 평균 0.15 < 새것 평균 0.25)
    expect(await total('average')).toBeLessThanOrEqual(await (async () => { await setAll('new'); return total('average'); })());
    await setAll('new');
  });

  it('a purchase list line saved as “used” before this change is read as new and used on the plan side too (list default and the line’s own pick)', async () => {
    const { createWantedList } = await import('../src/lib/wanted'); const snap = await import('../src/lib/parts/snapshot');
    const listId = await createWantedList(who.maker.id, { name: 'legacy used', basis: 'lowest' }, [{ part: '3001', color: 4, qty: 3, cond: 'used' }, { part: '3648', color: 71, qty: 2, cond: 'new' }, { part: '3023', color: 4, qty: 1 }] as never);
    await db.insert(t.wantedLineEdits).values({ listId, part: '3023', color: 4, condition: 'used' });
    const sn = await snap.currentSnapshot(listId, who.maker.id);
    const cond = (part: string) => sn.lines.find((l) => l.part === part)?.cond;
    expect([cond('3001'), cond('3648'), cond('3023')]).toEqual(['any', 'new', 'any']); // 같은 작품의 Parts 탭과 같은 읽기(used → any)
    expect((await snap.lineEdits(listId)).get('3023:4')?.condition).toBe('any');
    await db.delete(t.wantedLists).where(o.eq(t.wantedLists.id, listId));
  });

  it('a hand-made list (no saved basis) opens with the default basis; the basis is always in the hash; an old plan without it reads as out of date without an error', async () => {
    const { createWantedList } = await import('../src/lib/wanted'); const snap = await import('../src/lib/parts/snapshot'); const { PRICE_BASIS } = await import('../src/lib/parts/estimate-basis-config');
    const hand = await createWantedList(who.maker.id, { name: 'by hand' }, [{ part: '3001', color: 4, qty: 2 }] as never);
    const avg = await createWantedList(who.maker.id, { name: 'avg kept', basis: 'average' }, [{ part: '3001', color: 4, qty: 2 }] as never);
    const a = await snap.currentSnapshot(hand, who.maker.id); const b = await snap.currentSnapshot(avg, who.maker.id);
    expect(a.basis).toBe(PRICE_BASIS.default); expect(PRICE_BASIS.default).toBe('lowest'); expect(b.basis).toBe('average');
    expect(a.hash).not.toBe(b.hash); // 기준이 다르면 해시도 다르다 (평균일 때도 해시에 들어간다)
    expect(snap.planHashExtra({ ownedSubtracted: false, inventoryVersion: undefined, basis: undefined })).toMatchObject({ planBasis: 'lowest' });
    // 기준 칸이 없고 해시도 옛 방식인 계획: 에러 없이 "지금 입력과 다르다"
    const old = { ...a, takenAt: new Date().toISOString(), hash: 'oldhash0000000000' } as never; delete (old as { basis?: unknown }).basis;
    expect(await snap.planIsCurrent(hand, who.maker.id, old)).toBe(false);
    expect(await snap.planIsCurrent(hand, who.maker.id, { ...a, takenAt: new Date().toISOString() } as never)).toBe(true);
    await db.delete(t.wantedLists).where(o.inArray(t.wantedLists.id, [hand, avg]));
  });
});
