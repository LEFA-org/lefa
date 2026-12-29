// R12: 비공개 · 게시 해제 · 삭제 직후의 새 요청은 캐시에 기대지 않고 서버에 다시 묻고 막힌다 (파일 · 3D 패키지 · 공유 카드 · sitemap).
// 바뀌지 않았으면 ETag로 304 — 저장소(R2)는 읽지 않는다
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('a work that stops being public is gone on the next request', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db');
  let storage: typeof import('../src/lib/storage');
  const s = Date.now();
  let owner = ''; let ownerCookie = ''; let project = ''; let photo = ''; let revision = ''; let packageKey = '';
  const get = (path: string, headers: Record<string, string> = {}) => app.request(`http://lefa.local${path}`, { headers });
  const asOwner = () => ({ cookie: `lefa_session=${ownerCookie}` });
  const set = (v: Partial<{ status: 'draft' | 'published'; visibility: 'public' | 'unlisted' | 'private'; permissions: import('@lefa/db').ProjectPermissions }>) =>
    db.update(t.projects).set(v).where(eq(t.projects.id, project));
  const inSitemap = async () => (await (await get('/sitemap.xml')).text()).includes(`/projects/${project}<`);

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-viscache-'));
    t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    storage = await import('../src/lib/storage');
    const [u] = await db.insert(t.users).values({ email: `viscache-${s}@t.local`, passwordHash: 'x' }).returning();
    owner = u!.id; ownerCookie = randomBytes(24).toString('base64url');
    await db.insert(t.sessions).values({ id: createHash('sha256').update(ownerCookie).digest('hex'), userId: owner, expiresAt: new Date(Date.now() + 3600_000) });
    await db.insert(t.profiles).values({ userId: owner, displayName: 'Owner', handle: `vc${s.toString(36)}` });
  });

  // 시험마다 새 공개 작품 하나: 사진 한 장 · 3D 패키지 하나
  beforeEach(async () => {
    const [p] = await db.insert(t.projects).values({ ownerId: owner, title: `Cache ${randomUUID()}`, slug: `vc-${randomUUID()}`, status: 'published', visibility: 'public', permissions: t.DEFAULT_PERMISSIONS, publishedAt: new Date() }).returning();
    project = p!.id;
    photo = `media/${owner}/${randomUUID()}.jpg`; await storage.put(photo, Buffer.from('0123456789'));
    const [m] = await db.insert(t.media).values({ ownerId: owner, kind: 'image', storageKey: photo, mime: 'image/jpeg', bytes: 10 }).returning();
    await db.insert(t.projectMedia).values({ projectId: project, mediaId: m!.id, position: 0 });
    await db.insert(t.projectMediaPublished).values({ projectId: project, mediaId: m!.id, position: 0 });
    packageKey = `packages/${project}/${randomUUID()}`; await storage.put(`${packageKey}/manifest.json`, Buffer.from('{}'));
    await storage.put(`${packageKey}/parts.json`, Buffer.from(JSON.stringify({ parts: [{ designation: '3001', name: 'Brick', category: 'Brick' }], colors: [], instances: [] })));
    const [rv] = await db.insert(t.revisions).values({ projectId: project, number: 1, source: 'web_upload', sourceFileKey: `sources/${randomUUID()}.ldr`, sourceFileName: 'x.ldr', status: 'ready', packageKey, publishedAt: new Date() }).returning();
    revision = rv!.id;
  });

  it('a public file is revalidated every time, and the revalidation reads nothing from storage', async () => {
    const first = await get(`/files/${photo}`);
    expect(first.status).toBe(200);
    expect(first.headers.get('cache-control')).toBe('public, no-cache');
    const etag = first.headers.get('etag')!;
    expect(etag).toMatch(/^"[^"]+"$/);
    await storage.remove(photo); // 저장소를 읽으면 404가 난다 — 304는 읽지 않아야 나온다
    const again = await get(`/files/${photo}`, { 'if-none-match': etag });
    expect(again.status).toBe(304);
    expect(await again.text()).toBe('');
    expect(again.headers.get('cache-control')).toBe('public, no-cache');
    expect(again.headers.get('etag')).toBe(etag);
  });

  for (const [name, change] of [
    ['made private', () => set({ visibility: 'private' })],
    ['unpublished', () => set({ status: 'draft' })],
    ['deleted', () => db.delete(t.projects).where(eq(t.projects.id, project))],
  ] as const) {
    it(`a work that is ${name}: the cached copy is refused, and the address is out of the sitemap`, async () => {
      const etag = (await get(`/files/${photo}`)).headers.get('etag')!;
      expect(await inSitemap()).toBe(true);
      await change();
      const after = await get(`/files/${photo}`, { 'if-none-match': etag });
      expect(after.status).toBe(404);
      expect(after.headers.get('cache-control')).toBe('no-store');
      expect(after.headers.get('x-robots-tag')).toBe('noindex');
      expect(await inSitemap()).toBe(false);
      const page = await (await get(`/api/load/project?__p=${encodeURIComponent(JSON.stringify({ id: project }))}&__path=/projects/${project}`)).text();
      expect(page).toContain('"notFound":true');
    });
  }

  it('a byte range sent with the matching If-Range is served; a stale one gets the whole file', async () => {
    const etag = (await get(`/files/${photo}`)).headers.get('etag')!;
    const part = await get(`/files/${photo}`, { range: 'bytes=2-4', 'if-range': etag });
    expect([part.status, await part.text()]).toEqual([206, '234']);
    const stale = await get(`/files/${photo}`, { range: 'bytes=2-4', 'if-range': '"old"' });
    expect([stale.status, await stale.text()]).toEqual([200, '0123456789']);
  });

  it('a private file is never stored, even when the browser still has a tag for it', async () => {
    const etag = (await get(`/files/${photo}`)).headers.get('etag')!;
    await set({ visibility: 'private' });
    const mine = await get(`/files/${photo}`, { ...asOwner(), 'if-none-match': etag });
    expect(mine.status).toBe(200);
    expect(mine.headers.get('cache-control')).toBe('private, no-store');
    expect(mine.headers.get('x-robots-tag')).toBe('noindex');
  });

  it('the 3D package is revalidated too: 304 while visible, refused once private', async () => {
    const first = await get(`/api/revisions/${revision}/manifest.json`);
    expect(first.status).toBe(200);
    expect(first.headers.get('cache-control')).toBe('private, no-cache');
    const etag = first.headers.get('etag')!;
    expect((await get(`/api/revisions/${revision}/manifest.json`, { 'if-none-match': etag })).status).toBe(304);
    await set({ visibility: 'private' });
    expect((await get(`/api/revisions/${revision}/manifest.json`, { 'if-none-match': etag })).status).toBe(403);
  });

  it('hiding the parts list changes the tag of parts.json, so the named copy is not reused', async () => {
    const named = await get(`/api/revisions/${revision}/parts.json`);
    const etag = named.headers.get('etag')!;
    await set({ permissions: { ...t.DEFAULT_PERMISSIONS, viewParts: 'nobody' } });
    const hidden = await get(`/api/revisions/${revision}/parts.json`, { 'if-none-match': etag });
    expect(hidden.status).toBe(200);
    expect(await hidden.text()).toContain('Hidden part');
    expect(hidden.headers.get('etag')).not.toBe(etag);
    expect((await get(`/api/revisions/${revision}/parts.json`, { 'if-none-match': hidden.headers.get('etag')! })).status).toBe(304);
  });

  it('the share card and the sitemap are asked for again every time', async () => {
    const card = await get(`/og/projects/${project}.png`);
    expect(card.headers.get('cache-control')).toBe('public, no-cache');
    const etag = card.headers.get('etag')!;
    expect((await get(`/og/projects/${project}.png`, { 'if-none-match': etag })).status).toBe(304);
    expect((await get('/sitemap.xml')).headers.get('cache-control')).toBe('public, no-cache');
    await set({ visibility: 'private' });
    const after = await get(`/og/projects/${project}.png`, { 'if-none-match': etag });
    expect(after.status).toBe(200); // 기본 카드
    expect(after.headers.get('etag')).not.toBe(etag);
  }, 30_000);
});
