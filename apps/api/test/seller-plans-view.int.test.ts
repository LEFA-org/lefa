// 판매자 인지 구매 계획 화면 계약(S4) 통합 테스트 — 가짜 판매자(fake): 카드 · 판매자 표 · 매장 링크, 배송지를 바꿔 다시 풀기, 승인 뒤 일관성, 소유자만, 플래그 꺼짐 = 예전 응답, 작품 Parts 탭 요약
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// 이 파일은 모사 서버 모드(판매자 조회 가능)로 돈다 — bricklink.ts가 읽기 전에
const viewer = vi.hoisted(() => ({ id: '' }));
vi.mock('@api/lib/auth', () => ({
  getViewer: async () => (viewer.id ? { id: viewer.id, email: 'x', handle: null, displayName: 'x', avatarKey: null, role: 'member' } : null),
  requireViewer: async () => ({ id: viewer.id }),
}));

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('seller-aware plans (screen contract)', () => {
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
  let view: typeof import('../src/lib/parts/seller-plans-view'); let wire: typeof import('../src/wire'); let edits: typeof import('../src/actions/plan-edits');
  const planOf = async (id: string) => (await db.select().from(t.wantedPlans).where(o.eq(t.wantedPlans.id, id)))[0]!;
  const mk = async () => {
    const r = await plans.startPlan(listId, undefined, 'KRW'); expect(r?.ok).toBe(true);
    await db.update(t.jobs).set({ status: 'done' }).where(o.sql`${t.jobs.payload}->>'planId' = ${r!.planId!}`);
    await run.runPlan(r!.planId!);
    return r!.planId!;
  };
  const runJob = async (id: string) => { process.env.SELLER_PLANS = '1'; await job.runSellerPlans(id); };
  type View = import('../src/lib/parts/seller-plans-view.logic').SellerPlansView;
  type Data = { sellerPlans?: View; plan: { plan: { variants?: unknown } | null; market: { sellers?: unknown } | null } | null };
  const ld = async (extra = '') => {
    wire ??= await import('../src/wire');
    return wire.decode<{ notFound?: boolean; data?: Data }>(await (await app.request(`/api/load/wanted-plan?${new URLSearchParams({ __p: JSON.stringify({ id: listId }), __path: `/library/wanted/${listId}/plan` })}${extra}`)).text());
  };
  const load = async (extra = '') => (await ld(extra)).data!;
  beforeEach(async () => {
    view ??= await import('../src/lib/parts/seller-plans-view'); edits ??= await import('../src/actions/plan-edits');
    view.clearSellerPlansViewCache();
    await (await import('../src/lib/limits')).resetLimits('seller-plans:');
    await db.delete(t.wantedSubstitutions).where(o.eq(t.wantedSubstitutions.listId, listId));
  });

  it('flag off: the response has no sellerPlans key at all and no stored seller data — even when a previous run stored some', async () => {
    const id = await mk(); await runJob(id);
    expect((await planOf(id)).market).toHaveProperty('sellers');
    delete process.env.SELLER_PLANS;
    const d = await load();
    expect(Object.keys(d)).not.toContain('sellerPlans');
    expect(d.plan!.plan).not.toHaveProperty('variants'); expect(d.plan!.market!.sellers).toBeUndefined();
  });

  it('flag on, before the job runs: state queued/off with no cards; after: three cards, recommended = balanced', async () => {
    process.env.SELLER_PLANS = '1';
    const id = await mk();
    const early = (await load()).sellerPlans!;
    expect(early).toMatchObject({ state: 'queued', plans: [], rows: {} });
    await runJob(id);
    const sp = (await load()).sellerPlans!;
    expect(sp.state).toBe('ready'); expect(sp.currency).toBe('KRW'); expect(sp.dest).toBe('KR'); expect(sp.destDefault).toBe('KR');
    expect(sp.destinations).toEqual(['KR', 'US', 'other']);
    expect(sp.recommended).toBe('balanced');
    expect(sp.plans.map((c) => [c.id, c.recommended])).toEqual([['cheapest', false], ['fewest', false], ['balanced', true]]);
    const [a, b, c] = sp.plans;
    expect(a!.parts).toBeLessThanOrEqual(b!.parts); expect(b!.sellers).toBeLessThanOrEqual(a!.sellers); expect(c!.total).toBeLessThanOrEqual(Math.min(a!.total, b!.total));
    for (const card of sp.plans) {
      expect(card.total).toBeCloseTo(card.parts + card.fill + card.ship + card.fee + (card.tax ?? 0), 3);
      expect(card.parcels).toBe(card.sellers); expect(card.short).toEqual({ lines: 0, pieces: 0 });
    }
    expect(sp.coverage).toMatchObject({ groups: 6, of: 6, unreached: { groups: 0, parts: 0 } });
    expect(sp.coverage.shipsExcluded.sellers).toBeGreaterThanOrEqual(0);
    expect(sp.weights).toMatchObject({ of: 6 }); expect(sp.progress).toBeNull();
  });

  it('seller table: per plan, per seller with the store link, per lot links store.bricklink.com/<seller>?itemID=<lot>, totals add up to the card', async () => {
    const id = await mk(); await runJob(id);
    const sp = (await load()).sellerPlans!;
    for (const card of sp.plans) {
      const rows = sp.rows[card.id]!;
      expect(rows).toHaveLength(card.sellers);
      expect(rows.reduce((n, r) => n + r.total, 0)).toBeCloseTo(card.total, 2);
      expect(rows.reduce((n, r) => n + r.parts, 0)).toBeCloseTo(card.parts, 2);
      expect(rows.filter((r) => r.shipBasis === 'estimated').length).toBe(card.shipEstimated);
      for (const r of rows) {
        expect(r.shipRoute !== null).toBe(r.shipBasis === 'estimated'); // 추정 배송은 어느 경로표의 값인지 알려 준다
        expect(r.href).toBe(`https://store.bricklink.com/${encodeURIComponent(r.seller)}`);
        expect(r.lots.length).toBeGreaterThan(0);
        for (const l of r.lots) expect(l.href).toBe(l.lot ? `https://store.bricklink.com/${encodeURIComponent(r.seller)}?itemID=${l.lot}` : r.href);
        expect(r.lots.reduce((n, l) => n + l.qty, 0)).toBe(r.pieces);
      }
    }
    // 그룹의 수량은 계획의 수요와 같다 (A 기준)
    const total = sp.rows.cheapest!.reduce((n, r) => n + r.pieces, 0);
    expect(total).toBe(20 + 30 + 40 + 50 + 60 + 70);
  });

  it('the screen figures equal what the job stored (same pure function), and the same input gives the same output', async () => {
    const id = await mk(); await runJob(id);
    const stored = ((await planOf(id)).plan as { variants: { result: Record<'cheapest' | 'fewest' | 'balanced', { landed: { total: number; sellers: number } }> } }).variants.result;
    const a = (await load()).sellerPlans!; const b = (await load()).sellerPlans!;
    expect(a).toEqual(b);
    for (const c of a.plans) { expect(c.total).toBeCloseTo(stored[c.id].landed.total / 1e6, 4); expect(c.sellers).toBe(stored[c.id].landed.sellers); }
  });

  it('destination query: recomputes from the raw data in memory only (nothing stored), caches by plan · destination', async () => {
    const id = await mk(); await runJob(id);
    const before = JSON.stringify([(await planOf(id)).plan, (await planOf(id)).market]);
    const kr = (await load()).sellerPlans!;
    const us = (await load('&dest=US')).sellerPlans!;
    expect(us.dest).toBe('US'); expect(us.destDefault).toBe('KR');
    expect(['not_included', 'estimated_origin']).toContain(us.plans.find((c) => c.id === 'balanced')!.taxNote); expect(kr.plans.find((c) => c.id === 'balanced')!.taxNote).toBe('estimated');
    expect(us.plans.find((c) => c.id === 'balanced')!.total).not.toBe(kr.plans.find((c) => c.id === 'balanced')!.total);
    const other = (await load('&dest=other')).sellerPlans!;
    expect(other.dest).toBeNull(); expect(other.plans.find((c) => c.id === 'balanced')!.shipEstimated).toBe(other.plans.find((c) => c.id === 'balanced')!.sellers); // 조건을 모르는 나라: 전부 추정
    expect((await load('&dest=us')).sellerPlans).toEqual(us); // 소문자도 같은 나라
    expect((await load('&dest=zz9')).sellerPlans).toEqual(kr); // 잘못된 값은 기본값
    expect(view.sellerPlansViewCacheSize()).toBe(3); // KR · US · other
    expect(JSON.stringify([(await planOf(id)).plan, (await planOf(id)).market])).toBe(before); // 저장하지 않는다
  });

  it('shipsExcluded: US ships everywhere here, KR drops the sellers that do not deliver — counted, not hidden', async () => {
    const id = await mk(); await runJob(id);
    const kr = (await load()).sellerPlans!, us = (await load('&dest=US')).sellerPlans!;
    expect(us.coverage.shipsExcluded).toEqual({ sellers: 0, lots: 0 });
    expect(kr.coverage.shipsExcluded.sellers).toBeGreaterThanOrEqual(0);
    if (kr.coverage.shipsExcluded.sellers > 0) expect(kr.coverage.shipsExcluded.lots).toBeGreaterThan(0);
  });

  it('after an approval changes the plan: totals are recomputed consistently, groups the lookup never saw become unreached (partial), undo restores', async () => {
    // 3D 모델이 이어진 목록 (안에 묻힌 빨강 2x4는 다른 색으로 바꾸자는 제안이 나온다)
    const [p] = await db.insert(t.projects).values({ ownerId: me, slug: `spa-${stamp}`, title: 'Approve me', permissions: t.DEFAULT_PERMISSIONS }).returning();
    const key = `packages/${p!.id}/v1`; mkdirSync(join(storage, key), { recursive: true });
    const inst = [...Array.from({ length: 10 }, (_, i) => ({ id: String(i + 1), part: 0, color: 4, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, i * 20, 0, 0, 1] })),
      ...Array.from({ length: 5 }, (_, i) => ({ id: String(i + 11), part: 1, color: 4, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 48, i * 20, 1] }))];
    writeFileSync(join(storage, key, 'parts.json'), JSON.stringify({ parts: [{ designation: '3001', name: 'Brick 2 x 4' }, { designation: '3004', name: 'Brick 1 x 2' }], colors: [], instances: inst }));
    writeFileSync(join(storage, key, 'analysis.json'), JSON.stringify({ estimate: true, weight_g: 0, center_of_mass: [0, 0, 0], visibility: { method: 'rays-v1', directions: 64, ray_spacing_mm: 1.6, instances: Object.fromEntries(inst.map((x, i) => [x.id, i < 6 ? 0 : 0.5])) } }));
    const [rv] = await db.insert(t.revisions).values({ projectId: p!.id, number: 1, source: 'litor', sourceFileKey: 'x', sourceFileName: 'm.litor', status: 'ready', packageKey: key }).returning();
    const [l2] = await db.insert(t.wantedLists).values({ ownerId: me, name: 'Approve — parts', projectId: p!.id, revisionId: rv!.id }).returning();
    await db.insert(t.wantedLines).values([{ listId: l2!.id, part: '3001', color: 4, qty: 10 }, { listId: l2!.id, part: '3004', color: 4, qty: 5 }]);
    const keep = listId; listId = l2!.id;
    try {
      const id = await mk(); await runJob(id);
      const before = (await load()).sellerPlans!;
      expect(before.state).toBe('ready'); expect(before.coverage.unreached.groups).toBe(0);
      const raw = (await planOf(id)).plan as { lines: { part: string; color: number; buys: { hidden: boolean; alts: { id: string; kind: string }[] }[] }[] };
      let pick: { part: string; color: number; hidden: boolean; alt: string } | null = null;
      for (const l of raw.lines) for (const b of l.buys) if (!pick && b.alts.length) pick = { part: l.part, color: l.color, hidden: b.hidden, alt: b.alts[0]!.id };
      expect(pick, 'the plan should offer an alternative to approve').not.toBeNull();
      expect(await edits.setSubstitution(listId, pick!.part, pick!.color, pick!.hidden, pick!.alt)).toEqual({ ok: true });
      const after = (await load()).sellerPlans!;
      expect((await load()).sellerPlans).toEqual(after); // 같은 입력 → 같은 출력
      // 승인한 대체 그룹은 원자료에 없다: 그 줄만 못 샀다고(unreached) 하고 나머지는 같은 원자료로 지금의 수요에 맞춰 다시 푼다
      expect(after.coverage.unreached.groups).toBeGreaterThanOrEqual(1);
      expect(after.state).toBe('partial');
      expect(after.coverage.groups).toBe(after.coverage.of - after.coverage.unreached.groups);
      for (const c of after.plans) expect(c.short.lines).toBeGreaterThanOrEqual(1);
      expect(after.plans.map((c) => c.total)).not.toEqual(before.plans.map((c) => c.total));
      for (const c of after.plans) expect(c.total).toBeCloseTo(c.parts + c.fill + c.ship + c.fee + (c.tax ?? 0), 3);
      // 승인을 거두면 처음 값으로 돌아온다
      expect(await edits.setSubstitution(listId, pick!.part, pick!.color, pick!.hidden, null)).toEqual({ ok: true });
      expect((await load()).sellerPlans).toEqual(before);
    } finally { listId = keep; }
  });

  it('a stored running state with no queued or running job reads as failed (it never spins forever); with a live job it stays running', async () => {
    const id = await mk();
    await db.update(t.jobs).set({ status: 'done' }).where(o.sql`${t.jobs.payload}->>'planId' = ${id}`);
    await db.update(t.wantedPlans).set({ plan: o.sql`jsonb_set(plan, '{variants}', '{"v":1,"state":"running","dest":"KR","currency":"KRW"}'::jsonb)` }).where(o.eq(t.wantedPlans.id, id));
    process.env.SELLER_PLANS = '1';
    expect((await load()).sellerPlans).toMatchObject({ state: 'failed', plans: [] });
    await db.insert(t.jobs).values({ kind: 'wanted_optimize_sellers', payload: { planId: id }, status: 'running' });
    expect((await load()).sellerPlans).toMatchObject({ state: 'running' });
    await db.update(t.jobs).set({ status: 'done' }).where(o.sql`${t.jobs.payload}->>'planId' = ${id}`);
  });

  it('shipsKnown / shipsUnchecked: sellers whose shipping lookup failed are marked unchecked on their rows; destination other has none known; balancedSameAsFewest is in the view and the summary', async () => {
    const id = await mk(); await runJob(id);
    const sp = (await load()).sellerPlans!;
    const rows = Object.values(sp.rows).flat();
    expect(rows.filter((r) => !r.shipsKnown).every((r) => r.seller === 'hk_harbor_bricks')).toBe(true); // 이 가짜 판매자만 조회가 실패한다
    const unchecked = new Set(rows.filter((r) => !r.shipsKnown).map((r) => r.seller));
    expect(sp.coverage.shipsUnchecked.sellers).toBe(unchecked.size); expect(rows.some((r) => r.shipsKnown)).toBe(true);
    const other = (await load('&dest=other')).sellerPlans!;
    expect(Object.values(other.rows).flat().every((r) => !r.shipsKnown)).toBe(true);
    expect(typeof sp.balancedSameAsFewest).toBe('boolean');
    const same = JSON.stringify(sp.rows.balanced!.map((r) => r.seller).sort()) === JSON.stringify(sp.rows.fewest!.map((r) => r.seller).sort()) && sp.plans[2]!.total === sp.plans[1]!.total;
    expect(sp.balancedSameAsFewest).toBe(same);
    const { planView } = await import('../src/lib/parts/plan-view');
    const { row, plan } = await planView(listId, me);
    expect((await view.sellerPlansSummary(row, plan, listId))!.balancedSameAsFewest).toBe(same);
  });

  it('the new card and view fields: taxBasis / feeEstimated on every card, KR thresholds from the config', async () => {
    const id = await mk(); await runJob(id);
    const kr = (await load()).sellerPlans!; const us = (await load('&dest=US')).sellerPlans!; const other = (await load('&dest=other')).sellerPlans!;
    expect(kr.taxThresholds).toEqual({ KR: { usd: 150, usOriginUsd: 200 } });
    for (const c of kr.plans) { expect(c.taxBasis).toBe(c.taxNote ?? 'none'); expect(c.feeEstimated).toBe(c.fee > 0); }
    expect(kr.plans.every((c) => c.taxBasis === 'estimated')).toBe(true);
    expect(us.plans.every((c) => c.taxBasis === 'estimated_origin')).toBe(true);
    expect(other.plans.every((c) => c.taxBasis === 'not_included')).toBe(true);
  });

  it('limit and failed states carry no cards but a state the screen can explain', async () => {
    const id = await mk();
    await db.update(t.wantedPlans).set({ plan: o.sql`jsonb_set(plan, '{variants}', '{"v":1,"state":"limit","reason":"x"}'::jsonb)` }).where(o.eq(t.wantedPlans.id, id));
    process.env.SELLER_PLANS = '1';
    expect((await load()).sellerPlans).toMatchObject({ state: 'limit', plans: [], rows: {} });
    await db.update(t.wantedPlans).set({ plan: o.sql`jsonb_set(plan, '{variants}', '{"v":1,"state":"failed","error":"boom"}'::jsonb)` }).where(o.eq(t.wantedPlans.id, id));
    expect((await load()).sellerPlans).toMatchObject({ state: 'failed', plans: [] });
  });

  it('only the owner: someone else gets 404 and no seller data', async () => {
    const id = await mk(); await runJob(id);
    viewer.id = (await db.insert(t.users).values({ email: `sp-view-other-${stamp}@t.local`, passwordHash: 'x' }).returning())[0]!.id;
    try { expect(await ld()).toMatchObject({ notFound: true }); expect((await ld()).data).toBeUndefined(); }
    finally { viewer.id = me; }
  });

  it('summary function: owner list → summary; no list / flag off / viewer without it → null', async () => {
    const tz = await import('../src/lib/parts/seller-plans-teaser');
    const [p] = await db.insert(t.projects).values({ ownerId: me, slug: `spv-${stamp}`, title: 'Sellers project', permissions: t.DEFAULT_PERMISSIONS }).returning();
    const [rv] = await db.insert(t.revisions).values({ projectId: p!.id, number: 1, source: 'litor', sourceFileKey: 'x', sourceFileName: 'm.litor', status: 'ready' }).returning();
    await db.update(t.wantedLists).set({ projectId: p!.id, revisionId: rv!.id }).where(o.eq(t.wantedLists.id, listId));
    const id = await mk(); await runJob(id);
    const { planView } = await import('../src/lib/parts/plan-view');
    const { row, plan } = await planView(listId, me);
    const sum = await view.sellerPlansSummary(row, plan, listId);
    expect(sum).toMatchObject({ listId, currency: 'KRW', state: 'ready', dest: 'KR', recommended: 'balanced' });
    const sp = (await load()).sellerPlans!;
    expect(sum!.totals).toEqual({ cheapest: sp.plans[0]!.total, fewest: sp.plans[1]!.total, balanced: sp.plans[2]!.total });
    expect(sum!.sellers.balanced).toBe(sp.plans[2]!.sellers); expect(sum!.parcels.balanced).toBe(sp.plans[2]!.parcels);
    expect(await tz.sellerPlansTeaser(me, p!.id, rv!.id)).toEqual(sum); // 작품 Parts 탭이 읽는 것 = 화면과 같은 숫자
    const other = (await db.insert(t.users).values({ email: `sp-teaser-other-${stamp}@t.local`, passwordHash: 'x' }).returning())[0]!.id;
    expect(await tz.sellerPlansTeaser(other, p!.id, rv!.id)).toBeNull(); // 남의 계획은 보이지 않는다
    expect(await tz.sellerPlansTeaser(me, p!.id, '00000000-0000-0000-0000-000000000000')).toBeNull(); // 그 버전으로 만든 목록이 없다
    delete process.env.SELLER_PLANS;
    expect(await view.sellerPlansSummary(row, plan, listId)).toBeNull();
    expect(await tz.sellerPlansTeaser(me, p!.id, rv!.id)).toBeNull(); // 꺼짐
    await db.update(t.wantedLists).set({ projectId: null, revisionId: null }).where(o.eq(t.wantedLists.id, listId));
  });
});
