// 절약 제안 (D38 S3) — lefa_test DB: 계획이 읽은 시세를 저장해 같은 시세로 다시 계산 · 승인/실행 취소/원본 유지 · 남의 목록 · 내보내기가 같은 계획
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
describe.skipIf(!url)('savings suggestions', () => {
  let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let plans: typeof import('../src/actions/plans'); let edits: typeof import('../src/actions/plan-edits'); let run: typeof import('../src/lib/parts/plan');
  let app: typeof import('../src/server')['default']; let market: typeof import('../src/lib/parts/market'); let bl: typeof import('../src/lib/bricklink');
  let wantedPlan: typeof import('../src/loaders/wanted-plan'); let view: typeof import('../src/lib/parts/plan-view');
  let me = ''; let other = ''; let listId = ''; let storage = '';
  const stamp = Date.now();
  type Plan = import('../src/lib/parts/optimize').Plan;
  const args = (id: string) => ({ params: { id }, sp: {}, url: new URL('http://lefa.local/') });

  beforeAll(async () => {
    storage = mkdtempSync(join(tmpdir(), 'lefa-savings-'));
    process.env.STORAGE_DIR = storage; process.env.MARKET_PROVIDER = 'fake';
    mkdirSync(join(storage, 'catalog'), { recursive: true });
    writeFileSync(join(storage, 'catalog/ldraw.json'), JSON.stringify({ builtAt: '', colors: { 0: ['Black', '#000000'], 4: ['Red', '#FF0000'], 71: ['Light Bluish Grey', '#A0A5A9'] },
      parts: { '3001': ['Brick 2 x 4', '3001', null], '3023': ['Plate 1 x 2', '3023', null], '3004': ['Brick 1 x 2', '3004', null] } }));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db'));
    plans = await import('../src/actions/plans'); edits = await import('../src/actions/plan-edits'); run = await import('../src/lib/parts/plan'); market = await import('../src/lib/parts/market'); bl = await import('../src/lib/bricklink');
    wantedPlan = await import('../src/loaders/wanted-plan'); view = await import('../src/lib/parts/plan-view');
    market.setFxFetch(async () => Response.json({ amount: 1, base: 'USD', date: '2026-11-30', rates: { KRW: 1300, EUR: 0.9, GBP: 0.8, JPY: 150, CAD: 1.4, AUD: 1.5 } }));
    ({ default: app } = await import('../src/server'));
    const [u] = await db.insert(t.users).values({ email: `sv-${stamp}@t.local`, passwordHash: 'x' }).returning(); me = u!.id; viewer.id = me;
    const [u2] = await db.insert(t.users).values({ email: `sv2-${stamp}@t.local`, passwordHash: 'x' }).returning(); other = u2!.id;
    await db.insert(t.profiles).values([{ userId: me, displayName: 'Savings' }, { userId: other, displayName: 'Other' }]);
    const [p] = await db.insert(t.projects).values({ ownerId: me, slug: `sv-${stamp}`, title: 'Save me', permissions: t.DEFAULT_PERMISSIONS }).returning();
    const key = `packages/${p!.id}/v1`; mkdirSync(join(storage, key), { recursive: true });
    // 빨강 2×4 여든 개 중 쉰은 안에 묻혀 있다, 1×2 벽돌 서른 (보이는 것)
    const tf = (i: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, i * 20, 0, 0, 1];
    const inst = [...Array.from({ length: 80 }, (_, i) => ({ id: String(i + 1), part: 0, color: 4, transform: tf(i) })), ...Array.from({ length: 30 }, (_, i) => ({ id: String(i + 81), part: 1, color: 4, transform: tf(i) }))];
    writeFileSync(join(storage, key, 'parts.json'), JSON.stringify({ parts: [{ designation: '3001', name: 'Brick 2 x 4' }, { designation: '3004', name: 'Brick 1 x 2' }], colors: [], instances: inst }));
    writeFileSync(join(storage, key, 'analysis.json'), JSON.stringify({ estimate: true, weight_g: 0, center_of_mass: [0, 0, 0], visibility: { method: 'rays-v1', directions: 64, ray_spacing_mm: 1.6, instances: Object.fromEntries(inst.map((x, i) => [x.id, i < 50 ? 0 : 0.5])) } }));
    const [rv] = await db.insert(t.revisions).values({ projectId: p!.id, number: 1, source: 'litor', sourceFileKey: 'x', sourceFileName: 'm.litor', status: 'ready', packageKey: key }).returning();
    const [l] = await db.insert(t.wantedLists).values({ ownerId: me, name: 'Save — parts', projectId: p!.id, revisionId: rv!.id, basis: 'average' /* 이 파일의 숫자는 평균 기준이다 (기준이 없는 목록의 기본은 lowest) */ }).returning(); listId = l!.id;
    await db.insert(t.wantedLines).values([{ listId, part: '3001', color: 4, qty: 80 }, { listId, part: '3004', color: 4, qty: 30 }]);
  });
  afterAll(() => { delete process.env.MARKET_PROVIDER; bl.setBricklinkFetch(null); market.setFxFetch(null); });

  const go = async (prefs?: Record<string, unknown>) => {
    const r = await plans.startPlan(listId, prefs, 'KRW'); expect(r?.error).toBeUndefined();
    await db.update(t.jobs).set({ status: 'done' }).where(o.sql`${t.jobs.payload}->>'planId' = ${r!.planId!}`);
    await run.runPlan(r!.planId!); return r!.planId!;
  };
  const rowOf = async (id: string) => (await db.select().from(t.wantedPlans).where(o.eq(t.wantedPlans.id, id)))[0]!;
  const cost = async () => (await view.planView(listId, me)).plan!.totals.cost!;
  const subs = () => db.select().from(t.wantedSubstitutions).where(o.eq(t.wantedSubstitutions.listId, listId));

  it('stores the market the plan read, and recomputing from it gives the stored plan back', async () => {
    const id = await go(); const p = await rowOf(id);
    const snap = (p.market as { snap?: { quotes: unknown[] } }).snap!;
    expect(snap.quotes.length).toBeGreaterThan(0);
    const v = await view.planView(listId, me);
    expect(v.savings).not.toBeNull();
    // 저장한 시세로 다시 계산한 계획 = 워커가 저장한 계획 (같은 시세 · 같은 환율)
    expect(v.plan!.totals).toEqual((p.plan as Plan).totals);
    expect(v.plan!.lines.map((l) => l.cost)).toEqual((p.plan as Plan).lines.map((l) => l.cost));
    // 화면으로는 시세 묶음을 내보내지 않는다
    const d = (await wantedPlan.load(args(listId))) as { plan: { market: Record<string, unknown> }; savings: { proposals: { id: string }[]; revisionId: string | null } | null };
    expect('snap' in d.plan.market && d.plan.market.snap !== undefined).toBe(false);
    expect(d.savings!.proposals.length).toBeGreaterThan(0);
    expect(d.savings!.revisionId).not.toBeNull();
  });

  it('nothing is applied until you approve; applying changes the total by exactly the shown saving; undo goes back; the export is the same plan', async () => {
    const before = await cost(); expect(await subs()).toEqual([]);
    const { savings } = await view.planView(listId, me);
    const pr = savings!.proposals.find((x) => x.status === 'offered' && x.kind === 'colour')!;
    expect(pr.saving).toBeGreaterThan(0); expect([pr.look, pr.build]).toEqual(['hidden', 'none']);
    expect(pr.instances.length).toBe(pr.qty); // 3D에서 바뀌는 부품 = 바뀌는 개수
    expect(await edits.applyProposal(listId, pr.id)).toEqual({ ok: true });
    const after = await cost();
    expect(Math.round(before - after)).toBe(pr.saving);
    const v2 = await view.planView(listId, me);
    expect(v2.savings!.proposals.find((x) => x.id === pr.id)).toMatchObject({ status: 'applied', saving: pr.saving });
    // 내보내기는 승인한 변경만 — 화면과 같은 색
    const xml = await (await app.request(`/api/wanted/${listId}/plan.xml`)).text();
    const b = v2.plan!.lines.find((l) => l.part === pr.part)!.buys.find((x) => x.hidden)!;
    expect(xml).toContain(`<COLOR>${b.blColor}</COLOR>`);
    // 한 번 더 눌러도 그대로 · 실행 취소하면 처음 금액
    expect(await edits.applyProposal(listId, pr.id)).toEqual({ ok: true });
    expect(await cost()).toBe(after);
    expect(await edits.undoProposal(listId, pr.id)).toEqual({ ok: true });
    expect(await cost()).toBe(before);
    expect(await subs()).toEqual([]);
  });

  it('"apply all" approves the best suggestion of each slot at once, only for the owner, and one undo per id takes them back', async () => {
    const before = await cost(); expect(await subs()).toEqual([]);
    const { savings } = await view.planView(listId, me);
    const offered = savings!.proposals.filter((x) => x.status === 'offered');
    const r = await edits.applyAllProposals(listId);
    expect(r.ok).toBe(true); expect(r.ids!.length).toBeGreaterThan(0); expect(r.ids!.length).toBe(savings!.combined?.count ?? r.ids!.length);
    expect(new Set(r.ids!.map((id) => { const p = offered.find((x) => x.id === id)!; return `${p.part}:${p.color}:${p.hidden}`; })).size).toBe(r.ids!.length); // 같은 자리는 하나만
    const after = await cost(); expect(after).toBeLessThan(before);
    if (savings!.combined) expect(Math.round(before - after)).toBe(savings!.combined.saving);
    expect(await edits.applyAllProposals(listId)).toEqual({ error: 'That suggestion is no longer offered. Plan again.' }); // 더 적용할 것이 없다
    for (const id of r.ids!) expect(await edits.undoProposal(listId, id)).toEqual({ ok: true });
    expect(await cost()).toBe(before); expect(await subs()).toEqual([]);
    viewer.id = other; try { expect(await edits.applyAllProposals(listId)).toEqual({ error: 'That list is gone.' }); } finally { viewer.id = me; }
    expect(await subs()).toEqual([]);
  });
  it('the Parts tab summary: my own plan\'s open suggestions (count, combined saving, biggest first); nothing for someone else or for an applied-all plan', async () => {
    const [l] = await db.select().from(t.wantedLists).where(o.eq(t.wantedLists.id, listId));
    const { savingsTeaser } = await import('../src/lib/parts/savings-teaser'); const { bestPerSlot } = await import('../src/lib/parts/savings');
    const { savings } = await view.planView(listId, me);
    const tz = await savingsTeaser(me, l!.projectId!, l!.revisionId!);
    expect(tz).not.toBeNull();
    expect(tz!.listId).toBe(listId); expect(tz!.count).toBe(bestPerSlot(savings!.proposals.filter((x) => x.status === 'offered')).length);
    expect(tz!.saving).toBe(savings!.combined?.saving ?? null);
    const sv = tz!.top.map((x) => x.saving ?? 0); expect(sv).toEqual([...sv].sort((a, b) => b - a)); expect(tz!.top.length).toBeLessThanOrEqual(3);
    expect(tz!.top.every((x) => x.instances.length === 0)).toBe(true); // 3D 번호 목록은 싣지 않는다
    expect(await savingsTeaser(other, l!.projectId!, l!.revisionId!)).toBeNull(); // 남의 계획은 보이지 않는다
    const r = await edits.applyAllProposals(listId);
    try { expect(r.ok).toBe(true); expect(await savingsTeaser(me, l!.projectId!, l!.revisionId!)).toBeNull(); } // 다 적용했으면 요약이 없다
    finally { for (const id of r.ids ?? []) await edits.undoProposal(listId, id); }
    expect(await subs()).toEqual([]);
  });
  it('keeps the original (still listed, nothing applied), restores it, and "back to the original conditions" removes every approval', async () => {
    const { savings } = await view.planView(listId, me); const pr = savings!.proposals.find((x) => x.status === 'offered')!;
    const before = await cost();
    expect(await edits.keepOriginal(listId, pr.id)).toEqual({ ok: true });
    const v = await view.planView(listId, me);
    expect(v.savings!.proposals.find((x) => x.id === pr.id)!.status).toBe('kept');
    expect(await cost()).toBe(before);
    expect(await edits.undoProposal(listId, pr.id)).toEqual({ ok: true });
    expect((await view.planView(listId, me)).savings!.proposals.find((x) => x.id === pr.id)!.status).toBe('offered');
    // 둘을 승인한 뒤 한꺼번에 돌아간다
    const offered = (await view.planView(listId, me)).savings!.proposals.filter((x) => x.status === 'offered');
    expect(offered.length).toBeGreaterThanOrEqual(2);
    await edits.applyProposal(listId, offered[0]!.id);
    const mid = await cost();
    await edits.applyProposal(listId, (await view.planView(listId, me)).savings!.proposals.find((x) => x.status === 'offered')!.id);
    expect(await cost()).toBeLessThan(mid);
    expect(await edits.resetChanges(listId)).toEqual({ ok: true });
    expect(await cost()).toBe(before);
  });

  it('approvals survive planning again, and the plan is rebuilt with them', async () => {
    const { savings } = await view.planView(listId, me); const pr = savings!.proposals.find((x) => x.status === 'offered' && x.kind === 'colour')!;
    await edits.applyProposal(listId, pr.id); const applied = await cost();
    await go();
    expect(await cost()).toBe(applied);
    expect((await view.planView(listId, me)).savings!.proposals.find((x) => x.id === pr.id)!.status).toBe('applied');
    await edits.undoProposal(listId, pr.id);
  });

  it('only the owner can approve, and a suggestion that is not on the current plan is refused', async () => {
    const { savings } = await view.planView(listId, me); const pr = savings!.proposals.find((x) => x.status === 'offered')!;
    expect(await edits.applyProposal(listId, 'colour:3001:4:h:nope:1')).toEqual({ error: 'That suggestion is no longer offered. Plan again.' });
    viewer.id = other;
    expect(await edits.applyProposal(listId, pr.id)).toEqual({ error: 'That list is gone.' });
    expect(await edits.undoProposal(listId, pr.id)).toEqual({ error: 'That list is gone.' });
    expect(await edits.keepOriginal(listId, pr.id)).toEqual({ error: 'That list is gone.' });
    expect(await edits.resetChanges(listId)).toEqual({ error: 'That list is gone.' });
    viewer.id = '';
    expect(await edits.applyProposal(listId, pr.id)).toEqual({ error: 'Log in first.' });
    viewer.id = me;
    expect(await subs()).toEqual([]);
    expect((await app.request(`/api/wanted/${listId}/plan.xml`)).status).toBe(200);
    viewer.id = other;
    expect((await app.request(`/api/wanted/${listId}/plan.xml`)).status).toBe(404);
    viewer.id = me;
  });

  it('an approval stays visible and can be taken back after the market moved and the suggestion is gone (extra cost, never a hidden change)', async () => {
    await go(); await edits.resetChanges(listId);
    const orig = await cost();
    const pr = (await view.planView(listId, me)).savings!.proposals.find((x) => x.status === 'offered' && x.kind === 'colour')!;
    await edits.applyProposal(listId, pr.id);
    const applied = await cost(); expect(applied).toBeLessThan(orig);
    // 시세가 바뀌어 승인한 색(검정 등)이 훨씬 비싸졌다: 저장한 시세의 그 품목 · 색 단가를 10배로
    const row = (await db.select().from(t.wantedPlans).where(o.eq(t.wantedPlans.listId, listId)).orderBy(o.desc(t.wantedPlans.createdAt)))[0]!;
    const target = pr.target; const snap = (row.market as { snap: { quotes: [string, { unit: number } | null][] } }).snap;
    const quotes = snap.quotes.map(([k, q]) => [k, q && k.toLowerCase().startsWith(`${target}:`) ? { ...q, unit: q.unit * 10 } : q] as [string, { unit: number } | null]);
    await db.update(t.wantedPlans).set({ market: { ...(row.market as object), snap: { ...snap, quotes } } as never, updatedAt: new Date(Date.now() + 1000) }).where(o.eq(t.wantedPlans.id, row.id));
    const v = await view.planView(listId, me);
    expect(v.savings!.approved).toBe(1);
    const card = v.savings!.proposals.find((x) => x.status === 'applied')!;
    expect(card).toBeDefined(); expect(card.saving!).toBeLessThan(0);       // "추가 비용"
    expect(v.plan!.totals.cost!).toBeGreaterThan(orig);                      // 숨은 증가가 아니라 보이는 카드가 설명한다
    // 같은 카드로 되돌린다 (원래 계획 금액)
    expect(await edits.undoProposal(listId, card.id)).toEqual({ ok: true });
    const back = await view.planView(listId, me);
    expect(back.savings!.approved).toBe(0); expect(back.savings!.proposals.some((x) => x.status === 'applied')).toBe(false);
    expect(await subs()).toEqual([]);
  });

  it('a failing savings calculation falls back to the old plan view instead of breaking the screen, the export and the actions', async () => {
    const id = await go(); const p = await rowOf(id);
    await db.update(t.wantedPlans).set({ market: { ...(p.market as object), snap: { quotes: 5, colors: [], at: [] } } as never }).where(o.eq(t.wantedPlans.id, id));
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const v = await view.planView(listId, me);
      expect(v.savings).toBeNull(); expect(v.plan!.totals).toEqual((p.plan as Plan).totals);
      expect(log).toHaveBeenCalledWith('[plan] savings', id, expect.any(String));
      expect((await app.request(`/api/wanted/${listId}/plan.xml`)).status).toBe(200);
      expect((await wantedPlan.load(args(listId))) as { savings: unknown }).toMatchObject({ savings: null });
      expect(await edits.applyProposal(listId, 'colour:3001:4:h:3001:11')).toEqual({ error: 'That suggestion is no longer offered. Plan again.' });
    } finally { log.mockRestore(); }
  });

  it('"Remove approvals" of a kind does not erase "keep original" markers', async () => {
    await go(); await edits.resetChanges(listId);
    const pr = (await view.planView(listId, me)).savings!.proposals.find((x) => x.status === 'offered' && x.kind === 'colour')!;
    expect(await edits.keepOriginal(listId, pr.id)).toEqual({ ok: true });
    expect(await edits.setSubstitutionsOfKind(listId, 'colour', false)).toEqual({ ok: true });
    expect((await view.planView(listId, me)).savings!.proposals.find((x) => x.id === pr.id)!.status).toBe('kept');
    await edits.undoProposal(listId, pr.id);
  });

  it('an older plan without a stored market keeps the old behaviour and offers no suggestions', async () => {
    const id = await go(); const p = await rowOf(id);
    await db.update(t.wantedPlans).set({ market: { ...(p.market as object), snap: undefined } as never }).where(o.eq(t.wantedPlans.id, id));
    const v = await view.planView(listId, me);
    expect(v.savings).toBeNull(); expect(v.plan!.totals).toEqual((p.plan as Plan).totals);
    expect(await edits.applyProposal(listId, 'colour:3001:4:h:3001:11')).toEqual({ error: 'That suggestion is no longer offered. Plan again.' });
  });
});
