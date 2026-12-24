// 운영(실제 BrickLink 주소 — 판매자 목록 경로가 없다)에서는 플래그가 켜져 있어도 판매자 인지 계획이 돌지 않는다: 작업을 넣지 않고, 넣었더라도 'off'로 끝난다. 계획 A는 지금과 같다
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
describe.skipIf(!url)('seller-aware plans — production (official BrickLink address)', () => {
  let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let plans: typeof import('../src/actions/plans'); let run: typeof import('../src/lib/parts/plan'); let job: typeof import('../src/lib/parts/seller-plans-job'); let bl: typeof import('../src/lib/bricklink'); let storeLink: typeof import('../src/lib/parts/store-link');
  let listId = '';

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-sellers-off-'));
    mkdirSync(join(process.env.STORAGE_DIR, 'catalog'), { recursive: true });
    writeFileSync(join(process.env.STORAGE_DIR, 'catalog/ldraw.json'), JSON.stringify({ builtAt: '', colors: { 4: ['Red', '#FF0000'] }, parts: { '3001': ['Brick 2 x 4', '3001', null] } }));
    Object.assign(process.env, { BRICKLINK_CONSUMER_KEY: 'k', BRICKLINK_CONSUMER_SECRET: 's', BRICKLINK_TOKEN: 't', BRICKLINK_TOKEN_SECRET: 'ts', SELLER_PLANS: '1' });
    process.env.MARKET_PROVIDER = 'bricklink'; // 운영 경로 흉내: 키가 있으면 bricklink (.env의 값과 무관하게 명시)
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db'));
    plans = await import('../src/actions/plans'); run = await import('../src/lib/parts/plan'); job = await import('../src/lib/parts/seller-plans-job'); bl = await import('../src/lib/bricklink'); storeLink = await import('../src/lib/parts/store-link');
    // 모든 BrickLink 호출은 "없다"고 답한다 (계획은 값만 빈 채로 만들어진다)
    bl.setBricklinkFetch((async () => new Response(JSON.stringify({ meta: { code: 404, message: 'x', description: 'x' } }), { status: 404 })) as never);
    const [u] = await db.insert(t.users).values({ email: `sp-off-${Date.now()}@t.local`, passwordHash: 'x' }).returning(); viewer.id = u!.id;
    await db.insert(t.profiles).values({ userId: u!.id, displayName: 'Prod' });
    const [l] = await db.insert(t.wantedLists).values({ ownerId: u!.id, name: 'Prod', basis: 'average' }).returning(); listId = l!.id;
    await db.insert(t.wantedLines).values([{ listId, part: '3001', color: 4, qty: 5 }]);
  });
  afterAll(() => { for (const k of ['BRICKLINK_CONSUMER_KEY', 'BRICKLINK_CONSUMER_SECRET', 'BRICKLINK_TOKEN', 'BRICKLINK_TOKEN_SECRET', 'SELLER_PLANS']) delete process.env[k]; bl.setBricklinkFetch(null); });

  it('the seller lookup is not available, so no second-stage job is queued even with the flag on', async () => {
    expect(bl.sellerLookupAvailable()).toBe(false);
    expect(storeLink.storeLinkAvailable('bricklink')).toBe(false);
    const r = await plans.startPlan(listId, undefined, 'KRW'); expect(r?.ok).toBe(true);
    await db.update(t.jobs).set({ status: 'done' }).where(o.sql`${t.jobs.payload}->>'planId' = ${r!.planId!}`);
    await run.runPlan(r!.planId!);
    const [p] = await db.select().from(t.wantedPlans).where(o.eq(t.wantedPlans.id, r!.planId!));
    expect(p!.status).toBe('ready');
    expect(await db.select().from(t.jobs).where(o.and(o.eq(t.jobs.kind, 'wanted_optimize_sellers'), o.sql`${t.jobs.payload}->>'planId' = ${r!.planId!}`))).toEqual([]);
    // 어떻게든 작업이 와도 아무것도 묻지 않고 off로 끝난다
    let asked = 0; bl.setBricklinkFetch((async () => { asked++; return new Response('{}', { status: 500 }); }) as never);
    await job.runSellerPlans(r!.planId!);
    const [after] = await db.select().from(t.wantedPlans).where(o.eq(t.wantedPlans.id, r!.planId!));
    expect((after!.plan as { variants?: { state: string } }).variants).toMatchObject({ v: 1, state: 'off' });
    expect(asked).toBe(0);
    expect(after!.status).toBe('ready');
  });

  it('flag on in production: the screen response has no sellerPlans key at all (not even an "off" view), and the summary is null', async () => {
    const r = await plans.startPlan(listId, undefined, 'KRW'); await db.update(t.jobs).set({ status: 'done' }).where(o.sql`${t.jobs.payload}->>'planId' = ${r!.planId!}`);
    await run.runPlan(r!.planId!);
    // 저장본에 off 상태가 남아 있어도
    await job.runSellerPlans(r!.planId!);
    const { load } = await import('../src/loaders/wanted-plan');
    const d = await load({ params: { id: listId }, sp: {}, url: new URL('http://lefa.local/') }) as Record<string, unknown>;
    expect(Object.keys(d)).not.toContain('sellerPlans');
    const { planView } = await import('../src/lib/parts/plan-view'); const { sellerPlansView, sellerPlansSummary } = await import('../src/lib/parts/seller-plans-view');
    const { row, plan } = await planView(listId, viewer.id);
    expect(await sellerPlansView(row, plan)).toBeNull(); expect(await sellerPlansSummary(row, plan, listId)).toBeNull();
  });
});
