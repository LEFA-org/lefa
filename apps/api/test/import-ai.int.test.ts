// 06-13 · 14 · 15: AI 제안 작업 — 고른 글만 보내기 · 결과 저장 · 실패해도 손으로 하는 흐름 그대로 · 시작 조건 (lefa_test DB, 가짜 provider)
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const viewer = vi.hoisted(() => ({ id: '' }));
vi.mock('@api/lib/auth', () => ({ getViewer: async () => (viewer.id ? { id: viewer.id, email: 'x', handle: null, displayName: 'x', avatarKey: null, role: 'member' } : null) }));

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('AI suggestions for an import', () => {
  let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let ai: typeof import('../src/lib/ai/suggest'); let fake: typeof import('../src/lib/ai/fake')['fakeProvider']; let actions: typeof import('../src/actions/imports');
  let me = '';
  const CAPTIONS = ['Castle gatehouse WIP #castlemoc @friend.one', 'Castle keep is up #castlemoc', 'Medieval Castle finished! #castlemoc', 'Coffee with friends', 'Sunday market haul'];

  const job = async (o2: { target?: string } = {}) => {
    const [j] = await db.insert(t.importJobs).values({ userId: me, source: 'instagram', title: 'IG', status: 'ready', targetProjectId: o2.target ?? null }).returning();
    const ids: string[] = [];
    for (const [i, caption] of CAPTIONS.entries()) ids.push((await db.insert(t.importItems).values({ jobId: j!.id, externalId: `ig:${j!.id}:${i}`, caption, takenAt: new Date(Date.UTC(2023, 8, 2 + i)), position: i }).returning())[0]!.id);
    return { jobId: j!.id, ids };
  };
  const items = (jobId: string) => db.select().from(t.importItems).where(o.eq(t.importItems.jobId, jobId)).orderBy(t.importItems.position);
  const stats = async (jobId: string) => (await db.select().from(t.importJobs).where(o.eq(t.importJobs.id, jobId)))[0]!.stats;

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-ai-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db'));
    ai = await import('../src/lib/ai/suggest'); ({ fakeProvider: fake } = await import('../src/lib/ai/fake')); actions = await import('../src/actions/imports');
    const [u] = await db.insert(t.users).values({ email: `ai-${Date.now()}@t.local`, passwordHash: 'x' }).returning(); me = u!.id;
    await db.insert(t.profiles).values({ userId: me, displayName: 'AI tester' });
    viewer.id = me;
  });
  afterAll(() => { delete process.env.AI_PROVIDER; });

  it('classify: sends only the chosen posts, without other people’s names, and stores the verdicts without changing the selection', async () => {
    const { jobId, ids } = await job();
    const sent: string[][] = [];
    const spy = { ...fake, classify: async (posts: Parameters<typeof fake.classify>[0]) => { sent.push(posts.map((p) => p.caption)); return fake.classify(posts); } };
    await ai.runAiSuggestions(jobId, 'classify', [ids[0]!, ids[3]!, ids[4]!], spy);
    expect(sent).toEqual([['Castle gatehouse WIP #castlemoc @someone', 'Coffee with friends', 'Sunday market haul']]);
    const its = await items(jobId);
    expect(its.map((i) => i.ai)).toEqual([
      { lego: true, confidence: 0.9, stage: 'wip' }, null, null,
      { lego: false, confidence: 0.95, stage: 'other' },
      { lego: null, confidence: 0.5, stage: 'other' },
    ]);
    expect(its.every((i) => i.selected)).toBe(true); // 고르기를 푸는 건 화면이 한다 (사용자가 바꾼 것을 덮지 않게)
    expect(await stats(jobId)).toMatchObject({ ai: { step: 'classify', status: 'done', unsure: 1 } });
  });

  it('organize: replaces the groups that weren’t created yet with AI groups, and leaves unsure posts ungrouped', async () => {
    const { jobId, ids } = await job();
    await db.update(t.importItems).set({ selected: false }).where(o.inArray(t.importItems.id, [ids[3]!]));
    const done = crypto.randomUUID();
    await db.insert(t.importGroups).values([{ id: done, jobId, title: 'Already made', status: 'done' }, { jobId, title: 'Old suggestion', status: 'pending' }]);
    await ai.runAiSuggestions(jobId, 'organize', [], fake);
    const groups = await db.select().from(t.importGroups).where(o.eq(t.importGroups.jobId, jobId)).orderBy(t.importGroups.position);
    expect(groups.map((g) => g.title).sort()).toEqual(['Already made', 'Medieval Castle finished!']);
    const made = groups.find((g) => g.ai)!;
    expect(made).toMatchObject({ suggested: true, mode: 'project', tags: ['castlemoc'] });
    const its = await items(jobId);
    expect(its.map((i) => [i.groupId === made.id, i.role])).toEqual([[true, 'build_log'], [true, 'gallery'], [true, 'cover'], [false, 'gallery'], [false, 'gallery']]);
    expect(await stats(jobId)).toMatchObject({ ai: { step: 'organize', status: 'done', groups: 1, grouped: 3, unsure: 1 } });
  });

  it('a failing AI changes nothing and says so', async () => {
    const { jobId, ids } = await job();
    const broken = { ...fake, classify: async () => { throw new Error('Gemini 500: boom'); } };
    await ai.runAiSuggestions(jobId, 'classify', ids, broken);
    expect((await items(jobId)).every((i) => i.ai === null && i.selected)).toBe(true);
    expect(await stats(jobId)).toMatchObject({ ai: { step: 'classify', status: 'failed', error: 'Gemini 500: boom' } });
    await ai.runAiSuggestions(jobId, 'organize', [], null);
    expect(await stats(jobId)).toMatchObject({ ai: { status: 'failed', error: 'AI suggestions aren’t set up.' } });
  });

  it('never reads posts from another import', async () => {
    const a = await job(), b = await job();
    await ai.runAiSuggestions(a.jobId, 'classify', [b.ids[0]!], fake);
    expect((await items(b.jobId))[0]!.ai).toBeNull();
    expect(await stats(a.jobId)).toMatchObject({ ai: { status: 'failed', error: 'Select some posts first.' } });
  });

  it('startAi: only when AI is set up, the import is mine and ready, and not for an import into one project', async () => {
    const { jobId, ids } = await job();
    delete process.env.AI_PROVIDER;
    expect(await actions.startAi(jobId, 'classify', ids)).toEqual({ error: 'AI suggestions aren’t available here — they’re not turned on for this server. Group and label the posts by hand.' });
    process.env.AI_PROVIDER = 'fake';
    expect(await actions.startAi(jobId, 'classify', [])).toEqual({ error: 'Select some posts first.' });
    expect(await actions.startAi(jobId, 'classify', ids)).toEqual({ ok: true });
    expect(await stats(jobId)).toMatchObject({ ai: { step: 'classify', status: 'running' } });
    const [queued] = await db.select().from(t.jobs).where(o.and(o.eq(t.jobs.kind, 'import_ai'), o.sql`${t.jobs.payload}->>'jobId' = ${jobId}`));
    expect(queued!.payload).toMatchObject({ step: 'classify', ids });
    const p = (await db.insert(t.projects).values({ ownerId: me, slug: `ai-${Date.now()}`, title: 'Target', permissions: t.DEFAULT_PERMISSIONS }).returning())[0]!;
    const into = await job({ target: p.id });
    expect(await actions.startAi(into.jobId, 'organize')).toEqual({ error: 'Everything here goes into one project already.' });
    viewer.id = (await db.insert(t.users).values({ email: `ai-other-${Date.now()}@t.local`, passwordHash: 'x' }).returning())[0]!.id;
    try { expect(await actions.startAi(jobId, 'organize')).toEqual({ error: 'This import was deleted, or it isn’t yours. Start a new import.' }); } finally { viewer.id = me; }
  });
});
