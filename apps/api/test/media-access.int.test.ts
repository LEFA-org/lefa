// /files/media/* 접근 — 파일이 쓰인 곳에 따라 누구나 · 팔로워 · 올린 사람만 · 아무도 (lefa_test DB)
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('media access', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db');
  const users: Record<string, { id: string; cookie: string }> = {};
  const keys: Record<string, string> = {};
  const get = (key: string, who?: string) => app.request(`http://lefa.local/files/${key}`, { headers: who ? { cookie: `lefa_session=${users[who]!.cookie}` } : {} });

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-media-'));
    t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    const { put } = await import('../src/lib/storage');
    const s = Date.now();
    for (const k of ['owner', 'fan', 'stranger']) {
      const [u] = await db.insert(t.users).values({ email: `media-${k}-${s}@t.local`, passwordHash: 'x' }).returning();
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      users[k] = { id: u!.id, cookie };
      if (k !== 'owner') await db.insert(t.profiles).values({ userId: u!.id, displayName: k });
    }
    const owner = users.owner!.id;
    await db.insert(t.follows).values({ followerId: users.fan!.id, followeeId: owner });
    const file = async (name: string) => {
      const key = `media/${owner}/${randomUUID()}.jpg`; await put(key, Buffer.from(`jpeg ${name}`)); keys[name] = key;
      const [m] = await db.insert(t.media).values({ ownerId: owner, kind: 'image', storageKey: key, mime: 'image/jpeg', bytes: 10 }).returning(); return m!.id;
    };
    await db.insert(t.profiles).values({ userId: owner, displayName: 'Owner', avatarMediaId: await file('avatar') });
    const [pub] = await db.insert(t.projects).values({ ownerId: owner, title: 'P', slug: `p-${s}`, status: 'published', permissions: t.DEFAULT_PERMISSIONS }).returning();
    const [draft] = await db.insert(t.projects).values({ ownerId: owner, title: 'D', slug: `d-${s}`, status: 'draft', permissions: t.DEFAULT_PERMISSIONS }).returning();
    const gallery = await file('gallery');
    await db.insert(t.projectMedia).values([{ projectId: pub!.id, mediaId: gallery, position: 0 }, { projectId: pub!.id, mediaId: await file('unpublished'), position: 1 }, { projectId: draft!.id, mediaId: await file('draft'), position: 0 }]);
    await db.insert(t.projectMediaPublished).values({ projectId: pub!.id, mediaId: gallery, position: 0 }); // 'unpublished'는 공개된 프로젝트에 올렸지만 아직 공개 안 한 사진
    for (const [name, visibility] of [['public post', 'public'], ['followers post', 'followers'], ['private post', 'private']] as const) {
      const [po] = await db.insert(t.posts).values({ authorId: owner, kind: 'general', visibility }).returning();
      await db.insert(t.postMedia).values({ postId: po!.id, mediaId: await file(name), position: 0 });
    }
    await file('unused');
    const [job] = await db.insert(t.importJobs).values({ userId: owner, source: 'files', title: 'Import' }).returning();
    keys.import = `media/imports/${job!.id}/${randomUUID()}.jpg`; await put(keys.import, Buffer.from('temp'));
  });

  it('serves each file only to the people who can see where it is used', async () => {
    const expected: Record<string, [string | undefined, number][]> = {
      avatar: [[undefined, 200], ['stranger', 200]],
      gallery: [[undefined, 200], ['stranger', 200]],
      'public post': [[undefined, 200]],
      draft: [[undefined, 404], ['stranger', 404], ['owner', 200]],
      unpublished: [[undefined, 404], ['stranger', 404], ['owner', 200]],
      'followers post': [[undefined, 404], ['stranger', 404], ['fan', 200], ['owner', 200]],
      'private post': [['fan', 404], ['owner', 200]],
      unused: [['stranger', 404], ['owner', 200]],
      import: [[undefined, 404], ['stranger', 404], ['owner', 200]],
    };
    for (const [name, cases] of Object.entries(expected)) for (const [who, status] of cases) expect([name, who, (await get(keys[name]!, who)).status]).toEqual([name, who, status]);
  });

  it('keeps a held profile’s avatar, cover and exhibition photos to their owner', async () => {
    const { eq } = await import('drizzle-orm');
    const { put } = await import('../src/lib/storage');
    const owner = users.owner!.id;
    const file = async (name: string) => {
      const key = `media/${owner}/${randomUUID()}.jpg`; await put(key, Buffer.from(`jpeg ${name}`)); keys[name] = key;
      const [m] = await db.insert(t.media).values({ ownerId: owner, kind: 'image', storageKey: key, mime: 'image/jpeg', bytes: 10 }).returning(); return m!.id;
    };
    await db.update(t.profiles).set({ coverMediaId: await file('cover') }).where(eq(t.profiles.userId, owner));
    await db.insert(t.exhibitions).values({ ownerId: owner, title: 'Show', mode: 'page', visibility: 'public', photoMediaIds: [await file('exhibit')] });
    const space = process.env.CREATOR_SPACE_ENABLED; process.env.CREATOR_SPACE_ENABLED = '1';
    const all = async (who?: string) => Promise.all(['avatar', 'cover', 'exhibit'].map(async (k) => (await get(keys[k]!, who)).status));
    try {
      expect(await all('stranger')).toEqual([200, 200, 200]);
      await db.update(t.profiles).set({ publicHold: true }).where(eq(t.profiles.userId, owner));
      expect(await all()).toEqual([404, 404, 404]);
      expect(await all('stranger')).toEqual([404, 404, 404]);
      expect(await all('owner')).toEqual([200, 200, 200]);
    } finally {
      await db.update(t.profiles).set({ publicHold: false }).where(eq(t.profiles.userId, owner));
      if (space === undefined) delete process.env.CREATOR_SPACE_ENABLED; else process.env.CREATOR_SPACE_ENABLED = space;
    }
  });

  it('has public files asked for again every time and never stores private ones', async () => {
    expect((await get(keys.gallery!)).headers.get('cache-control')).toBe('public, no-cache');
    expect((await get(keys.draft!, 'owner')).headers.get('cache-control')).toBe('private, no-store');
    expect((await get(keys.draft!)).headers.get('cache-control')).toBe('no-store');
  });

  it('stops serving a project photo once the project is no longer published', async () => {
    const { eq } = await import('drizzle-orm');
    const [pm] = await db.select().from(t.projectMedia).innerJoin(t.media, eq(t.media.id, t.projectMedia.mediaId)).where(eq(t.media.storageKey, keys.gallery!));
    await db.update(t.projects).set({ status: 'private' }).where(eq(t.projects.id, pm!.project_media.projectId));
    expect((await get(keys.gallery!)).status).toBe(404);
    expect((await get(keys.gallery!, 'owner')).status).toBe(200);
  });
});
