// 부적절한 말 검사 통합 테스트 (lefa_test DB, 실제 액션 경로): 닉네임 · 핸들 · 글 · 댓글 · 프로젝트 제목 · 태그 · 컬렉션 · 링크 이름 · Litor 제목이 걸러지고,
// 멀쩡한 글은 저장되고, 고치지 않은 예전 글은 그대로 저장되며, 신고 · 지원 · 검색처럼 걸러 주지 않는 곳은 막지 않는다
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
// 심한 낱말을 파일에 적지 않으려고 조각으로 나눠 쓴다 (목록에 있는 가벼운 욕설)
const BAD = ['sh', 'it'].join('');
const SORRY = 'Please don’t use inappropriate words here.';
describe.skipIf(!url)('content filter in the real actions', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let tokens: typeof import('../src/lib/tokens');
  type Who = { id: string; cookie: string };
  const stamp = Date.now(); const ip = `198.51.100.${(stamp % 150) + 20}`;
  const who: Record<'owner' | 'fan', Who> = {} as never;
  let project = ''; let apiToken = '';
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    if (!headers.has('x-forwarded-for')) headers.set('x-forwarded-for', ip);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null) =>
    wire.decode<{ data?: any; notFound?: boolean; redirect?: string }>(await (await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  /** useActionState 꼴의 폼 액션: (앞 인자들, 이전 상태 null, FormData) — 폼 칸은 __0:이름 */
  const form = async (mod: string, fn: string, fields: [string, string][], as: Who | null, lead: unknown[] = []) => {
    const body = new FormData(); body.set('__args', wire.encode([...lead, null, { __form: 0 }]));
    for (const [k, v] of fields) body.append(`__0:${k}`, v);
    return wire.decode<{ data?: any; notFound?: boolean; redirect?: string }>(await (await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body, headers: { 'x-lefa-rpc': '1' } })).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const profile = (fields: [string, string][], as = who.owner) => form('settings', 'saveProfile', [...Object.entries({ displayName: 'Cf Owner', handle: `cf_owner_${stamp}`.slice(0, 30), ...Object.fromEntries(fields.filter(([k]) => !k.startsWith('link') || k === 'linksSent')) }), ...fields.filter(([k]) => k.startsWith('link') && k !== 'linksSent')], as).then((r) => r.data);
  const profileOf = async () => (await db.select().from(t.profiles).where(o.eq(t.profiles.userId, who.owner.id)))[0]!;
  const litor = (path: string, init: RequestInit = {}) => app.request(`http://lefa.local/api/litor/v1${path}`, { ...init, headers: { authorization: `Bearer ${apiToken}`, 'content-type': 'application/json' } });

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-cf-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default; wire = await import('../src/wire'); tokens = await import('../src/lib/tokens');
    for (const name of ['owner', 'fan'] as const) {
      const [u] = await db.insert(t.users).values({ email: `cf-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `Cf ${name}`, handle: `cf_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const [pr] = await db.insert(t.projects).values({ ownerId: who.owner.id, title: `Cf castle ${stamp}`, slug: `cf-${stamp}`, status: 'published', publishedAt: new Date(), permissions: t.DEFAULT_PERMISSIONS, tags: ['castle'] }).returning();
    project = pr!.id;
    apiToken = await tokens.createToken(who.owner.id, 'Cf test');
  });

  it('rejects a bad display name on signup and creates no account', async () => {
    const email = `cf-signup-${stamp}@t.local`;
    const r = await form('auth', 'signup', [['name', `Big ${BAD} head`], ['email', email], ['password', 'brick1234'], ['age', 'on'], ['agree', 'on']], null);
    expect(r.data).toMatchObject({ error: SORRY });
    expect(await db.select().from(t.users).where(o.eq(t.users.email, email))).toHaveLength(0);
    const ok = await form('auth', 'signup', [['name', 'Rina Builder'], ['email', email], ['password', 'brick1234'], ['age', 'on'], ['agree', 'on']], null);
    expect(ok.data?.error).toBeUndefined();
    expect(await db.select().from(t.users).where(o.eq(t.users.email, email))).toHaveLength(1);
  });

  it('checks the display name, handle and bio when saving the profile, and keeps what was saved', async () => {
    expect(await profile([['displayName', `Mr ${BAD}`]])).toEqual({ error: SORRY });
    expect(await profile([['handle', `${BAD}_fan_${stamp}`.slice(0, 30)]])).toEqual({ error: SORRY });
    expect(await profile([['handle', `x${BAD}x`]])).toEqual({ error: SORRY });
    expect(await profile([['bio', `I love this ${BAD}`]])).toEqual({ error: SORRY });
    expect((await profileOf()).displayName).toBe('Cf owner');
    expect(await profile([['displayName', 'Cf Builder'], ['bio', 'I build castles.']])).toMatchObject({ ok: true });
    expect((await profileOf()).displayName).toBe('Cf Builder');
    // 예전에 저장된 값을 그대로 두고 저장하는 것은 막지 않는다 (고친 칸만 본다)
    await db.update(t.profiles).set({ bio: `old ${BAD} bio` }).where(o.eq(t.profiles.userId, who.owner.id));
    expect(await profile([['bio', `old ${BAD} bio`]])).toMatchObject({ ok: true });
    expect(await profile([['bio', `new ${BAD} bio`]])).toEqual({ error: SORRY });
    await db.update(t.profiles).set({ bio: '' }).where(o.eq(t.profiles.userId, who.owner.id));
  });

  it('checks profile link names', async () => {
    const bad = await profile([['linksSent', '1'], ['linkKind', 'website'], ['linkLabel', `My ${BAD}`], ['linkUrl', 'https://example.com/me']]);
    expect(bad).toEqual({ error: SORRY });
    expect(await profile([['linksSent', '1'], ['linkKind', 'website'], ['linkLabel', 'My site'], ['linkUrl', 'https://example.com/me']])).toMatchObject({ ok: true });
  });

  it('checks the handle in the signup availability check too', async () => {
    expect(await rpc('auth', 'checkHandleAvailable', [`${BAD}_lover`], null)).toMatchObject({ data: { ok: false, error: SORRY } });
    expect(await rpc('auth', 'checkHandleAvailable', [`free_cf_${stamp}`], null)).toMatchObject({ data: { ok: true } });
  });

  it('rejects bad comments, replies and edits, and accepts clean ones', async () => {
    expect((await rpc('comments', 'addComment', ['project', project, `this is ${BAD}`], who.fan)).data).toEqual({ ok: false, error: SORRY });
    expect(await db.select().from(t.comments).where(o.eq(t.comments.targetId, project))).toHaveLength(0);
    const ok = (await rpc('comments', 'addComment', ['project', project, 'Lovely tower'], who.fan)).data;
    expect(ok).toMatchObject({ ok: true });
    expect((await rpc('comments', 'addComment', ['project', project, `you ${BAD.toUpperCase()}`, ok.id], who.owner)).data).toEqual({ ok: false, error: SORRY });
    expect((await rpc('comments', 'editComment', [ok.id, `now ${BAD}`], who.fan)).data).toEqual({ ok: false, error: SORRY });
    expect((await rpc('comments', 'editComment', [ok.id, 'Lovely tall tower'], who.fan)).data).toMatchObject({ ok: true });
    expect((await db.select().from(t.comments).where(o.eq(t.comments.id, ok.id)))[0]!.body).toBe('Lovely tall tower');
  });

  it('rejects a bad post and accepts a clean one; an old draft can only be published once its text is clean', async () => {
    const save = (fields: [string, string][], postId: string | null = null) => form('studio', 'savePost', [['kind', 'general'], ...fields], who.owner, [postId]).then((r) => r.data);
    expect(await save([['body', `What a ${BAD} day`], ['visibility', 'public']])).toEqual({ error: SORRY });
    expect(await db.select().from(t.posts).where(o.eq(t.posts.authorId, who.owner.id))).toHaveLength(0);
    await save([['body', 'Progress on the tower'], ['visibility', 'public']]);
    const [mine] = await db.select().from(t.posts).where(o.eq(t.posts.authorId, who.owner.id));
    expect(mine).toMatchObject({ body: 'Progress on the tower' });
    // 가져온 초안처럼 이미 글에 부적절한 말이 있는 초안: 고치지 않고 공개하면 막고, 초안으로 다시 저장하는 것은 막지 않는다
    const [draft] = await db.insert(t.posts).values({ authorId: who.owner.id, kind: 'progress', body: `imported ${BAD}`, visibility: 'draft' }).returning();
    expect(await save([['body', `imported ${BAD}`], ['visibility', 'draft']], draft!.id)).not.toEqual({ error: SORRY });
    expect(await save([['body', `imported ${BAD}`], ['visibility', 'public']], draft!.id)).toEqual({ error: SORRY });
    await save([['body', 'imported and cleaned'], ['visibility', 'public']], draft!.id);
    expect((await db.select().from(t.posts).where(o.eq(t.posts.id, draft!.id)))[0]).toMatchObject({ body: 'imported and cleaned', visibility: 'public' });
  });

  it('rejects a bad project title, description, category and tags; a clean project is saved', async () => {
    const create = (fields: [string, string][]) => form('studio', 'createProject', fields, who.owner).then((r) => r.data);
    expect(await create([['title', `The ${BAD} castle`]])).toEqual({ error: SORRY });
    expect(await create([['title', 'Good castle'], ['description', `it is ${BAD}`]])).toEqual({ error: SORRY });
    expect(await create([['title', 'Good castle'], ['tags', `castle ${BAD}`]])).toEqual({ error: SORRY });
    expect(await create([['title', 'Good castle'], ['tags', `s.h.i.t`]])).toEqual({ error: SORRY });
    const before = await db.select().from(t.projects).where(o.and(o.eq(t.projects.ownerId, who.owner.id), o.eq(t.projects.title, 'Good castle')));
    expect(before).toHaveLength(0);
    expect(await create([['title', 'Good castle'], ['tags', 'castle medieval']])).toBeUndefined(); // 성공하면 편집 화면으로 이동
    const [made] = await db.select().from(t.projects).where(o.and(o.eq(t.projects.ownerId, who.owner.id), o.eq(t.projects.title, 'Good castle')));
    expect(made).toMatchObject({ tags: ['castle', 'medieval'] });

    const update = (fields: [string, string][]) => form('studio', 'updateProject', fields, who.owner, [project]).then((r) => r.data);
    expect(await update([['title', `Cf castle ${stamp}`], ['tags', `castle ${BAD}`]])).toEqual({ error: SORRY });
    expect(await update([['title', `${BAD} castle`], ['tags', 'castle']])).toEqual({ error: SORRY });
    expect((await db.select().from(t.projects).where(o.eq(t.projects.id, project)))[0]!.tags).toEqual(['castle']);
    // 예전 제목에 부적절한 말이 있어도 제목을 고치지 않으면 다른 것은 저장된다
    await db.update(t.projects).set({ title: `Old ${BAD} title` }).where(o.eq(t.projects.id, project));
    expect(await update([['title', `Old ${BAD} title`], ['tags', 'castle tower']])).toMatchObject({ ok: true });
    expect(await update([['title', `New ${BAD} title`], ['tags', 'castle tower']])).toEqual({ error: SORRY });
    expect(await update([['title', 'Fresh clean title'], ['tags', 'castle tower']])).toMatchObject({ ok: true });
  });

  it('checks collection names and descriptions', async () => {
    expect((await rpc('collections', 'createCollection', [{ name: `My ${BAD} list` }], who.owner)).data).toEqual({ error: SORRY });
    expect((await rpc('collections', 'createCollection', [{ name: 'Towers', description: `all ${BAD}` }], who.owner)).data).toEqual({ error: SORRY });
    const ok = (await rpc('collections', 'createCollection', [{ name: 'Towers' }], who.owner)).data;
    expect(ok).toMatchObject({ ok: true });
    expect((await rpc('collections', 'updateCollection', [ok.id, { name: `Towers ${BAD}` }], who.owner)).data).toEqual({ error: SORRY });
    expect((await rpc('collections', 'updateCollection', [ok.id, { name: 'Tall towers' }], who.owner)).data).toMatchObject({ ok: true });
  });

  it('checks sales and download link names', async () => {
    const add = (label: string) => rpc('external-links', 'addExternalLink', [project, { kind: 'free', url: 'https://rebrickable.com/mocs/MOC-1/', label }], who.owner).then((r) => r.data);
    expect(await add(`Get the ${BAD}`)).toEqual({ error: SORRY });
    expect(await add('Rebrickable')).toMatchObject({ ok: true });
  });

  it('checks the title from Litor too (the API contract stays the same: a 400 with the message)', async () => {
    const bad = await litor('/projects', { method: 'POST', body: JSON.stringify({ title: `A ${BAD} model` }) });
    expect(bad.status).toBe(400);
    expect(await bad.json()).toMatchObject({ error: SORRY });
    const ok = await litor('/projects', { method: 'POST', body: JSON.stringify({ title: 'A clean Litor model' }) });
    expect(ok.status).toBe(201);
    const id = ((await ok.json()) as { project: { id: string } }).project.id;
    expect((await litor(`/projects/${id}`, { method: 'PATCH', body: JSON.stringify({ title: `Renamed ${BAD}` }) })).status).toBe(400);
    expect((await litor(`/projects/${id}`, { method: 'PATCH', body: JSON.stringify({ title: 'Renamed clean' }) })).status).toBe(200);
  });

  it('does not filter reports, support messages or search', async () => {
    expect((await rpc('settings', 'reportContent', ['project', project, 'spam', `they wrote ${BAD} in the title`], who.fan)).data).toMatchObject({ ok: true });
    expect((await rpc('support', 'contactLefa', ['other', `a user called me ${BAD}`], who.fan)).data?.error).not.toBe(SORRY);
    const res = await app.request(`http://lefa.local/api/load/search?${new URLSearchParams({ __p: '{}', __path: `/search?q=${BAD}`, q: BAD })}`, { headers: { cookie: `lefa_session=${who.fan.cookie}`, 'x-forwarded-for': ip } });
    expect(res.status).toBe(200);
  });
});
