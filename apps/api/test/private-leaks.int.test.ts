// 숨긴 작품의 것이 새지 않는다 (lefa_test DB): 남의 알림의 제목 · 표지, 글 검색의 작품 제목, 내려받기를 끈 작품의 부품 목록 CSV
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { CATALOGS } from '../../web/src/i18n';
import { notificationText } from '../../web/src/lib/notification-text';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('private works don’t leak', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let notificationList: typeof import('../src/lib/queries/notifications')['notificationList'];
  let posts: typeof import('../src/lib/queries/posts');
  const stamp = Date.now(); let storage = '';
  type Who = { id: string; cookie: string };
  let owner: Who; let fan: Who;

  const person = async (name: string): Promise<Who> => {
    const [u] = await db.insert(t.users).values({ email: `leak-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
    await db.insert(t.profiles).values({ userId: u!.id, displayName: `zz${name}`, handle: `leak-${name}-${stamp}` });
    const cookie = randomBytes(24).toString('base64url');
    await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
    return { id: u!.id, cookie };
  };
  const work = async (slug: string, title: string, extra: Partial<typeof import('@lefa/db').projects.$inferInsert> = {}) => {
    const [m] = await db.insert(t.media).values({ ownerId: owner.id, kind: 'image', storageKey: `media/${owner.id}/${slug}-${stamp}.jpg`, mime: 'image/jpeg', bytes: 10 }).returning();
    const [p] = await db.insert(t.projects).values({ ownerId: owner.id, slug: `${slug}-${stamp}`, title, permissions: t.DEFAULT_PERMISSIONS, status: 'published', publishedAt: new Date(), coverMediaId: m!.id, publishedCoverMediaId: m!.id, ...extra }).returning();
    return p!.id;
  };
  const hide = (id: string, set: Partial<typeof import('@lefa/db').projects.$inferInsert>) => db.update(t.projects).set(set).where(o.eq(t.projects.id, id));

  beforeAll(async () => {
    storage = mkdtempSync(join(tmpdir(), 'lefa-leaks-')); process.env.STORAGE_DIR = storage;
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    ({ notificationList } = await import('../src/lib/queries/notifications')); posts = await import('../src/lib/queries/posts');
    owner = await person('owner'); fan = await person('fan');
  });

  it('someone else’s notification stops showing the title and cover once the work is private, a draft or hidden', async () => {
    const made: Record<string, string> = {};
    for (const name of ['private', 'draft', 'hidden', 'unlisted', 'public']) made[name] = await work(`noti-${name}`, `zzOld ${name}`);
    const [post] = await db.insert(t.posts).values({ authorId: owner.id, kind: 'general', body: 'zzPost', visibility: 'public', projectId: made.private! }).returning();
    await db.insert(t.notifications).values([
      ...Object.values(made).map((id) => ({ userId: fan.id, actorId: owner.id, kind: 'reply' as const, targetKind: 'project' as const, targetId: id, data: {} })),
      { userId: fan.id, actorId: owner.id, kind: 'project_update', targetKind: 'project', targetId: made.private!, data: {} },
      { userId: fan.id, actorId: owner.id, kind: 'reply', targetKind: 'post', targetId: post!.id, data: {} },
      { userId: owner.id, actorId: fan.id, kind: 'comment', targetKind: 'project', targetId: made.private!, data: {} },
    ]);
    await hide(made.private!, { visibility: 'private', title: 'zzSecret private' });
    await hide(made.draft!, { status: 'draft', title: 'zzSecret draft' });
    await hide(made.hidden!, { hiddenAt: new Date(), title: 'zzSecret hidden' });
    await hide(made.unlisted!, { visibility: 'unlisted' });

    const items = await notificationList(fan.id);
    expect(JSON.stringify(items)).not.toContain('zzSecret');
    const of = (id: string) => items.filter((i) => i.href?.startsWith(`/projects/${id}`));
    for (const name of ['private', 'draft', 'hidden']) {
      expect(of(made[name]!).length, name).toBeGreaterThan(0);
      for (const n of of(made[name]!)) expect([n.subject, n.thumb], name).toEqual(['a private work', null]);
    }
    // 주소를 아는 사람이 여전히 열 수 있는 것(링크 공개)은 그대로다
    for (const name of ['unlisted', 'public']) { expect(of(made[name]!)[0]!.subject).toBe(`zzOld ${name}`); expect(of(made[name]!)[0]!.thumb).not.toBeNull(); }
    // 그 작품에 딸린 글의 알림도
    expect(items.find((i) => i.href?.startsWith(`/posts/${post!.id}`))!.subject).toBe('your post');
    // 주인은 자기 작품 제목을 계속 본다
    expect((await notificationList(owner.id)).find((i) => i.href?.startsWith(`/projects/${made.private}`))!.subject).toBe('zzSecret private');
    // 대신 넣는 말은 ko · ja로 옮겨진다
    for (const lang of ['ko', 'ja'] as const) {
      const cat = CATALOGS[lang];
      const fill = (s: string, v?: Record<string, string | number>) => (v ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in v ? String(v[k]) : m)) : s);
      const tr = ((s: string, v?: Record<string, string | number>) => fill(cat[s] ?? s, v)) as Parameters<typeof notificationText>[1];
      tr.ctx = (s, c, v) => fill(cat[`${s}|${c}`] ?? cat[s] ?? s, v); tr.plural = (n) => String(n); tr.date = () => '';
      for (const n of of(made.private!)) expect(JSON.stringify(notificationText(n, tr)), `${lang} ${n.kind}`).not.toContain('a private work');
    }
  });

  it('post search matches a work’s title only for works the searcher can find by title', async () => {
    const word = `zzword${stamp}`;
    const ids: Record<string, string> = {};
    for (const name of ['public', 'private', 'draft', 'unlisted', 'hidden']) {
      const id = await work(`find-${name}`, `${word} ${name}`, name === 'public' ? {} : name === 'draft' ? { status: 'draft' } : name === 'hidden' ? { hiddenAt: new Date() } : { visibility: name as 'private' | 'unlisted' });
      const [po] = await db.insert(t.posts).values({ authorId: owner.id, kind: 'general', body: `zzBody ${name} ${stamp}`, visibility: 'public', projectId: id }).returning();
      ids[po!.id] = name;
    }
    const found = async (viewer: string | null) => (await posts.searchPosts(viewer, word)).map((p) => ids[p.id]).sort();
    expect(await found(null)).toEqual(['public']);
    expect(await found(fan.id)).toEqual(['public']);
    expect(await posts.searchPostCount(null, word)).toBe(1);
    expect(await posts.searchPostCount(fan.id, word)).toBe(1);
    // 주인은 자기 작품 제목으로 자기 글을 찾는다
    expect(await found(owner.id)).toEqual(['draft', 'hidden', 'private', 'public', 'unlisted']);
    expect(await posts.searchPostCount(owner.id, word)).toBe(5);
    // 글의 본문 검색은 작품이 숨어도 그대로다
    expect(await posts.searchPostCount(null, `zzBody private ${stamp}`)).toBe(1);
  });

  it('retrying a failed upload keeps the choice made at upload time (a published work doesn’t change by itself)', async () => {
    const wire = await import('../src/wire');
    const retry = async (revisionId: string) => (await app.request('http://lefa.local/api/rpc/studio/retryRevision', { method: 'POST', body: wire.encode([revisionId]), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json', cookie: `lefa_session=${owner.cookie}` } })).status;
    const queued = async (revisionId: string) => (await db.select().from(t.jobs).where(o.sql`${t.jobs.payload}->>'revisionId' = ${revisionId} and ${t.jobs.status} = 'queued'`)).map((j) => (j.payload as { makeCurrent?: boolean }).makeCurrent === true);
    const failed = async (projectId: string, first?: { makeCurrent: boolean }) => {
      const [rv] = await db.insert(t.revisions).values({ projectId, number: 1, source: 'web_upload', sourceFileKey: 'x', sourceFileName: 'm.ldr', status: 'failed' }).returning();
      if (first) await db.insert(t.jobs).values({ kind: 'convert_revision', payload: { revisionId: rv!.id, ...first }, status: 'done' });
      return rv!.id;
    };
    const cases: [string, Parameters<typeof work>[2], { makeCurrent: boolean } | undefined, boolean][] = [
      ['unchecked', {}, { makeCurrent: false }, false],
      ['checked', {}, { makeCurrent: true }, true],
      // 처음 작업이 지워졌으면: 게시 중 작품은 그대로 두고, 초안은 새 버전을 쓴다
      ['published-nojob', {}, undefined, false],
      ['draft-nojob', { status: 'draft' }, undefined, true],
    ];
    for (const [name, extra, first, expected] of cases) {
      const rv = await failed(await work(`retry-${name}`, `zzRetry ${name}`, extra), first);
      expect(await retry(rv)).toBe(200);
      expect(await queued(rv), name).toEqual([expected]);
      await db.delete(t.jobs).where(o.sql`${t.jobs.payload}->>'revisionId' = ${rv}`);
    }
  });

  it('with downloads off, only the owner gets the parts list as CSV', async () => {
    const M = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const fixture = { parts: [{ designation: '3001', name: 'Brick 2 x 4' }], colors: [{ code: 4, name: 'Red', rgb: '#C91A09' }], instances: [{ id: '1', part: 0, color: 4, transform: M }] };
    const id = await work('dl', 'zzDownloads');
    const key = `packages/${id}/v1`; mkdirSync(join(storage, key), { recursive: true }); writeFileSync(join(storage, key, 'parts.json'), JSON.stringify(fixture));
    const [rv] = await db.insert(t.revisions).values({ projectId: id, number: 1, source: 'web_upload', sourceFileKey: 'x', sourceFileName: 'm.io', status: 'ready', packageKey: key, partCount: 1, publishedAt: new Date() }).returning();
    await hide(id, { currentRevisionId: rv!.id });
    const status = async (qs: string, as: Who | null) => (await app.request(`http://lefa.local/api/projects/${id}/missing?${qs}`, as ? { headers: { cookie: `lefa_session=${as.cookie}` } } : {})).status;
    const CSV = ['all=1&format=csv', 'all=1&format=bl-csv', 'all=1', 'format=csv'];
    for (const qs of CSV) {
      if (qs.startsWith('all')) expect(await status(qs, null), qs).toBe(403);
      expect(await status(qs, fan), qs).toBe(403);
      expect(await status(qs, owner), qs).toBe(200);
    }
    // BrickLink에 올리는 Wanted List(XML)는 사는 길이라 그대로 둔다
    expect(await status('all=1&format=bricklink', null)).toBe(200);
    expect(await status('format=bricklink', fan)).toBe(200);
    await hide(id, { permissions: { ...t.DEFAULT_PERMISSIONS, allowDownloads: true } });
    for (const qs of CSV) expect(await status(qs, fan), qs).toBe(200);
    expect(await status('all=1&format=csv', null)).toBe(200);
  });
});
