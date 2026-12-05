// IMP-06: 검토에서 원본 출처 링크를 고치기 · 빼기. https · 공개 주소만, 틀리면 아무것도 만들지 않는다 (lefa_test DB)
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
const png = (n: number) => Buffer.concat([PNG, Buffer.from([n])]);
const SEP2 = new Date('2023-09-02T10:00:00Z'), SEP18 = new Date('2023-09-18T10:00:00Z');

// 액션은 지금 로그인한 사람을 본다
const viewer = vi.hoisted(() => ({ id: '' }));
vi.mock('@api/lib/auth', () => ({ getViewer: async () => (viewer.id ? { id: viewer.id, email: 'x', handle: null, displayName: 'x', avatarKey: null, role: 'member' } : null) }));

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('import review: original source', () => {
  let run: typeof import('../src/lib/import/run'); let actions: typeof import('../src/actions/imports'); let queries: typeof import('../src/lib/queries/imports');
  let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let me = ''; let n = 0;

  /** 새 작품 묶음 하나: 게시물 2개(사진 1장씩). Instagram이면 계정 brickfox */
  const job = async (source: 'instagram' | 'files' = 'instagram') => {
    const [j] = await db.insert(t.importJobs).values({ userId: me, source, title: 'Import', status: 'ready', step: 'review', stats: source === 'instagram' ? { account: 'brickfox' } : {} }).returning();
    const [g] = await db.insert(t.importGroups).values({ jobId: j!.id, title: 'Castle', mode: 'project', position: 0 }).returning();
    for (const [i, takenAt] of [SEP18, SEP2].entries()) {
      const m = await run.stashMedia(j!.id, png(60 + i + ++n));
      await db.insert(t.importItems).values({ jobId: j!.id, externalId: `src:${i}:${j!.id}`, caption: `Post ${i}`, takenAt, media: [m!], position: i, groupId: g!.id, role: 'gallery' });
    }
    return { jobId: j!.id, groupId: g!.id };
  };
  const review = (groupId: string, source?: string | null) => [{ id: groupId, title: 'Castle', description: '', category: '', tags: [], ...(source === undefined ? {} : { source }) }];
  const jobRow = async (id: string) => (await db.select().from(t.importJobs).where(o.eq(t.importJobs.id, id)))[0]!;
  const projectOf = async (groupId: string) => (await db.select().from(t.importGroups).where(o.eq(t.importGroups.id, groupId)))[0]!.projectId;
  const sourcesOf = async (projectId: string) => db.select().from(t.projectSources).where(o.eq(t.projectSources.projectId, projectId));

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-src-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db'));
    run = await import('../src/lib/import/run'); actions = await import('../src/actions/imports'); queries = await import('../src/lib/queries/imports');
    const [u] = await db.insert(t.users).values({ email: `src-${Date.now()}@t.local`, passwordHash: 'x' }).returning();
    await db.insert(t.profiles).values({ userId: u!.id, displayName: 'Sourcer' }); me = u!.id;
    viewer.id = me;
  });

  it('prefills the Instagram account link on review, and keeps it when the creator leaves it alone', async () => {
    const { jobId, groupId } = await job();
    const d = await queries.importJobDetail(me, jobId);
    expect(d!.groups[0]!.source).toBe('https://www.instagram.com/brickfox/');
    expect((await actions.createDrafts(jobId, review(groupId), true))?.ok).toBe(true);
    await run.processImport(jobId);
    expect(await sourcesOf((await projectOf(groupId))!)).toMatchObject([{ provider: 'instagram', url: 'https://www.instagram.com/brickfox/', label: '@brickfox', sharedAt: SEP2 }]);
  });

  it('saves an edited source, cleaned up — the exact post instead of the account', async () => {
    const { jobId, groupId } = await job();
    expect((await actions.createDrafts(jobId, review(groupId, '  instagram.com/brickfox/p/C1a2B3c4D5e/?igsh=abc  '), true))?.ok).toBe(true);
    expect((await jobRow(jobId)).stats.sources).toEqual({ [groupId]: 'https://www.instagram.com/p/C1a2B3c4D5e/' });
    await run.processImport(jobId);
    const projectId = (await projectOf(groupId))!;
    expect(await sourcesOf(projectId)).toMatchObject([{ provider: 'instagram', url: 'https://www.instagram.com/p/C1a2B3c4D5e/', label: '@brickfox', sharedAt: SEP2 }]);
    // 다시 돌아도 하나
    await run.processImport(jobId);
    expect(await sourcesOf(projectId)).toHaveLength(1);
  });

  it('works from your files can get a source too (none by default)', async () => {
    const plain = await job('files');
    expect((await queries.importJobDetail(me, plain.jobId))!.groups[0]!.source).toBeNull();
    await actions.createDrafts(plain.jobId, review(plain.groupId, ''), true);
    await run.processImport(plain.jobId);
    expect(await sourcesOf((await projectOf(plain.groupId))!)).toHaveLength(0);

    const linked = await job('files');
    expect((await actions.createDrafts(linked.jobId, review(linked.groupId, 'https://www.flickr.com/photos/brickfox/123/'), true))?.ok).toBe(true);
    await run.processImport(linked.jobId);
    expect(await sourcesOf((await projectOf(linked.groupId))!)).toMatchObject([{ provider: 'flickr', url: 'https://www.flickr.com/photos/brickfox/123', label: '', sharedAt: null }]);
  });

  it('clearing the source leaves it off the work', async () => {
    const { jobId, groupId } = await job();
    expect((await actions.createDrafts(jobId, review(groupId, '   '), true))?.ok).toBe(true);
    expect((await jobRow(jobId)).stats.sources).toEqual({ [groupId]: null });
    await run.processImport(jobId);
    const projectId = await projectOf(groupId);
    expect(projectId).toBeTruthy();
    expect(await sourcesOf(projectId!)).toHaveLength(0);
  });

  it('rejects a bad link for that field and creates nothing', async () => {
    for (const [raw, msg] of [
      ['http://example.com/castle', 'Links need to start with https://.'],
      ['https://192.168.0.10/castle', 'Use the site’s name, not an IP address.'],
      ['https://nas.local/castle', 'This address is on a private network, so it can’t be added.'],
      ['https://user:pw@example.com/', 'Links can’t have a username or password in them.'],
      ['javascript:alert(1)', 'Links need to start with https://.'],
    ] as const) {
      const { jobId, groupId } = await job();
      const r = await actions.createDrafts(jobId, [{ ...review(groupId, raw)[0]!, title: 'Renamed' }], true);
      expect(r).toEqual({ error: msg, group: groupId, field: 'source' });
      const j = await jobRow(jobId);
      expect(j.status).toBe('ready'); // 시작하지 않았다
      expect(j.stats.sources).toBeUndefined();
      const [g] = await db.select().from(t.importGroups).where(o.eq(t.importGroups.id, groupId));
      expect(g).toMatchObject({ title: 'Castle', status: 'pending', projectId: null }); // 제목도 그대로
      expect(await db.select().from(t.jobs).where(o.sql`${t.jobs.payload}->>'jobId' = ${jobId}`)).toHaveLength(0);
    }
  });

  it('still asks for the rights check first', async () => {
    const { jobId, groupId } = await job();
    expect(await actions.createDrafts(jobId, review(groupId, 'http://example.com'), false)).toEqual({ error: 'Confirm that you own or have permission to post this content.' });
  });
});
