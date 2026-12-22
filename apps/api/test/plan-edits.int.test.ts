// 구매 계획 준비 (09-07 · 08 · 09 · 10 · 11) — lefa_test DB: 줄 편집 · 스냅샷 · 오래된 계획, 대체 부품 승인 · 내보내기, 재고를 본 때, 총비용 근거, 캐시만의 어림값 · Build Ready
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
describe.skipIf(!url)('plan preparation', () => {
  let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let plans: typeof import('../src/actions/plans'); let edits: typeof import('../src/actions/plan-edits'); let run: typeof import('../src/lib/parts/plan');
  let app: typeof import('../src/server')['default']; let market: typeof import('../src/lib/parts/market'); let bl: typeof import('../src/lib/bricklink');
  let wantedPlan: typeof import('../src/loaders/wanted-plan'); let wanted: typeof import('../src/loaders/wanted');
  let snap: typeof import('../src/lib/parts/snapshot'); let est: typeof import('../src/lib/parts/estimate'); let ready: typeof import('../src/lib/parts/ready');
  let me = ''; let listId = ''; let storage = '';
  const stamp = Date.now();
  type Plan = import('../src/lib/parts/optimize').Plan;
  const args = (id: string) => ({ params: { id }, sp: {}, url: new URL('http://lefa.local/') });

  beforeAll(async () => {
    storage = mkdtempSync(join(tmpdir(), 'lefa-plan-edits-'));
    process.env.STORAGE_DIR = storage; process.env.MARKET_PROVIDER = 'fake';
    mkdirSync(join(storage, 'catalog'), { recursive: true });
    writeFileSync(join(storage, 'catalog/ldraw.json'), JSON.stringify({ builtAt: '', colors: { 0: ['Black', '#000000'], 4: ['Red', '#FF0000'], 71: ['Light Bluish Grey', '#A0A5A9'] },
      parts: { '3001': ['Brick 2 x 4', '3001', null], '3023': ['Plate 1 x 2', '3023', null], '3023b': ['Plate 1 x 2 with Groove', '3023b', null], '3069b': ['Tile 1 x 2', '3069b', null], '3004': ['Brick 1 x 2', '3004', null] } }));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db'));
    plans = await import('../src/actions/plans'); edits = await import('../src/actions/plan-edits'); run = await import('../src/lib/parts/plan'); market = await import('../src/lib/parts/market'); bl = await import('../src/lib/bricklink');
    wantedPlan = await import('../src/loaders/wanted-plan'); wanted = await import('../src/loaders/wanted'); snap = await import('../src/lib/parts/snapshot'); est = await import('../src/lib/parts/estimate'); ready = await import('../src/lib/parts/ready');
    market.setFxFetch(async () => Response.json({ amount: 1, base: 'USD', date: '2026-11-30', rates: { KRW: 1300, EUR: 0.9, GBP: 0.8, JPY: 150, CAD: 1.4, AUD: 1.5 } }));
    ({ default: app } = await import('../src/server'));
    const [u] = await db.insert(t.users).values({ email: `pe-${stamp}@t.local`, passwordHash: 'x' }).returning(); me = u!.id; viewer.id = me;
    await db.insert(t.profiles).values({ userId: me, displayName: 'Prep' });
    const [p] = await db.insert(t.projects).values({ ownerId: me, slug: `pe-${stamp}`, title: 'Prep me', permissions: t.DEFAULT_PERMISSIONS }).returning();
    const key = `packages/${p!.id}/v1`; mkdirSync(join(storage, key), { recursive: true });
    // 빨강 2×4 열 개 중 여섯은 안에 묻혀 있다, 빨강 타일 넷은 겉에, 1×2 벽돌 다섯 (보이는 것)
    const inst = [...Array.from({ length: 10 }, (_, i) => ({ id: String(i + 1), part: 0, color: 4, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, i * 20, 0, 0, 1] })),
      ...Array.from({ length: 4 }, (_, i) => ({ id: String(i + 11), part: 1, color: 4, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 24, i * 20, 1] })),
      ...Array.from({ length: 5 }, (_, i) => ({ id: String(i + 15), part: 2, color: 4, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 48, i * 20, 1] }))];
    writeFileSync(join(storage, key, 'parts.json'), JSON.stringify({ parts: [{ designation: '3001', name: 'Brick 2 x 4' }, { designation: '3069b', name: 'Tile 1 x 2' }, { designation: '3004', name: 'Brick 1 x 2' }], colors: [], instances: inst }));
    writeFileSync(join(storage, key, 'analysis.json'), JSON.stringify({ estimate: true, weight_g: 0, center_of_mass: [0, 0, 0], visibility: { method: 'rays-v1', directions: 64, ray_spacing_mm: 1.6, instances: Object.fromEntries(inst.map((x, i) => [x.id, i < 6 ? 0 : 0.5])) } }));
    const [rv] = await db.insert(t.revisions).values({ projectId: p!.id, number: 1, source: 'litor', sourceFileKey: 'x', sourceFileName: 'm.litor', status: 'ready', packageKey: key }).returning();
    const [l] = await db.insert(t.wantedLists).values({ ownerId: me, name: 'Prep — parts', projectId: p!.id, revisionId: rv!.id }).returning(); listId = l!.id;
    await db.insert(t.wantedLines).values([{ listId, part: '3001', color: 4, qty: 10 }, { listId, part: '3069b', color: 4, qty: 4 }, { listId, part: '3004', color: 4, qty: 5 }]);
  });
  afterAll(() => { delete process.env.MARKET_PROVIDER; bl.setBricklinkFetch(null); market.setFxFetch(null); });

  const go = async (prefs?: Record<string, unknown>, currency = 'KRW', now = true) => {
    const r = await plans.startPlan(listId, prefs, currency);
    expect(r?.error).toBeUndefined();
    await db.update(t.jobs).set({ status: 'done' }).where(o.sql`${t.jobs.payload}->>'planId' = ${r!.planId!}`); // 워커 대신 여기서 돌린다
    if (now) await run.runPlan(r!.planId!);
    return r!.planId!;
  };
  const rowOf = async (id: string) => (await db.select().from(t.wantedPlans).where(o.eq(t.wantedPlans.id, id)))[0]!;
  const line = (plan: Plan, part: string) => plan.lines.find((l) => l.part === part);

  it('the plan is computed from the edits made when it was started, and the list itself is untouched', async () => {
    // 3069b를 빼고, 2×4는 다섯 개만 새것으로, 1×2는 새것과 중고 포함으로 (옛 화면이 보내는 'used'도 any로 저장된다 — 중고만은 없다)
    expect(await edits.setLineEdit(listId, '3069b', 4, { excluded: true })).toEqual({ ok: true });
    expect(await edits.setLineEdit(listId, '3001', 4, { qty: 5, condition: 'new' })).toEqual({ ok: true });
    expect(await edits.setLineEdit(listId, '3004', 4, { condition: 'used' })).toEqual({ ok: true });
    expect((await db.select().from(t.wantedLineEdits).where(o.and(o.eq(t.wantedLineEdits.listId, listId), o.eq(t.wantedLineEdits.part, '3004'))))[0]!.condition).toBe('any');
    // 원래 줄은 그대로
    expect((await db.select().from(t.wantedLines).where(o.eq(t.wantedLines.listId, listId))).map((x) => [x.part, x.qty]).sort()).toEqual([['3001', 10], ['3004', 5], ['3069b', 4]]);
    const id = await go(undefined, 'KRW', false);
    // 워커가 돌기 전에 다시 고쳐도 계획은 누른 순간의 입력으로 계산한다
    await edits.setLineEdit(listId, '3069b', 4, { excluded: false });
    await run.runPlan(id);
    const p = await rowOf(id); const plan = p.plan as Plan;
    expect([p.status, p.error]).toEqual(['ready', null]);
    expect(plan.lines.map((l) => [l.part, l.need]).sort()).toEqual([['3001', 5], ['3004', 5]]);
    expect(p.snapshot).toMatchObject({ lines: [{ part: '3001', color: 4, qty: 5, cond: 'new' }, { part: '3004', color: 4, qty: 5, cond: 'any' }], left: [{ part: '3069b', color: 4, qty: 4, why: 'excluded' }] });
    // 줄의 조건은 이유와 함께 계획에 있다
    expect(line(plan, '3004')!.buys.length > 0 && line(plan, '3004')!.buys.every((b) => (b.condition === 'N' || b.condition === 'U') && !b.reasons.some((r) => r.text === 'You chose used for this line'))).toBe(true); // 중고만 고른 줄은 없다
    expect(line(plan, '3001')!.buys.every((b) => b.condition === 'N')).toBe(true);
    // 내보내기도 같은 입력: 3069b 없음
    const xml = await (await app.request(`/api/wanted/${listId}/plan.xml`)).text();
    expect(xml).toMatch(/<ITEMID>3001<\/ITEMID>/); expect(xml).not.toMatch(/3069b/);
    // 내 부품 반영: 확인된 같은 색 부품은 계획에서 빠진다 — 이 입력의 일부라서 바뀌면 오래된 계획이 된다
    expect(await snap.planIsCurrent(listId, me, p.snapshot)).toBe(false); // 3069b를 되돌렸다
    await edits.setLineEdit(listId, '3069b', 4, { excluded: true });
    expect(await snap.planIsCurrent(listId, me, p.snapshot)).toBe(true); // 같은 입력으로 돌아오면 다시 최신
    const d = (await wantedPlan.load(args(listId))) as { stale: boolean; plan: { snapshot: { lines: number; left: number } } };
    expect([d.stale, d.plan.snapshot.lines, d.plan.snapshot.left]).toEqual([false, 2, 1]);
    await db.insert(t.inventoryItems).values({ userId: me, part: '3004', color: 4, qty: 2, source: 'manual' });
    expect(((await wantedPlan.load(args(listId))) as { stale: boolean }).stale).toBe(true); // 내 부품이 달라졌다
    await db.delete(t.inventoryItems).where(o.eq(t.inventoryItems.userId, me));
    // 수량 · 조건을 기본으로 돌리면 편집 기록이 사라진다
    await edits.setLineEdit(listId, '3001', 4, { qty: 10, condition: null }); await edits.setLineEdit(listId, '3004', 4, { condition: null });
    expect((await db.select().from(t.wantedLineEdits).where(o.eq(t.wantedLineEdits.listId, listId))).map((x) => x.part)).toEqual(['3069b']);
    expect(((await wantedPlan.load(args(listId))) as { stale: boolean }).stale).toBe(true);
    expect(await edits.setLineEdit(listId, '3001', 4, { qty: -1 })).toMatchObject({ error: expect.stringMatching(/quantity/) });
    expect(await edits.setLineEdit(listId, 'nope', 4, { excluded: true })).toEqual({ error: 'That line is gone.' });
    // 모든 줄을 빼면 계획하지 않는다
    for (const [part] of [['3001'], ['3004']] as const) await edits.setLineEdit(listId, part, 4, { excluded: true });
    expect(await plans.startPlan(listId)).toMatchObject({ error: expect.stringMatching(/left out/) });
    await edits.resetLineEdits(listId);
    expect((await db.select().from(t.wantedLineEdits).where(o.eq(t.wantedLineEdits.listId, listId)))).toEqual([]);
  });

  it('shows the Wanted List state: what each line plans, what My parts cover, and a cached-only estimate that never counts an unknown price as 0', async () => {
    await db.insert(t.inventoryItems).values([{ userId: me, part: '3004', color: 4, qty: 3, source: 'manual' }, { userId: me, part: '3001', color: 4, qty: 9, source: 'bricklink', needsCheck: 'two matches' }]);
    await edits.setLineEdit(listId, '3004', 4, { qty: 4 }); await edits.setLineEdit(listId, '3069b', 4, { excluded: true });
    try {
      const { plan } = (await wanted.load(args(listId))) as { plan: Awaited<ReturnType<typeof import('../src/lib/parts/wanted-edits')['wantedPlanState']>> };
      expect(plan.lines['3004:4']).toMatchObject({ planQty: 4, left: null, covered: 3, edit: { qty: 4, excluded: false, condition: null } });
      expect(plan.lines['3069b:4']).toMatchObject({ planQty: 0, left: 'excluded', covered: 0 });
      expect(plan.lines['3001:4']).toMatchObject({ planQty: 10, covered: 0 }); // 확인이 필요한 내 부품은 덮지 않는다
      expect(plan.toBuy).toEqual({ lines: 2, pieces: 11 });
      expect(plan.input).toMatchObject({ lines: 2 + 0, left: 1 }); // 3001 · 3004 (3069b는 뺐다)
      // 어림값: 캐시에 있는 것만. 캐시가 비어 있으면 값이 없다 (0이 아니라 null)
      await db.delete(t.marketQuotes).where(o.eq(t.marketQuotes.source, 'fake'));
      const none = await est.quickEstimate([{ part: '3001', color: 4, qty: 7 }, { part: '3004', color: 4, qty: 2 }], 'KRW', 'average');
      expect(none).toMatchObject({ total: null, priced: 0, unknown: 2, unknownPieces: 9, noStock: 0 });
      await market.fetchMarket('fake', { colors: [], quotes: [{ itemId: '3001', blColor: 5, cond: 'N' }] });
      const some = await est.quickEstimate([{ part: '3001', color: 4, qty: 7 }, { part: '3004', color: 4, qty: 2 }], 'KRW', 'average');
      const unit = market.fakeMarket.quote('3001', 5, 'N', 'USD')!.unit * 1380; // 가짜 시세는 USD로 받아 환율(대략값)로 바꾼다
      expect(some).toMatchObject({ priced: 1, unknown: 1, unknownPieces: 2, pricedPieces: 7, fx: { from: 'builtin', rate: 1380 } });
      expect(some.total).toBeGreaterThan(0); expect(Math.abs(some.total! - Math.round(unit * 7))).toBeLessThan(50);
      expect(some.oldest).not.toBeNull();
    } finally {
      await db.delete(t.inventoryItems).where(o.eq(t.inventoryItems.userId, me)); await edits.resetLineEdits(listId);
    }
  });

  it('09-08: the estimate names the lines that are hard to find from stored stock only — none for sale is not "discontinued", unknown is left out', async () => {
    await db.delete(t.marketQuotes).where(o.eq(t.marketQuotes.source, 'fake'));
    const at = new Date(Date.now() - 3 * 3600_000); // FRESH_MS(7일) 안이라면 언제든: 날짜를 고정하면 시간이 지나며 오래된 시세가 된다
    const q = (itemId: string, quote: { unit: number; min: number | null; qty: number; lots: number } | null) => ({ source: 'fake' as const, itemId, color: 5, condition: 'N' as const, currency: 'USD', quote, fetchedAt: at });
    // 3001 · 7 필요: 5개뿐 → rare. 3004 · 2 필요: 100개지만 판매자 둘 → scarce. 3023: 파는 곳 없음. 3069b: 넉넉. 99999: 시세를 본 적 없음
    await db.insert(t.marketQuotes).values([q('3001', { unit: 0.1, min: null, qty: 5, lots: 2 }), q('3004', { unit: 0.1, min: null, qty: 100, lots: 2 }), q('3023', null), q('3069b', { unit: 0.1, min: null, qty: 5000, lots: 50 })]);
    const e = await est.quickEstimate([{ part: '3001', color: 4, qty: 7 }, { part: '3004', color: 4, qty: 2 }, { part: '3023', color: 4, qty: 1 }, { part: '3069b', color: 4, qty: 4 }, { part: '99999', color: 4, qty: 3 }], 'KRW', 'average');
    expect(e.hard.map((h) => [h.part, h.rarity])).toEqual([['3023', 'unavailable'], ['3001', 'rare'], ['3004', 'scarce']]);
    expect(e.hard[0]).toMatchObject({ name: 'Plate 1 x 2', colorName: 'Red', supply: null, lots: null, checkedAt: at.toISOString() });
    expect(e.hard[1]).toMatchObject({ supply: 5, lots: 2, qty: 7 });
    expect(e.unknown).toBe(1); expect(e.hard.some((h) => h.part === '99999' || h.part === '3069b')).toBe(false);
    expect(JSON.stringify(e)).not.toMatch(/discontinu/i);
    await db.delete(t.marketQuotes).where(o.eq(t.marketQuotes.source, 'fake'));
  });

  it('suggests substitutes, uses only the approved ones in the export, and keeps approvals per list', async () => {
    const id = await go({ visible: 'any' }); const raw = (await rowOf(id)).plan as Plan;
    const slots = raw.lines.flatMap((l) => l.buys.map((b) => ({ l, b }))).filter((x) => x.b.alts.length);
    expect(slots.length).toBeGreaterThan(0);
    const hid = slots.find((x) => x.b.hidden && x.b.alts.some((a) => a.kind === 'colour'))!;
    expect(hid).toBeTruthy();
    const alt = hid.b.alts.find((a) => a.kind === 'colour')!;
    expect(alt.diff).toMatchObject({ colourChanged: true, hidden: true, fromColour: 'Red' });
    const xmlOf = async () => (await app.request(`/api/wanted/${listId}/plan.xml`)).text();
    // 승인하기 전: 원래 색 그대로 (제안은 쓰이지 않는다)
    const before = await xmlOf();
    expect(before).not.toMatch(/You approved/);
    expect(await edits.setSubstitution(listId, hid.l.part, hid.l.color, true, 'nope:1')).toMatchObject({ error: expect.stringMatching(/no longer offered/) });
    expect(await edits.setSubstitution(listId, hid.l.part, hid.l.color, true, alt.id)).toEqual({ ok: true });
    const after = await xmlOf();
    expect(after).toMatch(/You approved a substitute: .* instead of Red/);
    expect(after).toMatch(new RegExp(`<ITEMID>${hid.b.itemId}</ITEMID>\\s*<COLOR>${alt.blColor}</COLOR>`));
    // 저장된 계획은 그대로, 승인은 따로 (사용자 · 목록 · 줄 · 자리)
    expect(((await rowOf(id)).plan as Plan).lines.find((l) => l.part === hid.l.part)!.buys.every((b) => !b.sub)).toBe(true);
    const [ap] = await db.select().from(t.wantedSubstitutions).where(o.eq(t.wantedSubstitutions.listId, listId));
    expect(ap).toMatchObject({ ownerId: me, part: hid.l.part, color: 4, hidden: true, altId: alt.id, kind: 'colour' });
    // 화면: 승인한 것이 적용되어 있고, 원래 것도 남아 있다. 합계 · 절감이 다시 계산된다
    const d = (await wantedPlan.load(args(listId))) as { plan: { plan: Plan }; summary: Record<string, { approved: number }> };
    const applied = d.plan.plan.lines.find((l) => l.part === hid.l.part)!.buys.find((b) => b.hidden)!;
    expect(applied.sub).toMatchObject({ altId: alt.id, kind: 'colour', from: { blColor: hid.b.blColor } });
    expect(d.summary.colour!.approved).toBe(1);
    expect(d.plan.plan.totals.cost!).toBeLessThan(raw.totals.cost!);
    expect(d.plan.plan.savings.hiddenColor).toBeGreaterThan(0);
    // 되돌리면 원래대로
    expect(await edits.setSubstitution(listId, hid.l.part, hid.l.color, true, null)).toEqual({ ok: true });
    expect(await xmlOf()).toBe(before);
    // 한 종류 한꺼번에 · 다른 사람은 승인할 수 없다
    const n = await edits.setSubstitutionsOfKind(listId, 'colour', true);
    expect(n).toMatchObject({ ok: true, message: expect.stringMatching(/^Approved \d+\.$/) });
    expect((await db.select().from(t.wantedSubstitutions).where(o.eq(t.wantedSubstitutions.listId, listId))).every((x) => x.kind === 'colour')).toBe(true);
    viewer.id = (await db.insert(t.users).values({ email: `pe-other-${stamp}@t.local`, passwordHash: 'x' }).returning())[0]!.id;
    try { expect(await edits.setSubstitution(listId, hid.l.part, hid.l.color, true, null)).toEqual({ error: 'That list is gone.' }); expect(await edits.setSubstitutionsOfKind(listId, 'colour', false)).toEqual({ error: 'That list is gone.' }); } finally { viewer.id = me; }
    expect((await db.select().from(t.wantedSubstitutions).where(o.eq(t.wantedSubstitutions.listId, listId))).length).toBeGreaterThan(0);
    await edits.setSubstitutionsOfKind(listId, 'colour', false);
    expect(await db.select().from(t.wantedSubstitutions).where(o.eq(t.wantedSubstitutions.listId, listId))).toEqual([]);
  });

  it('records what the total is based on: currency, rate and where it came from, and when the stock was seen', async () => {
    const id = await go({}, 'KRW'); const p = await rowOf(id); const plan = p.plan as Plan;
    expect(p.market).toMatchObject({ source: 'fake', fx: { from: 'builtin', date: null, rate: 1380 } });
    expect(p.market!.oldest).toEqual(expect.any(String)); expect(p.market!.newest).toEqual(expect.any(String));
    expect(Date.parse(p.market!.oldest!)).toBeLessThanOrEqual(Date.parse(p.market!.newest!));
    // 줄마다 재고를 본 때
    const seen = plan.lines.flatMap((l) => l.buys).filter((b) => b.unit !== null);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((b) => typeof b.checkedAt === 'string' && Date.parse(b.checkedAt) >= Date.parse(p.market!.oldest!) - 1000)).toBe(true);
    expect(JSON.stringify(plan)).not.toMatch(/discontinu/i);
    // ECB 환율이면 날짜와 함께 (BrickLink로 물은 계획)
    process.env.MARKET_PROVIDER = 'bricklink'; process.env.MARKET_DAILY_BUDGET = '50';
    Object.assign(process.env, { BRICKLINK_CONSUMER_KEY: 'ck', BRICKLINK_CONSUMER_SECRET: 'cs', BRICKLINK_TOKEN: 'tk', BRICKLINK_TOKEN_SECRET: 'ts' });
    bl.setBricklinkFetch(async (input) => Response.json({ meta: { code: 200, message: 'OK' }, data: new URL(String(input)).pathname.endsWith('/colors') ? [{ color_id: 86, quantity: 900 }] : { qty_avg_price: '0.2000', min_price: '0.0500', unit_quantity: 40, total_quantity: 5000 } }));
    try {
      await db.delete(t.marketFx);
      const q = await rowOf(await go({}, 'KRW'));
      expect(q.market).toMatchObject({ source: 'bricklink', fx: { from: 'ecb', date: '2026-11-30', rate: 1300 } });
      // 화면을 여는 것은 BrickLink에 묻지 않는다 (Build Ready · 어림값)
      let asked = 0; bl.setBricklinkFetch(async () => { asked++; throw new Error('must not call BrickLink'); });
      await db.update(t.marketFx).set({ fetchedAt: new Date(Date.now() - 3 * 86_400_000) }); market.setFxFetch(async () => { asked++; throw new Error('must not fetch rates'); });
      const e = await est.quickEstimate([{ part: '3001', color: 4, qty: 3 }], 'KRW', 'average');
      expect([asked, e.priced, e.fx]).toEqual([0, 1, { rate: 1300, date: '2026-11-30', from: 'ecb' }]);
      await wantedPlan.load(args(listId)); await wanted.load(args(listId));
      expect(asked).toBe(0);
    } finally { process.env.MARKET_PROVIDER = 'fake'; bl.setBricklinkFetch(null); market.setFxFetch(async () => Response.json({ amount: 1, base: 'USD', date: '2026-11-30', rates: { KRW: 1300, EUR: 0.9, GBP: 0.8, JPY: 150, CAD: 1.4, AUD: 1.5 } })); }
  });

  it('Build Ready: the denominator, unconfirmed quantities, and a cost that leaves unknown prices out instead of making them 0', async () => {
    await db.insert(t.inventoryItems).values([{ userId: me, part: '3004', color: 4, qty: 2, source: 'manual' }, { userId: me, part: '3023', color: 4, qty: 1, source: 'bricklink', needsCheck: 'two matches' }]);
    try {
      const mk = (part: string, need: number, have: number, similar = 0) => ({ part, color: 4, need, have, missing: need - have, similar, status: need === have ? 'have' as const : similar > 0 ? 'check' as const : 'missing' as const });
      const rows = [mk('3004', 5, 2), mk('3001', 10, 0), mk('3023', 6, 0, 1)];
      const summary = { needPieces: 21, havePieces: 2, missingPieces: 19, kinds: 3, haveKinds: 0, missingKinds: 2, checkKinds: 1 };
      const r = { rows: new Map(rows.map((x) => [`${x.part}:4`, x])), summary, owned: 10 };
      await db.delete(t.marketQuotes).where(o.eq(t.marketQuotes.source, 'fake'));
      await market.fetchMarket('fake', { colors: [], quotes: [{ itemId: '3001', blColor: 5, cond: 'N' }, { itemId: '3004', blColor: 5, cond: 'N' }] });
      const b = await ready.buildReady(me, r as never, { pdf: false, steps: 4 });
      expect(b).toMatchObject({ have: 2, need: 21, pct: 10, kinds: 3, missing: 19, missingKinds: 3, checkKinds: 1, checkPieces: 6, unconfirmedOwned: 1, instructions: { pdf: false, steps: 4 } });
      // 3023은 아직 시세를 못 봤다: 값이 있는 것(3004 · 3001)만 더하고 모르는 것은 센다
      expect(b.buy).toMatchObject({ priced: 2, unknown: 1, unknownPieces: 6, noStock: 0, pieces: 19, currency: 'KRW' });
      expect(b.buy!.total).toBeGreaterThan(0);
      const none = await ready.buildReady(me, { ...r, rows: new Map([['3023:4', rows[2]!]]) } as never, { pdf: true, steps: 0 });
      expect(none.buy).toMatchObject({ total: null, priced: 0, unknown: 1 }); // 아는 값이 없다 — 0이 아니다
    } finally { await db.delete(t.inventoryItems).where(o.eq(t.inventoryItems.userId, me)); }
  });
});
