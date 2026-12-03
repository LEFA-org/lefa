// 공유 카드 (S1 · SHW-03): GET /og/projects/:id.png · /og/u/:handle.png · /og/default.png (lefa_test DB).
// 주소로 열 수 있는 작품(링크 공개 포함)만 그 작품의 카드, 초안 · 비공개 · 숨김 · 정지 · 없는 것은 기본 카드와 같은 바이트 — 제목 · 표지가 새지 않는다
import { randomUUID } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { beforeAll, describe, expect, it } from 'vitest';
import { imageSize } from '../src/lib/image';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('share cards', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db');
  const stamp = Date.now(); const tag = `og${stamp}`;
  const user: Record<string, string> = {}; const proj: Record<string, string> = {};
  let fallback: Buffer;
  const get = (path: string, headers: Record<string, string> = {}, method = 'GET') => app.request(`http://lefa.local${path}`, { method, headers });
  const bytes = async (r: Response) => Buffer.from(await r.arrayBuffer());

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-og-'));
    t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    const { put } = await import('../src/lib/storage');
    const jpeg = (r: number, g: number, b: number) => sharp({ create: { width: 800, height: 600, channels: 3, background: { r, g, b } } }).jpeg().toBuffer();
    const image = async (ownerId: string, n: number) => {
      const key = `media/${ownerId}/${randomUUID()}.jpg`; await put(key, await jpeg(40 * n, 120, 200));
      return (await db.insert(t.media).values({ ownerId, kind: 'image', storageKey: key, mime: 'image/jpeg', width: 800, height: 600, bytes: 1000 }).returning())[0]!.id;
    };
    const person = async (name: string, extra: Partial<typeof t.users.$inferInsert> = {}) => {
      const [u] = await db.insert(t.users).values({ email: `${tag}-${name}@t.local`, passwordHash: 'x', ...extra }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `Og ${name}`, handle: `${tag}-${name}`, avatarMediaId: name === 'owner' ? await image(u!.id, 1) : null });
      user[name] = u!.id;
    };
    await person('owner'); await person('gone', { suspendedUntil: new Date(Date.now() + 86_400_000) });
    const mk = async (name: string, status: 'draft' | 'published' | 'private', visibility: 'public' | 'unlisted' | 'private', extra: Partial<typeof t.projects.$inferInsert> = {}, ownerId = user.owner!) => {
      const m = await image(ownerId, 2);
      const [p] = await db.insert(t.projects).values({ ownerId, title: `${tag} ${name} secret title`, slug: `${tag}-${name}`, status, visibility, permissions: t.DEFAULT_PERMISSIONS,
        coverMediaId: m, publishedCoverMediaId: status === 'published' ? m : null, publishedAt: status === 'published' ? new Date() : null, ...extra }).returning();
      proj[name] = p!.id;
    };
    await mk('public', 'published', 'public'); await mk('unlisted', 'published', 'unlisted'); await mk('nocover', 'published', 'public', { coverMediaId: null, publishedCoverMediaId: null });
    await mk('draft', 'draft', 'public'); await mk('private', 'published', 'private'); await mk('hidden', 'published', 'public', { hiddenAt: new Date() });
    await mk('gone', 'published', 'public', {}, user.gone!);
    fallback = await bytes(await get('/og/default.png'));
  }, 60_000);

  it('the site card is a cached 1200×630 PNG that search engines leave alone', async () => {
    const r = await get('/og/default.png');
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toBe('image/png');
    expect(r.headers.get('cache-control')).toMatch(/^public, max-age=86400/);
    expect(r.headers.get('x-robots-tag')).toBe('noindex');
    expect(imageSize(fallback)).toMatchObject({ width: 1200, height: 630, mime: 'image/png' });
    expect(Number(r.headers.get('content-length'))).toBe(fallback.length);
    const again = await get('/og/default.png', { 'if-none-match': r.headers.get('etag')! });
    expect(again.status).toBe(304);
    expect((await get('/og/default.png', {}, 'HEAD')).headers.get('content-type')).toBe('image/png');
  });

  it('a public or link-only work gets its own card, with an ETag that answers 304', async () => {
    for (const n of ['public', 'unlisted', 'nocover']) {
      const r = await get(`/og/projects/${proj[n]}.png`);
      expect(r.status, n).toBe(200);
      expect(r.headers.get('content-type')).toBe('image/png');
      expect(r.headers.get('cache-control')).toMatch(/^public, max-age=86400/);
      const png = await bytes(r);
      expect(imageSize(png), n).toMatchObject({ width: 1200, height: 630 });
      expect(png.equals(fallback), `${n} got the site card`).toBe(false);
      expect(png.length, n).toBeLessThan(1_000_000);
      const etag = r.headers.get('etag')!;
      expect(etag).toMatch(/^"og\d+-/);
      const again = await get(`/og/projects/${proj[n]}.png`, { 'if-none-match': etag });
      expect(again.status).toBe(304);
      expect(await again.text()).toBe('');
    }
  }, 30_000);

  it('drafts, private, hidden, suspended, missing and malformed ids all get the same site card, cached only briefly', async () => {
    const paths = [...['draft', 'private', 'hidden', 'gone'].map((n) => `/og/projects/${proj[n]}.png`), `/og/projects/${randomUUID()}.png`, '/og/projects/nope.png', `/og/projects/${proj.public}`, `/og/projects/${proj.public}.jpg`];
    for (const path of paths) {
      const r = await get(path);
      expect(r.status, path).toBe(200);
      expect(r.headers.get('cache-control'), path).toMatch(/^public, max-age=600/);
      expect((await bytes(r)).equals(fallback), `${path} is not the site card`).toBe(true);
    }
  });

  it('the card changes when the title changes', async () => {
    const before = (await get(`/og/projects/${proj.public}.png`)).headers.get('etag');
    await db.update(t.projects).set({ title: `${tag} renamed` }).where((await import('drizzle-orm')).eq(t.projects.id, proj.public!));
    const after = await get(`/og/projects/${proj.public}.png`, { 'if-none-match': before! });
    expect(after.status).toBe(200);
    expect(after.headers.get('etag')).not.toBe(before);
  }, 30_000);

  it('the profile card follows the listed works: hiding one changes it, a link-only one never shows', async () => {
    const before = (await get(`/og/u/${tag}-owner.png`)).headers.get('etag');
    await db.update(t.projects).set({ hiddenAt: new Date() }).where((await import('drizzle-orm')).eq(t.projects.id, proj.nocover!));
    const after = (await get(`/og/u/${tag}-owner.png`)).headers.get('etag');
    expect(after).not.toBe(before); // 작품 수가 줄었다
    await db.update(t.projects).set({ visibility: 'unlisted' }).where((await import('drizzle-orm')).eq(t.projects.id, proj.nocover!));
    await db.update(t.projects).set({ hiddenAt: null }).where((await import('drizzle-orm')).eq(t.projects.id, proj.nocover!));
    expect((await get(`/og/u/${tag}-owner.png`)).headers.get('etag')).toBe(after); // 링크 공개는 프로필 카드에 세지 않는다
  }, 30_000);

  it('a profile card by handle or ~id; suspended and unknown people get the site card', async () => {
    for (const path of [`/og/u/${tag}-owner.png`, `/og/u/${tag.toUpperCase()}-OWNER.png`, `/og/u/~${user.owner}.png`]) {
      const r = await get(path);
      expect(r.status, path).toBe(200);
      const png = await bytes(r);
      expect(imageSize(png), path).toMatchObject({ width: 1200, height: 630 });
      expect(png.equals(fallback), `${path} got the site card`).toBe(false);
    }
    for (const path of [`/og/u/${tag}-gone.png`, `/og/u/~${user.gone}.png`, `/og/u/${tag}-nobody.png`, '/og/u/~not-a-uuid.png', '/og/u/%E0%A4%A.png', `/og/u/${tag}-owner`]) {
      expect((await bytes(await get(path))).equals(fallback), path).toBe(true);
    }
  }, 30_000);
});
