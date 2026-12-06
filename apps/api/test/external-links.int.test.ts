// 작품의 판매 · 받기 링크 (S1 · EXT-01 ~ 07) 통합 테스트 (lefa_test DB, 실제 웹 경로): 주인만 더하고 고치고 순서를 바꾼다 · 주소 규칙 ·
// 8개 한도 · /out/:id가 세고 302로 넘김(봇 · 본인 · 너무 잦음은 세지 않음) · 볼 수 없는 것은 404 · 링크 신고 → 운영자가 숨김 → 이의 제기 · 프로필 링크 구조화와 옮기기
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';
describe.skipIf(!url)('external links', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let limits: typeof import('../src/lib/limits');
  type Who = { id: string; cookie: string };
  const stamp = Date.now(); const ip = `198.51.100.${stamp % 200}`;
  const who: Record<'owner' | 'fan' | 'staff', Who> = {} as never;
  const proj: Record<'pub' | 'draft' | 'hidden', string> = {} as never;
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    if (!headers.has('user-agent')) headers.set('user-agent', UA);
    if (!headers.has('x-forwarded-for')) headers.set('x-forwarded-for', ip);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const load = async (name: string, path: string, params: Record<string, string>, as: Who | null) =>
    wire.decode<{ data?: any; notFound?: boolean; redirect?: string }>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const add = (projectId: string, input: Record<string, unknown>, as: Who | null = who.owner) => rpc('external-links', 'addExternalLink', [projectId, input], as).then((r) => r.data);
  const linksOf = (projectId: string) => db.select().from(t.externalLinks).where(o.eq(t.externalLinks.projectId, projectId)).orderBy(t.externalLinks.position);
  const clicks = async (id: string) => (await db.select({ n: t.externalLinks.clicks }).from(t.externalLinks).where(o.eq(t.externalLinks.id, id)))[0]!.n;
  const events = (projectId: string) => db.select().from(t.analyticsEvents).where(o.and(o.eq(t.analyticsEvents.kind, 'external_link_clicked'), o.eq(t.analyticsEvents.targetId, projectId)));

  beforeAll(async () => {
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); limits = await import('../src/lib/limits');
    for (const name of ['owner', 'fan', 'staff'] as const) {
      const [u] = await db.insert(t.users).values({ email: `xl-${name}-${stamp}@t.local`, passwordHash: 'x', role: name === 'staff' ? 'staff' : 'member' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `Xl ${name}`, handle: `xl_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const mk = async (k: keyof typeof proj, status: 'published' | 'draft', extra: Partial<typeof t.projects.$inferInsert> = {}) => {
      const [p] = await db.insert(t.projects).values({ ownerId: who.owner.id, title: `Xl ${k} ${stamp}`, slug: `xl-${k}-${stamp}`, status, publishedAt: status === 'published' ? new Date() : null, permissions: t.DEFAULT_PERMISSIONS, ...extra }).returning();
      proj[k] = p!.id;
    };
    await mk('pub', 'published'); await mk('draft', 'draft'); await mk('hidden', 'published', { hiddenAt: new Date() });
    await limits.resetLimits('out:');
  });

  it('lets only the owner add links, and checks every address with the link policy', async () => {
    expect(await add(proj.pub, { kind: 'free', url: 'https://rebrickable.com/mocs/MOC-1/', label: 'Rebrickable' }, who.fan)).toEqual({ error: 'This work isn’t yours, or it was deleted.' });
    expect(await add(proj.pub, { kind: 'free', url: 'https://rebrickable.com/mocs/MOC-1/' }, null)).toEqual({ error: 'Log in first.' });
    for (const [bad, error] of [
      ['http://gumroad.com/l/x', 'Links need to start with https://.'],
      ['javascript:alert(document.cookie)', 'Links need to start with https://.'],
      ['https://admin:hunter2@gumroad.com/', 'Links can’t have a username or password in them.'],
      ['https://169.254.169.254/latest/meta-data/', 'Use the site’s name, not an IP address.'],
      ['https://localhost:3100/api', 'This address is on a private network, so it can’t be added.'],
      ['https://gumroad.com:8443/', 'Links can’t include a port number, like :8080. Remove it and try again.'],
      [`https://gumroad.com/${'x'.repeat(2100)}`, 'That link is too long.'],
    ] as const) expect(await add(proj.pub, { kind: 'paid', url: bad }), bad).toEqual({ error });
    expect(await add(proj.pub, { kind: 'bogus', url: 'https://gumroad.com' })).toEqual({ error: 'Choose what kind of link this is.' });
    expect(await linksOf(proj.pub)).toHaveLength(0);

    expect(await add(proj.pub, { kind: 'free', url: 'rebrickable.com/mocs/MOC-1/', label: '  Rebrickable  ' })).toMatchObject({ ok: true, message: 'Link added' });
    expect(await add(proj.pub, { kind: 'paid', url: 'https://Gumroad.com/l/castle', saleStatus: 'sold_out' })).toMatchObject({ ok: true });
    expect(await add(proj.pub, { kind: 'other', url: 'https://www.flickr.com/photos/x', saleStatus: 'available', label: 'Photos' })).toMatchObject({ ok: true });
    expect((await linksOf(proj.pub)).map((l) => [l.kind, l.label, l.url, l.saleStatus, l.position])).toEqual([
      ['free', 'Rebrickable', 'https://rebrickable.com/mocs/MOC-1/', 'available', 0],
      ['paid', 'gumroad.com', 'https://gumroad.com/l/castle', 'sold_out', 1],
      ['other', 'Photos', 'https://www.flickr.com/photos/x', 'not_for_sale', 2],
    ]);
  });

  it('caps a project at eight links', async () => {
    for (let i = 0; i < 5; i++) expect(await add(proj.draft, { kind: 'free', url: `https://shop${i}.example.com/` })).toMatchObject({ ok: true });
    // 동시에 눌러도 8개를 넘지 않는다
    const burst = await Promise.all([0, 1, 2, 3].map((i) => add(proj.draft, { kind: 'free', url: `https://burst${i}.example.com/` })));
    expect(burst.filter((r) => r.ok)).toHaveLength(3);
    expect(burst.filter((r) => r.error)).toEqual([{ error: 'A work can have up to 8 sales and download links.' }]);
    expect(await linksOf(proj.draft)).toHaveLength(8);
    expect(new Set((await linksOf(proj.draft)).map((l) => l.position)).size).toBe(8);
  });

  it('edits, reorders and removes, but only for the owner and only with the full set', async () => {
    const [a, b, c] = await linksOf(proj.pub);
    expect((await rpc('external-links', 'updateExternalLink', [b!.id, { kind: 'paid', url: 'https://gumroad.com/l/castle', label: 'Gumroad', saleStatus: 'available' }], who.fan)).data).toEqual({ error: 'This work isn’t yours, or it was deleted.' });
    expect((await rpc('external-links', 'updateExternalLink', [b!.id, { kind: 'paid', url: 'ftp://gumroad.com' }], who.owner)).data).toEqual({ error: 'Links need to start with https://.' });
    expect((await rpc('external-links', 'updateExternalLink', [b!.id, { kind: 'paid', url: 'https://gumroad.com/l/castle', label: 'Gumroad', saleStatus: 'available' }], who.owner)).data).toMatchObject({ ok: true });
    expect((await rpc('external-links', 'reorderExternalLinks', [proj.pub, [c!.id, a!.id, b!.id]], who.fan)).data).toEqual({ error: 'This work isn’t yours, or it was deleted.' });
    expect((await rpc('external-links', 'reorderExternalLinks', [proj.pub, [c!.id, a!.id]], who.owner)).data).toEqual({ error: 'The links changed while you were editing. Reload the page and try again.' });
    const other = (await linksOf(proj.draft))[0]!.id;
    expect((await rpc('external-links', 'reorderExternalLinks', [proj.pub, [c!.id, a!.id, other]], who.owner)).data).toMatchObject({ error: expect.any(String) });
    expect((await rpc('external-links', 'reorderExternalLinks', [proj.pub, [c!.id, a!.id, a!.id]], who.owner)).data).toMatchObject({ error: expect.any(String) });
    expect((await rpc('external-links', 'reorderExternalLinks', [proj.pub, [c!.id, a!.id, b!.id]], who.owner)).data).toMatchObject({ ok: true });
    expect((await linksOf(proj.pub)).map((l) => l.label)).toEqual(['Photos', 'Rebrickable', 'Gumroad']);
    expect((await rpc('external-links', 'removeExternalLink', [c!.id], who.fan)).data).toEqual({ error: 'This work isn’t yours, or it was deleted.' });
    expect(await linksOf(proj.pub)).toHaveLength(3);
  });

  it('shows visitors the links in order without the address, and the owner the click counts', async () => {
    const pub = (await load('project', `/projects/${proj.pub}`, { id: proj.pub }, null)).data;
    expect(pub.externalLinks.map((l: { label: string }) => l.label)).toEqual(['Photos', 'Rebrickable', 'Gumroad']);
    expect(pub.externalLinks[2]).toEqual({ id: expect.any(String), kind: 'paid', label: 'Gumroad', host: 'gumroad.com', saleStatus: 'available' });
    expect(JSON.stringify(pub.externalLinks)).not.toContain('https://');
    expect((await load('studio-project', `/studio/projects/${proj.pub}`, { id: proj.pub }, who.fan)).notFound).toBe(true);
    const mine = (await load('studio-project', `/studio/projects/${proj.pub}`, { id: proj.pub }, who.owner)).data;
    expect(mine.externalLinks[1]).toMatchObject({ label: 'Rebrickable', url: 'https://rebrickable.com/mocs/MOC-1/', clicks: 0, hidden: null });
  });

  it('counts a person’s click on /out and redirects without a referrer; bots, the owner and floods are not counted', async () => {
    const [, l] = await linksOf(proj.pub); // Rebrickable
    const r = await web(`/out/${l!.id}`, who.fan, { headers: { referer: `http://lefa.local/projects/${proj.pub}` } });
    expect(r.status).toBe(302);
    expect(r.headers.get('location')).toBe('https://rebrickable.com/mocs/MOC-1/');
    expect(r.headers.get('referrer-policy')).toBe('no-referrer');
    expect(r.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    expect(await clicks(l!.id)).toBe(1);
    expect(await events(proj.pub)).toEqual([expect.objectContaining({ ownerId: who.owner.id, detail: 'rebrickable.com', targetKind: 'project' })]);
    expect((await web(`/out/${l!.id}`, null)).status).toBe(302); // 로그인하지 않은 방문자도 센다
    expect(await clicks(l!.id)).toBe(2);
    for (const ua of ['Googlebot/2.1 (+http://www.google.com/bot.html)', 'facebookexternalhit/1.1', '']) expect((await web(`/out/${l!.id}`, null, { headers: { 'user-agent': ua } })).status, ua).toBe(302);
    expect((await web(`/out/${l!.id}`, who.owner)).status).toBe(302); // 주인 본인
    expect(await clicks(l!.id)).toBe(2);
    expect(await events(proj.pub)).toHaveLength(2);
    // 같은 곳에서 너무 자주: 넘기기는 하고 세지 않는다
    for (let i = 0; i < 125; i++) await limits.rateLimited(`out:${createHash('sha256').update(`${new Date().toISOString().slice(0, 10)}:203.0.113.99`).digest('hex').slice(0, 16)}`, 1000, 60_000);
    const flood = await web(`/out/${l!.id}`, null, { headers: { 'x-forwarded-for': '203.0.113.99' } });
    expect(flood.status).toBe(302);
    expect(await clicks(l!.id)).toBe(2);
    await limits.resetLimits('out:');
  });

  it('returns the same 404 for links the viewer can’t see', async () => {
    const draftLink = (await linksOf(proj.draft))[0]!;
    const [hiddenProjLink] = await db.insert(t.externalLinks).values({ projectId: proj.hidden, kind: 'free', label: 'x', url: 'https://x.example.com/' }).returning();
    for (const [path, as] of [[`/out/${draftLink.id}`, null], [`/out/${draftLink.id}`, who.fan], [`/out/${hiddenProjLink!.id}`, who.fan], ['/out/not-a-uuid', null], [`/out/${crypto.randomUUID()}`, null]] as const) {
      const r = await web(path, as);
      expect(r.status, path).toBe(404);
      expect(r.headers.get('location')).toBeNull();
    }
    // 주인은 자기 초안의 링크를 열어 볼 수 있다 (세지는 않는다)
    expect((await web(`/out/${draftLink.id}`, who.owner)).status).toBe(302);
    expect(await clicks(draftLink.id)).toBe(0);
    // 저장 뒤 규칙이 바뀐 주소(막는 목록 등)는 넘기지 않는다
    const [legacy] = await db.insert(t.externalLinks).values({ projectId: proj.pub, kind: 'free', label: 'old', url: 'http://old.example.com/' }).returning();
    expect((await web(`/out/${legacy!.id}`, who.fan)).status).toBe(404);
    await db.delete(t.externalLinks).where(o.eq(t.externalLinks.id, legacy!.id));
  });

  it('lets people report a link; staff can hide it, which removes it everywhere until an appeal restores it', async () => {
    const gum = (await linksOf(proj.pub)).find((l) => l.label === 'Gumroad')!;
    expect((await rpc('settings', 'reportContent', ['link', gum.id, 'spam', 'fake shop'], who.fan)).data).toMatchObject({ ok: true });
    expect((await rpc('settings', 'reportContent', ['link', crypto.randomUUID(), 'spam'], who.fan)).data).toEqual({ error: 'This item is no longer available.' });
    const q = (await load('ops-reports', '/ops/reports', {}, who.staff)).data;
    const g = q.groups.find((x: { id: string }) => x.id === gum.id);
    expect(g).toMatchObject({ kind: 'link', reports: 1, target: { title: 'Gumroad', body: 'Gumroad\nhttps://gumroad.com/l/castle', ownerId: who.owner.id, url: `/projects/${proj.pub}` } });
    expect((await load('ops-report', `/ops/reports/link/${gum.id}`, { kind: 'link', id: gum.id }, who.staff)).data.reports).toHaveLength(1);
    expect((await rpc('moderation', 'decideReports', ['link', gum.id, { action: 'hide', message: 'This shop sells copies.' }], who.fan)).notFound).toBe(true);
    expect((await rpc('moderation', 'decideReports', ['link', gum.id, { action: 'hide', message: 'This shop sells copies.' }], who.staff)).data).toEqual({ ok: true });

    expect((await linksOf(proj.pub)).find((l) => l.id === gum.id)!.hiddenAt).not.toBeNull();
    expect((await load('project', `/projects/${proj.pub}`, { id: proj.pub }, null)).data.externalLinks.map((l: { label: string }) => l.label)).toEqual(['Photos', 'Rebrickable']);
    expect((await load('project', `/projects/${proj.pub}`, { id: proj.pub }, who.owner)).data.externalLinks).toHaveLength(2);
    expect((await web(`/out/${gum.id}`, who.fan)).status).toBe(404);
    expect((await web(`/out/${gum.id}`, who.owner)).status).toBe(404);
    const [note] = await db.select().from(t.notifications).where(o.and(o.eq(t.notifications.userId, who.owner.id), o.sql`${t.notifications.kind}::text = 'moderation'`));
    expect(note).toMatchObject({ targetKind: 'project', targetId: proj.pub, data: { moderation: { action: 'hidden', kind: 'link', title: 'Gumroad' } } });
    const studio = (await load('studio-project', `/studio/projects/${proj.pub}`, { id: proj.pub }, who.owner)).data;
    expect(studio.externalLinks.find((l: { id: string }) => l.id === gum.id)).toMatchObject({ hidden: { reason: 'Spam or advertising', message: 'This shop sells copies.', appeal: null } });

    // 주인만 이의 제기 → 받아들이면 다시 보인다
    expect((await rpc('moderation', 'appealDecision', ['link', gum.id, 'It is my own shop.'], who.fan)).data).toEqual({ error: 'There is nothing to appeal here.' });
    expect((await rpc('moderation', 'appealDecision', ['link', gum.id, 'It is my own shop.'], who.owner)).data).toEqual({ ok: true });
    expect((await load('studio-project', `/studio/projects/${proj.pub}`, { id: proj.pub }, who.owner)).data.externalLinks.find((l: { id: string }) => l.id === gum.id).hidden.appeal).toBe('open');
    const [ap] = await db.select().from(t.appeals).where(o.and(o.eq(t.appeals.targetKind, 'link'), o.eq(t.appeals.targetId, gum.id)));
    expect((await rpc('moderation', 'decideAppealAs', [ap!.id, true], who.staff)).data).toEqual({ ok: true });
    expect((await web(`/out/${gum.id}`, who.fan)).status).toBe(302);
    expect((await load('project', `/projects/${proj.pub}`, { id: proj.pub }, null)).data.externalLinks).toHaveLength(3);
  });

  it('removes links with their project', async () => {
    expect((await rpc('external-links', 'removeExternalLink', [(await linksOf(proj.pub))[0]!.id], who.owner)).data).toMatchObject({ ok: true, message: 'Link removed' });
    expect(await linksOf(proj.pub)).toHaveLength(2);
    await db.delete(t.projects).where(o.eq(t.projects.id, proj.draft));
    expect(await linksOf(proj.draft)).toHaveLength(0);
  });

  describe('profile links', () => {
    const save = (fields: [string, string][], as: Who) => {
      const body = new FormData(); body.set('__args', wire.encode([null, { __form: 1 }]));
      body.append('__1:displayName', 'Xl owner'); body.append('__1:handle', `xl_owner_${stamp}`.slice(0, 30));
      for (const [k, v] of fields) body.append(`__1:${k}`, v);
      return Promise.resolve(web('/api/rpc/settings/saveProfile', as, { method: 'POST', body, headers: { 'x-lefa-rpc': '1' } })).then(async (r) => wire.decode<{ data?: any }>(await r.text()).data); // eslint-disable-line @typescript-eslint/no-explicit-any
    };
    const stored = async () => (await db.select({ links: t.profiles.links }).from(t.profiles).where(o.eq(t.profiles.userId, who.owner.id)))[0]!.links;
    const row = (kind: string, label: string, u: string): [string, string][] => [['linkKind', kind], ['linkLabel', label], ['linkUrl', u]];

    it('saves named links in order, checked with the same policy', async () => {
      expect(await save([['linksSent', '1'], ...row('shop', 'My shop', 'shop.example.com/me'), ...row('social', '', 'https://www.instagram.com/me')], who.owner)).toMatchObject({ ok: true });
      expect(await stored()).toEqual([{ kind: 'shop', label: 'My shop', url: 'https://shop.example.com/me' }, { kind: 'social', label: 'instagram.com', url: 'https://www.instagram.com/me' }]);
      expect(await save([['linksSent', '1'], ...row('website', 'x', 'javascript:alert(1)')], who.owner)).toEqual({ error: 'Links need to start with https://.' });
      expect(await save([['linksSent', '1'], ...[0, 1, 2, 3, 4, 5, 6, 7, 8].flatMap((i) => row('website', '', `https://s${i}.example.com`))], who.owner)).toEqual({ error: 'You can add up to 8 links.' });
      expect(await stored()).toHaveLength(2); // 틀리면 아무것도 바꾸지 않는다
      // 링크 칸을 보내지 않은 저장(다른 칸만)은 링크를 건드리지 않는다
      expect(await save([], who.owner)).toMatchObject({ ok: true });
      expect(await stored()).toHaveLength(2);
      // 예전 화면이 보내는 한 칸짜리 목록도 받는다
      expect(await save([['links', 'mirakang.dev\nflickr.com/photos/me']], who.owner)).toMatchObject({ ok: true });
      expect((await stored()).map((l) => l.url)).toEqual(['https://mirakang.dev/', 'https://flickr.com/photos/me']);
      // 다 지우기
      expect(await save([['linksSent', '1']], who.owner)).toMatchObject({ ok: true });
      expect(await stored()).toEqual([]);
    });

    it('migrates old string lists into named links and keeps reading either shape', async () => {
      const handle = `xl_owner_${stamp}`.slice(0, 30);
      await db.execute(o.sql`update profiles set links = ${JSON.stringify(['mirakang.dev', 'http://Shop.Example.com/a?b=1', 'www.flickr.com/photos/mira'])}::jsonb where user_id = ${who.owner.id}`);
      // 마이그레이션 전 값도 읽힌다 (공개 프로필 · 설정)
      expect((await load('profile', `/@${handle}`, { at: `@${handle}` }, null)).data.p.links.map((l: { url: string }) => l.url)).toEqual(['https://mirakang.dev/', 'https://shop.example.com/a?b=1', 'https://www.flickr.com/photos/mira']);
      // 0044의 옮기기 문장을 이 행에 다시 돌린다 (이미 옮긴 행은 그대로)
      const sqlText = readFileSync(new URL('../../../packages/db/migrations/0044_external_links.sql', import.meta.url), 'utf8');
      const update = sqlText.slice(sqlText.indexOf('UPDATE "profiles"'));
      await db.execute(o.sql.raw(update));
      await db.execute(o.sql.raw(update));
      expect(await stored()).toEqual([
        { kind: 'website', label: 'mirakang.dev', url: 'https://mirakang.dev' },
        { kind: 'website', label: 'Shop.Example.com', url: 'https://Shop.Example.com/a?b=1' },
        { kind: 'website', label: 'flickr.com', url: 'https://www.flickr.com/photos/mira' },
      ]);
      const p = (await load('profile', `/@${handle}`, { at: `@${handle}` }, null)).data.p;
      expect(p.links).toEqual([
        { kind: 'website', label: 'mirakang.dev', url: 'https://mirakang.dev/' },
        { kind: 'website', label: 'Shop.Example.com', url: 'https://shop.example.com/a?b=1' },
        { kind: 'website', label: 'flickr.com', url: 'https://www.flickr.com/photos/mira' },
      ]);
      const settings = (await load('settings', '/settings/profile', { section: 'profile' }, who.owner)).data;
      expect(settings.profile.links).toHaveLength(3);
    });
  });
});
