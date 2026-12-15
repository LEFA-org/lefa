// Studio 첫 화면의 "Upload 3D file" · "Add photos" (QA P1): 이어 가던 초안이 있으면 두 버튼 모두 그 초안으로, 없으면 둘 다 새 작품으로 (lefa_test DB).
// 이어 가는 초안 = 가장 최근에 만든 예시 아닌 작품 (studio 로더의 first). 이 안내는 사진 · 준비된 3D가 하나도 없을 때만 보이므로 그 초안에는 덮어쓸 3D 모델이 없다.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { startLinks } from '../src/lib/getting-started-links';

const viewer = vi.hoisted(() => ({ id: '' }));
const who = () => ({ id: viewer.id, email: 'x', handle: null, displayName: 'Draft Owner', avatarKey: null, role: 'member' });
vi.mock('@api/lib/auth', () => ({ getViewer: async () => (viewer.id ? who() : null), requireViewer: async () => who() }));

describe('startLinks (pure)', () => {
  it('no draft: both buttons start a new work, the 3D one asks for the model on the next screen', () => {
    expect(startLinks(null)).toEqual({ model: '/studio/projects/new?model=1', photos: '/studio/projects/new' });
  });
  it('a draft: both buttons continue it on Showcase, where photos and the 3D file are added', () => {
    expect(startLinks('abc')).toEqual({ model: '/studio/projects/abc?tab=showcase', photos: '/studio/projects/abc?tab=showcase' });
  });
});

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('studio dashboard · continue the draft', () => {
  let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let studio: typeof import('../src/loaders/studio'); let o: typeof import('drizzle-orm');
  let n = 0; const stamp = Date.now();
  const args = { params: {}, sp: {}, url: new URL('http://lefa.local/studio') };
  const user = async (name: string) => {
    const [u] = await db.insert(t.users).values({ email: `cd-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
    await db.insert(t.profiles).values({ userId: u!.id, displayName: name }); return u!.id;
  };
  const work = async (ownerId: string, over: Partial<typeof t.projects.$inferInsert> = {}) =>
    (await db.insert(t.projects).values({ ownerId, slug: `cd-${stamp}-${++n}`, title: `W${n}`, description: '', category: 'Castle', tags: [], status: 'draft', kind: 'showcase', permissions: t.DEFAULT_PERMISSIONS, ...over }).returning())[0]!;
  const links = async () => { const d = await studio.load(args) as { first: { id: string } | null }; return { first: d.first?.id ?? null, ...startLinks(d.first?.id ?? null) }; };

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-cd-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); studio = await import('../src/loaders/studio');
  });

  it('a brand-new creator has no draft: both buttons create a new work', async () => {
    viewer.id = await user('Fresh');
    expect(await links()).toMatchObject({ first: null, model: '/studio/projects/new?model=1', photos: '/studio/projects/new' });
  });

  it('once there is a draft, both buttons point at that same draft', async () => {
    viewer.id = await user('Drafter');
    const d = await work(viewer.id);
    const l = await links();
    expect(l.first).toBe(d.id); expect(l.model).toBe(`/studio/projects/${d.id}?tab=showcase`); expect(l.photos).toBe(`/studio/projects/${d.id}?tab=showcase`);
  });

  it('with several drafts it is the most recently created one; the sample work and archived works never count', async () => {
    viewer.id = await user('Many');
    const older = await work(viewer.id, { createdAt: new Date(Date.now() - 3_600_000) });
    const newer = await work(viewer.id, { createdAt: new Date(Date.now() - 60_000) });
    await work(viewer.id, { tags: ['sample'] }); // 예시 작품 — 가장 최근이어도 세지 않는다
    await work(viewer.id, { status: 'archived' });
    const l = await links();
    expect(l.first).toBe(newer.id); expect(l.first).not.toBe(older.id);
    expect(l.model.startsWith(`/studio/projects/${newer.id}`)).toBe(true); expect(l.photos).toBe(`/studio/projects/${newer.id}?tab=showcase`);
  });

  it('a draft whose model failed to convert is still continued (nothing is replaced: it has no ready model)', async () => {
    viewer.id = await user('Failed');
    const d = await work(viewer.id);
    await db.insert(t.revisions).values({ projectId: d.id, number: 1, source: 'web_upload', sourceFileKey: 'k', sourceFileName: 'a.io', status: 'failed' });
    const l = await links();
    expect(l.first).toBe(d.id); expect(l.model).toBe(`/studio/projects/${d.id}?tab=showcase`);
    const rows = await db.select().from(t.revisions).where(o.eq(t.revisions.projectId, d.id));
    expect(rows).toHaveLength(1); // 로더는 아무것도 만들거나 바꾸지 않는다
  });

  it('other people’s drafts are never offered, and another creator’s dashboard is only theirs', async () => {
    const mine = await user('Mine'); const theirs = await user('Theirs');
    const theirDraft = await work(theirs);
    viewer.id = mine;
    expect((await links()).first).toBeNull();
    viewer.id = theirs;
    expect((await links()).first).toBe(theirDraft.id);
  });
});
