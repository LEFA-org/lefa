// 구매 계획이 Studio의 선택을 이어 받는다 (PRD v1 작업 03 · T05 · T06 · T09 · 줄 3 "Studio는 부족 수량 · 부품 · 색만 넘긴다") — lefa_test DB
// 방문자가 공개 작품으로 개인 계획을 만든다: 줄별 새것/중고 · 창작자가 확인한 번호 · 색 · 가격 기준 · 원래 수량이 목록과 계획에 남는다. 개인 계획은 본인만
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const viewer = vi.hoisted(() => ({ id: '' }));
vi.mock('@api/lib/auth', () => ({
  getViewer: async () => (viewer.id ? { id: viewer.id, email: 'x', handle: null, displayName: 'x', avatarKey: null, role: 'member' } : null),
  requireViewer: async () => ({ id: viewer.id }),
}));

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('personal plan inherits the Studio settings', () => {
  let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let parts: typeof import('../src/actions/parts'); let plans: typeof import('../src/actions/plans'); let run: typeof import('../src/lib/parts/plan'); let market: typeof import('../src/lib/parts/market');
  let app: typeof import('../src/server')['default']; let req: typeof import('../src/request'); let workBasis: typeof import('../src/lib/parts/work-basis'); let checks: typeof import('../src/lib/queries/part-checks'); let est: typeof import('../src/lib/parts/estimate');
  let maker = ''; let guest = ''; let stranger = ''; let project = ''; let rev = ''; let storage = '';
  const stamp = Date.now();
  const M = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  type PlanT = import('../src/lib/parts/optimize').Plan;

  beforeAll(async () => {
    storage = mkdtempSync(join(tmpdir(), 'lefa-inherit-')); process.env.STORAGE_DIR = storage; process.env.MARKET_PROVIDER = 'fake';
    mkdirSync(join(storage, 'catalog'), { recursive: true });
    writeFileSync(join(storage, 'catalog/ldraw.json'), JSON.stringify({ builtAt: '', colors: { 0: ['Black', '#000000'], 4: ['Red', '#C91A09'], 71: ['Light Bluish Grey', '#A0A5A9'] },
      parts: { '3001': ['Brick 2 x 4', '3001', null], '3023': ['Plate 1 x 2', '3023', null], '3024': ['Plate 1 x 1', '3024', null] } }));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db'));
    parts = await import('../src/actions/parts'); plans = await import('../src/actions/plans'); run = await import('../src/lib/parts/plan'); market = await import('../src/lib/parts/market');
    req = await import('../src/request'); workBasis = await import('../src/lib/parts/work-basis'); checks = await import('../src/lib/queries/part-checks'); est = await import('../src/lib/parts/estimate');
    ({ default: app } = await import('../src/server'));
    market.setFxFetch(async () => Response.json({ amount: 1, base: 'USD', date: '2026-12-19', rates: { KRW: 1300, EUR: 0.9, GBP: 0.8, JPY: 150, CAD: 1.4, AUD: 1.5 } }));
    const mk = async (name: string) => { const [u] = await db.insert(t.users).values({ email: `inh-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning(); await db.insert(t.profiles).values({ userId: u!.id, displayName: name }); return u!.id; };
    maker = await mk('maker'); guest = await mk('guest'); stranger = await mk('stranger');
    const [p] = await db.insert(t.projects).values({ ownerId: maker, slug: `inh-${stamp}`, title: 'Inherit me', permissions: t.DEFAULT_PERMISSIONS, status: 'published', publishedAt: new Date() }).returning(); project = p!.id;
    const key = `packages/${project}/v1`; mkdirSync(join(storage, key), { recursive: true });
    const lines: [string, number, number][] = [['3001', 4, 10], ['3023', 4, 6]]; let n = 0;
    writeFileSync(join(storage, key, 'parts.json'), JSON.stringify({ parts: lines.map(([designation]) => ({ designation, name: designation })), colors: [{ code: 4, name: 'Red', rgb: '#C91A09' }],
      instances: lines.flatMap(([, color, count], i) => Array.from({ length: count }, () => ({ id: String(++n), part: i, color, transform: M }))) }));
    const [rv] = await db.insert(t.revisions).values({ projectId: project, number: 1, source: 'litor', sourceFileKey: 'x', sourceFileName: 'm.litor', status: 'ready', packageKey: key, partCount: 16, publishedAt: new Date() }).returning(); rev = rv!.id;
    await db.update(t.projects).set({ currentRevisionId: rev }).where(o.eq(t.projects.id, project));
    // 창작자가 Studio에서 정한 것: 3001은 중고로, 3023은 BrickLink 3024 · 검정(11)으로 고쳤다, 가격 기준은 수량 기준 부품가
    await db.insert(t.partConditions).values({ projectId: project, part: '3001', color: 4, cond: 'used' });
    await db.insert(t.partOverrides).values({ projectId: project, part: '3023', color: 4, item: '3024', blColor: 11, originalItem: '3023', originalColor: 5 });
    await workBasis.setWorkBasis(project, 'lowest');
    // 방문자는 3001 빨강 4개를 갖고 있다
    await db.insert(t.inventoryItems).values({ userId: guest, part: '3001', color: 4, qty: 4, source: 'manual' });
  });
  afterAll(() => { delete process.env.MARKET_PROVIDER; market.setFxFetch(null); });

  const makeList = async () => {
    viewer.id = guest;
    try { await parts.createWantedFromProject(project, rev, 'plan'); } catch (e) { if (e instanceof req.Redirect) return e.url.split('/')[3]!; throw e; }
    throw new Error('no redirect');
  };
  const go = async (listId: string, prefs?: Record<string, unknown>) => {
    const r = await plans.startPlan(listId, prefs, 'USD'); expect(r?.ok).toBe(true);
    await db.update(t.jobs).set({ status: 'done' }).where(o.sql`${t.jobs.payload}->>'planId' = ${r!.planId!}`);
    await run.runPlan(r!.planId!);
    return (await db.select().from(t.wantedPlans).where(o.eq(t.wantedPlans.id, r!.planId!)))[0]!;
  };
  let listId = '';

  it('the list made from the work carries the creator’s choices, not just the missing quantity', async () => {
    listId = await makeList();
    const [l] = await db.select().from(t.wantedLists).where(o.eq(t.wantedLists.id, listId));
    expect(l).toMatchObject({ ownedSubtracted: true, basis: 'lowest', ownerId: guest });
    const lines = await db.select().from(t.wantedLines).where(o.eq(t.wantedLines.listId, listId));
    const by = (part: string) => lines.find((x) => x.part === part)!;
    // 3001: 10개 중 내 4개를 뺀 6개가 목록 · 원래 수량 10 · 줄별 중고. 3023: 창작자가 고친 번호 · 색
    expect(by('3001')).toMatchObject({ qty: 6, required: 10, cond: 'any', blItem: null }); // 작품에 저장된 'used'는 "새것과 중고 포함" — 중고만이 아니라 'any'로 복사한다
    expect(by('3023')).toMatchObject({ qty: 6, required: 6, cond: null, blItem: '3024', blColor: 11 });
  });

  it('the plan keeps them: used for the line, the corrected number and colour, the work’s basis, 4 of 10 are mine and not subtracted again', async () => {
    const p = await go(listId);
    expect([p.status, p.error]).toEqual(['ready', null]);
    expect(p.snapshot).toMatchObject({ basis: 'lowest', ownedSubtracted: true, inventoryVersion: expect.any(String) });
    const plan = p.plan as PlanT;
    const brick = plan.lines.find((l) => l.part === '3001')!; const plate = plan.lines.find((l) => l.part === '3023')!;
    expect([brick.need, brick.ownSame, brick.buys.reduce((s, b) => s + b.qty, 0)]).toEqual([10, 4, 6]);
    expect(brick.buys.every((b) => b.condition === 'U')).toBe(true); // 기본(새것만) 계획이어도 창작자가 중고로 정한 줄은 중고
    expect(plate.buys.map((b) => [b.itemId, b.blColor])).toEqual([['3024', 11]]);
    expect(plan.totals).toMatchObject({ pieces: 16, ownedPieces: 4, buyPieces: 12 });
    // 같은 계획이 내보내기에도 같은 번호 · 색 · 상태로 나간다
    const xml = await (await app.request(`/api/wanted/${listId}/plan.xml?which=all`)).text();
    expect(xml).toMatch(/<ITEMID>3024<\/ITEMID>\s*<COLOR>11<\/COLOR>/);
    expect(xml).not.toMatch(/MAXPRICE/); // 상한가는 기본으로 꺼져 있다
  });

  it('turning my parts off restores the original quantities, and the total matches the work’s estimate on the same prices', async () => {
    const p = await go(listId, { useMyParts: false });
    const plan = p.plan as PlanT;
    expect(plan.totals).toMatchObject({ pieces: 16, ownedPieces: 0, buyPieces: 16 });
    expect(plan.lines.find((l) => l.part === '3001')!.need).toBe(10);
    // Studio와 같은 줄 · 같은 상태 · 같은 번호 · 같은 기준 · 같은 시세(캐시)로 계산한 값
    const bom = await (await import('../src/lib/queries/project')).bom(rev);
    const { lines } = await checks.checkedLines(project, bom!.lines);
    const price = await checks.pricePlanOf(project);
    const studio = await est.quickEstimateRows(checks.estimateLines(lines, price), 'USD', price.basis);
    expect(plan.totals.cost).toBeCloseTo(studio.estimate.total!, 2);
  });

  it('a later change of the work’s basis does not rewrite a plan that was already made, and the list keeps the basis it copied', async () => {
    await workBasis.setWorkBasis(project, 'average');
    const [l] = await db.select().from(t.wantedLists).where(o.eq(t.wantedLists.id, listId));
    expect(l!.basis).toBe('lowest');
    const [latest] = await db.select().from(t.wantedPlans).where(o.eq(t.wantedPlans.listId, listId)).orderBy(o.desc(t.wantedPlans.createdAt)).limit(1);
    expect(latest!.snapshot!.basis).toBe('lowest');
    expect((await import('../src/lib/parts/snapshot')).planIsCurrent).toBeTypeOf('function');
    expect(await (await import('../src/lib/parts/snapshot')).planIsCurrent(listId, guest, latest!.snapshot)).toBe(true);
    await workBasis.setWorkBasis(project, 'lowest');
  });

  it('the data download carries the new list fields and the work’s basis; deleting the account removes them', async () => {
    const ex = await import('../src/lib/data-export'); const storageLib = await import('../src/lib/storage'); const { strFromU8, unzipSync } = await import('fflate'); const { readFileSync } = await import('node:fs');
    const e = await ex.requestExport(guest); await ex.buildExport(e.id);
    const files = unzipSync(new Uint8Array(readFileSync(storageLib.storagePath(`exports/${guest}/${e.id}.zip`))));
    const data = JSON.parse(strFromU8(files['lefa-data.json']!));
    const list = data.wantedLists.find((l: { name: string }) => l.name.startsWith('Inherit me'));
    expect(list.price_basis).toBe('lowest');
    expect(list.lines).toEqual(expect.arrayContaining([expect.objectContaining({ part: '3001', requiredQty: 10, condition: 'any' }), expect.objectContaining({ part: '3023', blItem: '3024', blColor: 11 })]));
  });

  it('only the creator saves the work’s price basis; a bad value is refused; the public estimate follows the saved basis and a made plan stays', async () => {
    const act = await import('../src/actions/part-checks');
    viewer.id = stranger; await expect(act.setWorkPriceBasis(project, 'average')).rejects.toThrow();
    viewer.id = guest; await expect(act.setWorkPriceBasis(project, 'average')).rejects.toThrow();
    viewer.id = maker;
    expect(await act.setWorkPriceBasis(project, 'cheapest')).toMatchObject({ error: expect.any(String) });
    expect((await checks.pricePlanOf(project)).basis).toBe('lowest');
    expect(await act.setWorkPriceBasis(project, 'average')).toMatchObject({ ok: true });
    expect((await checks.pricePlanOf(project)).basis).toBe('average');
    const [lst] = await db.select({ basis: t.wantedLists.basis }).from(t.wantedLists).where(o.eq(t.wantedLists.ownerId, guest)); expect(lst!.basis).toBe('lowest'); // 만들어 둔 목록은 그대로
    expect(await act.setWorkPriceBasis(project, 'lowest')).toMatchObject({ ok: true });
  });

  it('my purchase list uses the colour I picked, not the creator’s (same rule as the plan’s list)', async () => {
    viewer.id = guest;
    await db.insert(t.bomColorChoices).values({ userId: guest, revisionId: rev, part: '3001', color: 4, chosenColor: 71 });
    try {
      const items = await parse(`/api/projects/${project}/missing?all=1&format=bricklink&what=need&rev=${rev}`);
      const brick = items.filter((i) => i.itemId === '3001' || i.color === 86); // 3001은 LDraw 71(밝은 청회색) → BrickLink 86
      expect(brick.length).toBeGreaterThan(0);
      expect(items.some((i) => i.itemId === '3001' && i.color === 5)).toBe(false); // 창작자의 원래 색(빨강 5)으로 나가지 않는다
    } finally { await db.delete(t.bomColorChoices).where(o.eq(t.bomColorChoices.userId, guest)); }
  });

  it('received pieces are not counted as mine: full = required − received', async () => {
    const listId = await makeList();
    await db.update(t.wantedLines).set({ received: 2 }).where(o.and(o.eq(t.wantedLines.listId, listId), o.eq(t.wantedLines.part, '3001')));
    const snap = await (await import('../src/lib/parts/snapshot')).currentSnapshot(listId, guest);
    // 필요 10, 내 부품 4 → 목록 6, 이미 받은 2 → 남은 4. 다시 세는 "원래 수량"은 10이 아니라 8 (받은 2는 이미 산 것)
    expect(snap.lines.find((l) => l.part === '3001')).toMatchObject({ qty: 4, full: 8 });
  });

  it('works made before the basis was saved open on average, new ones on the default', async () => {
    const [legacy] = await db.insert(t.projects).values({ ownerId: maker, slug: `inh-old-${stamp}`, title: 'Old', permissions: t.DEFAULT_PERMISSIONS }).returning();
    expect((await checks.pricePlanOf(legacy!.id)).basis).toBe((await import('../src/lib/parts/estimate-basis-config')).PRICE_BASIS.default);
    await db.insert(t.workPricePlans).values({ projectId: legacy!.id, cond: 'new', basis: 'average' });
    expect((await checks.pricePlanOf(legacy!.id)).basis).toBe('average');
  });

  it('T09 · somebody else’s plan: no list, no plan, no file, no new plan', async () => {
    for (const who of [stranger, '']) {
      viewer.id = who;
      expect((await app.request(`/api/wanted/${listId}/plan.xml?which=all`)).status).toBe(who ? 404 : 401);
      expect((await app.request(`/api/wanted/${listId}/export`)).status).toBe(who ? 404 : 401);
      expect(await plans.startPlan(listId)).toEqual({ error: who ? 'That list is gone.' : 'Log in first.' });
    }
    // 계획 화면의 데이터도 남에게는 404
    const load = (as: string) => { viewer.id = as; return app.request(`/api/load/wanted-plan?${new URLSearchParams({ __p: JSON.stringify({ id: listId }), __path: `/library/wanted/${listId}/plan` })}`); };
    const wire = await import('../src/wire');
    for (const who of [stranger, maker]) { const r = await load(who); expect(wire.decode<{ notFound?: boolean; data?: unknown }>(await r.text())).toMatchObject({ notFound: true }); }
    const mine = wire.decode<{ notFound?: boolean }>(await (await load(guest)).text()); expect(mine.notFound).toBeUndefined();
    // 창작자도 방문자의 개인 목록은 못 본다
    viewer.id = maker;
    expect((await app.request(`/api/wanted/${listId}/plan.xml?which=all`)).status).toBe(404);
    // 공개 쪽 응답에는 개인 재고 · 개인 계획이 없다 (집계 가격과 창작자의 공개 기준뿐)
    const pub = await checks.publicChecks(project, (await (await import('../src/lib/queries/project')).bom(rev))!.lines);
    expect(JSON.stringify(pub)).not.toMatch(/inventory|ownedSubtracted|snapshot|wantedPlan/i);
    expect(JSON.stringify(pub)).not.toMatch(/"ownedQty":[1-9]/); // 공개 응답에 보유 수량이 섞이지 않는다
    viewer.id = guest;
  });

  // ── 내보내기 (작업 06 · T10): 작품 전체 / 내 구매 목록 / 구하기 어려운 부품 먼저 — 세 경로
  const parse = async (path: string) => { const { parseBrickLinkXml } = await import('../src/lib/parts/io'); const r = await app.request(path); expect(r.status).toBe(200); return parseBrickLinkXml(await r.text()).items; };
  const byKey = (xs: { itemId: string; color: number | null; condition: string; qty: number }[]) => { const m = new Map<string, number>(); for (const i of xs) m.set(`${i.itemId}:${i.color}:${i.condition}`, (m.get(`${i.itemId}:${i.color}:${i.condition}`) ?? 0) + i.qty); return [...m].sort(); };

  it('T10 · the two plan files add up to my purchase list, and nothing is twice', async () => {
    viewer.id = guest;
    // 3024(검정 · 새것)는 6개가 필요한데 7개만 판다 — 구하기 어려운 줄
    await db.update(t.marketQuotes).set({ quote: { unit: 0.1, min: 0.05, qty: 7, lots: 2, ladder: [[7, 0.1]] } }).where(o.and(o.eq(t.marketQuotes.itemId, '3024'), o.eq(t.marketQuotes.color, 11), o.eq(t.marketQuotes.condition, 'N')));
    await go(listId);
    const all = await parse(`/api/wanted/${listId}/plan.xml?which=all`); const rare = await parse(`/api/wanted/${listId}/plan.xml?which=rare`); const rest = await parse(`/api/wanted/${listId}/plan.xml?which=rest`);
    expect(rare.map((i) => i.itemId)).toEqual(['3024']); expect(rest.map((i) => i.itemId)).toEqual(['3001']);
    expect(byKey([...rare, ...rest])).toEqual(byKey(all)); // 품목 · 색 · 상태별 수량의 합이 같다 (중복 · 누락 없음)
    expect(rare.filter((r) => rest.some((x) => x.itemId === r.itemId && x.color === r.color && x.condition === r.condition))).toEqual([]);
    expect(byKey(all)).toEqual([['3001:5:used', 6], ['3024:11:new', 6]]);
    const sum = await (await app.request(`/api/wanted/${listId}/plan.xml?summary=1`)).json();
    expect(sum).toMatchObject({ all: { items: 2, qty: 12 }, rare: { items: 1, qty: 6 }, rest: { items: 1, qty: 6 }, splitMatches: true, overlap: 0 });
  });

  it('Studio export: the whole work, my purchase list (after my parts, approved mapping, creator’s new/used) and the two halves — no price column anywhere', async () => {
    viewer.id = guest;
    const q = (what: string, extra = '') => `/api/projects/${project}/missing?all=1&format=bricklink&what=${what}&rev=${rev}${extra}`;
    const whole = await parse(q('all')); const need = await parse(q('need'));
    // 작품 전체: 원본 수량 그대로 (내 부품 · 중고 선택을 섞지 않는다)
    expect(byKey(whole)).toEqual([['3001:5:any', 10], ['3024:11:any', 6]]);
    expect(byKey(need)).toEqual([['3001:5:any', 6], ['3024:11:new', 6]]); // 줄 상태 'used'(새것과 중고 포함)는 BrickLink 목록에서도 어느 상태든
    const rare = await parse(q('needrare')); const common = await parse(q('needcommon'));
    // 작품 전체를 가르는 예전 경로(내보내기 창)는 그대로 — 내 부품을 빼지 않는다
    expect(byKey([...await parse(q('rare')), ...await parse(q('common'))])).toEqual(byKey(whole));
    expect(byKey([...rare, ...common])).toEqual(byKey(need)); expect(rare.map((i) => i.itemId)).toEqual(['3024']);
    const xml = await (await app.request(q('need'))).text(); expect(xml).not.toMatch(/MAXPRICE/);
    expect(await (await app.request(q('needrare'))).text()).toMatch(/Don't import it together with the whole list/);
    expect(await (await app.request(q('need', '&summary=1'))).json()).toMatchObject({ what: 'need', personal: true, file: { items: 2, qty: 12 }, excluded: [], files: { all: { items: 2, qty: 12 }, rare: { items: 1, qty: 6 }, common: { items: 1, qty: 6 } }, splitMatches: true });
    // 내 구매 목록은 로그인해야 한다
    viewer.id = '';
    expect((await app.request(q('need'))).status).toBe(401);
    expect(byKey(await parse(q('all')))).toEqual(byKey(whole));
    viewer.id = guest;
  });
});
