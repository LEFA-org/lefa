// Litor API v1 통합 테스트 — 테스트 DB: 계정 · 브라우저 로그인 · 프로젝트 · 공개 · Sync의 base 확인 · 원본 내려받기 (docs/litor-api.md)
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { loopbackRedirect } from '../src/lib/redirect';

describe('loopback redirect_uri', () => {
  it('takes http://127.0.0.1:<port>/… and http://localhost:<port>/… only', () => {
    expect(loopbackRedirect('http://127.0.0.1:53682/callback')?.port).toBe('53682');
    expect(loopbackRedirect('http://localhost:9000/cb?x=1')?.hostname).toBe('localhost');
    for (const bad of ['https://127.0.0.1:53682/callback', 'http://127.0.0.1/callback', 'http://evil.com:80/cb', 'http://localhost.evil.com:9000/', 'http://127.0.0.1@evil.com:9000/',
      'http://x:y@127.0.0.1:9000/', 'http://127.0.0.2:9000/', 'http://[::1]:9000/', 'javascript:alert(1)', '/callback', 'http://127.0.0.1:9000/#frag', '', undefined, 42]) expect(loopbackRedirect(bad), String(bad)).toBeNull();
  });
});

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('Litor API v1', () => {
  let app: typeof import('../src/server')['default'];
  let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let tokens: typeof import('../src/lib/tokens'); let wire: typeof import('../src/wire');
  let me = ''; let other = ''; let token = ''; let otherToken = ''; let session = ''; let handle = '';
  const V1 = 'http://lefa.local/api/litor/v1';

  const call = (path: string, init: RequestInit & { auth?: string | null } = {}) => {
    const headers = new Headers(init.headers);
    const auth = init.auth === undefined ? token : init.auth;
    if (auth) headers.set('authorization', `Bearer ${auth}`);
    if (typeof init.body === 'string') headers.set('content-type', 'application/json');
    return app.request(`${V1}${path}`, { ...init, headers });
  };
  const jsonOf = async (r: Response) => r.json() as Promise<any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const upload = (projectId: string, fields: Record<string, string> = {}, bytes = Buffer.from('0 FILE model.ldr\n1 4 0 0 0 1 0 0 0 1 0 0 0 1 3001.dat\n'), name = 'model.ldr') => {
    const f = new FormData();
    f.set('file', new File([new Uint8Array(bytes)], name));
    for (const [k, v] of Object.entries(fields)) f.set(k, v);
    return call(`/projects/${projectId}/revisions`, { method: 'POST', body: f });
  };
  const createProject = async (title: string, auth = token) => (await jsonOf(await call('/projects', { method: 'POST', body: JSON.stringify({ title }), auth }))).project;
  const setStatus = (revisionId: string, status: 'uploaded' | 'converting' | 'ready' | 'failed', extra: Record<string, unknown> = {}) =>
    db.update(t.revisions).set({ status, ...extra }).where(o.eq(t.revisions.id, revisionId));
  // 웹: 로그인한 브라우저처럼 화면 데이터 · 액션을 부른다
  const web = (path: string, init: RequestInit = {}, cookie: string | null = session) => {
    const headers = new Headers(init.headers);
    if (cookie) headers.set('cookie', `lefa_session=${cookie}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const loadConnect = async (q: Record<string, string>, cookie: string | null = session) => {
    const sp = new URLSearchParams({ __p: '{}', __path: '/connect/litor', ...q });
    return wire.decode<any>(await (await web(`/api/load/connect-litor?${sp}`, {}, cookie)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const connectLitor = async (redirectUri: string, state: string, device: string, challenge: string) => {
    const r = await web('/api/rpc/settings/connectLitor', { method: 'POST', body: wire.encode([redirectUri, state, device, challenge]), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } });
    return wire.decode<any>(await r.text()).data as { url?: string; error?: string }; // eslint-disable-line @typescript-eslint/no-explicit-any
  };

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-litor-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db'));
    tokens = await import('../src/lib/tokens'); wire = await import('../src/wire'); app = (await import('../src/server')).default;
    const stamp = Date.now();
    handle = `litor_${stamp}`.slice(0, 30);
    const [a, b] = await db.insert(t.users).values([{ email: `litor-${stamp}@t.local`, passwordHash: 'x' }, { email: `litor-other-${stamp}@t.local`, passwordHash: 'x' }]).returning();
    me = a!.id; other = b!.id;
    await db.insert(t.profiles).values([{ userId: me, displayName: 'Brick Builder', handle }, { userId: other, displayName: 'Someone Else' }]);
    token = await tokens.createToken(me, 'Litor on test');
    otherToken = await tokens.createToken(other, 'Litor on other');
    session = randomBytes(32).toString('base64url');
    await db.insert(t.sessions).values({ id: createHash('sha256').update(session).digest('hex'), userId: me, expiresAt: new Date(Date.now() + 3600_000) });
  });

  it('every route needs a token', async () => {
    const id = '00000000-0000-4000-8000-000000000000';
    for (const [method, path] of [['GET', '/me'], ['DELETE', '/token'], ['GET', '/projects'], ['POST', '/projects'], ['GET', `/projects/${id}`], ['PATCH', `/projects/${id}`],
      ['GET', `/projects/${id}/revisions`], ['POST', `/projects/${id}/revisions`], ['GET', `/projects/${id}/revisions/1/source`]] as const) {
      for (const auth of [null, 'lefa_not_a_real_token_at_all_123']) {
        const r = await call(path, { method, auth, body: method === 'POST' || method === 'PATCH' ? JSON.stringify({}) : undefined });
        expect(r.status, `${method} ${path}`).toBe(401);
        expect((await jsonOf(r)).error).toMatch(/token/i);
      }
    }
  });

  it('GET /me tells who the token belongs to', async () => {
    const r = await call('/me');
    expect(r.status).toBe(200);
    const b = await jsonOf(r);
    expect(b.user).toEqual({ id: me, handle, displayName: 'Brick Builder', avatarUrl: null });
    expect(b.token).toMatchObject({ name: 'Litor on test', prefix: token.slice(0, 9) });
    expect(new Date(b.token.createdAt).getTime()).toBeGreaterThan(0);
    expect(new Date(b.token.lastUsedAt).getTime()).toBeGreaterThan(Date.now() - 60_000);
  });

  it('POST /projects makes a private draft with a unique slug and default permissions; GET lists and reads it', async () => {
    const r = await call('/projects', { method: 'POST', body: JSON.stringify({ title: '  Neo Classic Hangar  ' }) });
    expect(r.status).toBe(201);
    const { project } = await jsonOf(r);
    expect(project).toMatchObject({ title: 'Neo Classic Hangar', slug: 'neo-classic-hangar', status: 'draft', kind: 'showcase', coverUrl: null, hasModel: false, photoCount: 0,
      currentRevision: null, latestRevision: null, url: `/projects/${project.id}` });
    const [row] = await db.select().from(t.projects).where(o.eq(t.projects.id, project.id));
    expect(row!.permissions).toEqual(t.DEFAULT_PERMISSIONS);
    expect(row!.ownerId).toBe(me);
    expect((await createProject('Neo Classic Hangar')).slug).toBe('neo-classic-hangar-2');
    expect((await call('/projects', { method: 'POST', body: JSON.stringify({ title: '  ' }) })).status).toBe(400);

    const list = (await jsonOf(await call('/projects'))).projects as { id: string }[];
    expect(list.length).toBe(2);
    expect(list.some((p) => p.id === project.id)).toBe(true);
    const one = await call(`/projects/${project.id}`);
    expect(one.status).toBe(200);
    expect((await jsonOf(one)).project).toEqual(project);
  });

  it("someone else's project is 404 on every route, and so is a project that doesn't exist", async () => {
    const theirs = await createProject('Their castle', otherToken);
    const missing = '00000000-0000-4000-8000-000000000000';
    for (const id of [theirs.id, missing, 'not-a-uuid']) {
      for (const [method, path, body] of [['GET', `/projects/${id}`], ['PATCH', `/projects/${id}`, JSON.stringify({ title: 'Mine now' })], ['GET', `/projects/${id}/revisions`],
        ['GET', `/projects/${id}/revisions/1/source`]] as const) {
        expect((await call(path, { method, body })).status, `${method} ${path}`).toBe(404);
      }
      expect((await upload(id)).status).toBe(404);
    }
    expect((await jsonOf(await call('/projects'))).projects.some((p: { id: string }) => p.id === theirs.id)).toBe(false);
    const [row] = await db.select().from(t.projects).where(o.eq(t.projects.id, theirs.id));
    expect(row!.title).toBe('Their castle');
  });

  it('PATCH renames; publish needs a ready version, sets current, status and publishedAt, and takes the note as the label', async () => {
    const p = await createProject('Moon base');
    const renamed = await call(`/projects/${p.id}`, { method: 'PATCH', body: JSON.stringify({ title: 'Moon base Alpha' }) });
    expect(renamed.status).toBe(200);
    expect((await jsonOf(renamed)).project).toMatchObject({ title: 'Moon base Alpha', slug: 'moon-base', status: 'draft' });

    const up = await upload(p.id, { label: '' });
    expect(up.status).toBe(202);
    const { revision } = await jsonOf(up);
    expect(revision).toMatchObject({ number: 1, status: 'uploaded' });
    const publish = (body: unknown) => call(`/projects/${p.id}`, { method: 'PATCH', body: JSON.stringify({ publish: body }) });

    // 아직 변환 중 · 실패 → 409, 아무것도 바뀌지 않는다
    for (const s of ['uploaded', 'converting', 'failed'] as const) {
      await setStatus(revision.id, s);
      const r = await publish({ revision: 1, visibility: 'public' });
      expect(r.status, s).toBe(409);
      expect((await jsonOf(r)).error).toBeTruthy();
    }
    let [row] = await db.select().from(t.projects).where(o.eq(t.projects.id, p.id));
    expect(row).toMatchObject({ status: 'draft', currentRevisionId: null, publishedAt: null });
    expect((await publish({ revision: 9, visibility: 'public' })).status).toBe(404);
    expect((await publish({ revision: 1, visibility: 'friends' })).status).toBe(400);
    expect((await publish({ revision: '1', visibility: 'public' })).status).toBe(400);

    // 비공개로 맞추기: 공개한 적이 없으면 draft로 남는다
    await setStatus(revision.id, 'ready', { partCount: 12, modelHash: 'abc' });
    let r = await publish({ revision: 1, visibility: 'private', note: 'First light' });
    expect(r.status).toBe(200);
    expect((await jsonOf(r)).project).toMatchObject({ status: 'draft', currentRevision: 1, hasModel: true, latestRevision: { number: 1, status: 'ready', partCount: 12, label: 'First light' } });

    r = await publish({ revision: 1, visibility: 'public', note: 'Ignored, it has a label' });
    const { project } = await jsonOf(r);
    expect(project).toMatchObject({ status: 'published', currentRevision: 1, latestRevision: { label: 'First light' } });
    [row] = await db.select().from(t.projects).where(o.eq(t.projects.id, p.id));
    const firstPublished = row!.publishedAt!;
    expect(firstPublished).toBeInstanceOf(Date);

    // 공개한 적이 있으면 private, 다시 공개해도 publishedAt은 처음 그대로
    r = await publish({ revision: 1, visibility: 'private' });
    expect((await jsonOf(r)).project.status).toBe('private');
    r = await publish({ revision: 1, visibility: 'public' });
    expect((await jsonOf(r)).project.status).toBe('published');
    [row] = await db.select().from(t.projects).where(o.eq(t.projects.id, p.id));
    expect(row!.publishedAt!.getTime()).toBe(firstPublished.getTime());
  });

  it('publishing a new version tells the people who saved the project, like the web', async () => {
    const p = await createProject('Saved by a fan');
    // 변환이 끝난 버전처럼: 패키지에 parts.json이 있어야 현재 버전을 바꿀 때 핀을 옮기고 알린다
    const { put } = await import('../src/lib/storage');
    const parts = { parts: [{ designation: '3001', name: 'Brick 2 x 4' }], colors: [{ code: 4, name: 'Red', rgb: '#c91a09' }], instances: [{ id: '7', part: 0, color: 4, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }] };
    for (const n of [1, 2]) await put(`packages/${p.id}/v${n}/parts.json`, Buffer.from(JSON.stringify(parts)));
    const [r1, r2] = await db.insert(t.revisions).values([1, 2].map((number) => ({ projectId: p.id, number, source: 'litor' as const, sourceFileKey: `sources/${p.id}/${number}/m.ldr`, sourceFileName: 'm.ldr',
      status: 'ready' as const, packageKey: `packages/${p.id}/v${number}` }))).returning();
    await call(`/projects/${p.id}`, { method: 'PATCH', body: JSON.stringify({ publish: { revision: 1, visibility: 'public' } }) });
    await db.insert(t.saves).values({ userId: other, targetKind: 'project', targetId: p.id });
    const r = await call(`/projects/${p.id}`, { method: 'PATCH', body: JSON.stringify({ publish: { revision: 2, visibility: 'public' } }) });
    expect((await jsonOf(r)).project.currentRevision).toBe(2);
    const sent = await db.select().from(t.notifications).where(o.and(o.eq(t.notifications.userId, other), o.eq(t.notifications.kind, 'project_update'), o.eq(t.notifications.targetId, p.id)));
    expect(sent).toHaveLength(1);
    expect(sent[0]!.data).toMatchObject({ revisionId: r2!.id });
    expect(r1!.id).not.toBe(r2!.id);
  });

  it('revisions: GET lists newest first with isCurrent, progress, failure and createdAt; ?id= reads one', async () => {
    const p = await createProject('Revision list');
    const a = (await jsonOf(await upload(p.id, { label: 'one' }))).revision;
    const b = (await jsonOf(await upload(p.id, { label: 'two', current: 'false' }))).revision;
    await setStatus(a.id, 'ready', { progress: { stage: 'publish', pct: 100, at: new Date().toISOString() } });
    await setStatus(b.id, 'failed', { failure: { step: 'parse', message: 'Line 3 is not LDraw' } });
    await db.update(t.projects).set({ currentRevisionId: a.id }).where(o.eq(t.projects.id, p.id));
    const r = await call(`/projects/${p.id}/revisions`);
    expect(r.status).toBe(200);
    const { revisions } = await jsonOf(r);
    expect(revisions.map((x: { number: number }) => x.number)).toEqual([2, 1]);
    expect(revisions[0]).toMatchObject({ id: b.id, label: 'two', status: 'failed', failure: { step: 'parse', message: 'Line 3 is not LDraw' }, progress: null, isCurrent: false });
    expect(revisions[1]).toMatchObject({ id: a.id, status: 'ready', progress: { stage: 'publish', pct: 100 }, failure: null, isCurrent: true });
    expect(Object.keys(revisions[0]).sort()).toEqual(['createdAt', 'failure', 'id', 'isCurrent', 'label', 'modelHash', 'number', 'partCount', 'progress', 'status']);
    expect(new Date(revisions[0].createdAt).getTime()).toBeGreaterThan(Date.now() - 60_000);
    const one = await call(`/projects/${p.id}/revisions?id=${a.id}`);
    expect(await jsonOf(one)).toEqual(revisions[1]);
    expect((await call(`/projects/${p.id}/revisions?id=${p.id}`)).status).toBe(404);
    // Sync(current=false)는 현재 버전을 바꾸지 말라고 작업에 적는다
    const [job] = await db.select().from(t.jobs).where(o.sql`${t.jobs.payload}->>'revisionId' = ${b.id}`);
    expect(job!.payload).toMatchObject({ makeCurrent: false, sync: true });
    // 버전이 없는 내 프로젝트는 빈 목록 (404가 아니다)
    const empty = await createProject('No versions yet');
    expect(await jsonOf(await call(`/projects/${empty.id}/revisions`))).toEqual({ revisions: [] });
  });

  it('POST revisions with an old base is a 409 conflict and stores nothing; force stores it', async () => {
    const p = await createProject('Two Macs');
    await upload(p.id); await upload(p.id); // v1, v2
    const count = async () => (await db.select().from(t.revisions).where(o.eq(t.revisions.projectId, p.id))).length;
    const jobsFor = async () => (await db.select().from(t.jobs).where(o.sql`${t.jobs.payload}->>'revisionId' in (select id::text from revisions where project_id = ${p.id})`)).length;
    const { storagePath } = await import('../src/lib/storage');
    const { existsSync, readdirSync } = await import('node:fs');
    const sourceDirs = () => readdirSync(storagePath(`sources/${p.id}`)).length; // 버전마다 고유한 폴더

    const r = await upload(p.id, { base: '1', label: 'from the old Mac' });
    expect(r.status).toBe(409);
    const b = await jsonOf(r);
    expect(b.error).toMatch(/2/);
    expect(b.conflict.latest).toMatchObject({ number: 2, status: 'uploaded', isCurrent: false });
    expect(await count()).toBe(2);
    expect(await jobsFor()).toBe(2);
    expect(sourceDirs()).toBe(2); // 충돌난 업로드는 파일을 남기지 않는다

    expect((await upload(p.id, { base: 'two' })).status).toBe(400);
    expect((await upload(p.id, { base: '2', force: 'false' })).status).toBe(202); // 최신에서 출발 → 그냥 v3
    const forced = await upload(p.id, { base: '1', force: 'true' });
    expect(forced.status).toBe(202);
    expect((await jsonOf(forced)).revision.number).toBe(4);
    expect(await count()).toBe(4);
    const [v4] = await db.select().from(t.revisions).where(o.and(o.eq(t.revisions.projectId, p.id), o.eq(t.revisions.number, 4)));
    expect(existsSync(storagePath(v4!.sourceFileKey))).toBe(true);
    expect(sourceDirs()).toBe(4);
  });

  it('GET …/revisions/:number/source gives back the uploaded bytes as an attachment', async () => {
    const p = await createProject('Download and open');
    const bytes = randomBytes(4096);
    const up = await upload(p.id, {}, bytes, 'Moon "base" v2.litor');
    expect(up.status).toBe(202);
    const r = await call(`/projects/${p.id}/revisions/1/source`);
    expect(r.status).toBe(200);
    expect(r.headers.get('content-disposition')).toBe('attachment; filename="Moon _base_ v2.litor"');
    expect(r.headers.get('content-type')).toBe('application/octet-stream');
    expect(Buffer.from(await r.arrayBuffer()).equals(bytes)).toBe(true);
    expect((await call(`/projects/${p.id}/revisions/2/source`)).status).toBe(404);
    expect((await call(`/projects/${p.id}/revisions/x/source`)).status).toBe(404);
  });

  it('browser sign-in: the page refuses non-loopback redirect_uri, asks a visitor to log in, and the code works once', async () => {
    // PKCE: Litor가 만든 verifier와 그 sha256
    const verifier = 'v'.repeat(20) + randomBytes(24).toString('hex');
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    const q = { redirect_uri: 'http://127.0.0.1:53682/callback', state: 'st4te', device: 'Studio Mac', code_challenge: challenge, code_challenge_method: 'S256' };
    // 이 컴퓨터 주소가 아니면 로그인했든 안 했든 거절 — 이동 없음
    for (const bad of ['https://evil.example/callback', 'http://127.0.0.1.evil.example:53682/cb', 'http://127.0.0.1/callback']) {
      expect(await loadConnect({ ...q, redirect_uri: bad })).toEqual({ data: { ok: false, reason: 'address' } });
      expect(await loadConnect({ ...q, redirect_uri: bad }, null)).toEqual({ data: { ok: false, reason: 'address' } });
      expect(await connectLitor(bad, 'st4te', 'Studio Mac', challenge)).toEqual({ error: expect.stringMatching(/this computer/) });
    }
    // 로그인 안 했으면 로그인 → 이 화면으로 돌아온다
    const visitor = await loadConnect(q, null);
    expect(visitor.redirect).toMatch(/^\/login\?next=/);
    const next = decodeURIComponent(visitor.redirect.split('next=')[1]);
    expect(next.startsWith('/connect/litor?')).toBe(true);
    expect(new URLSearchParams(next.split('?')[1]).get('redirect_uri')).toBe(q.redirect_uri);
    const { returnContext } = await import('../src/lib/queries/returnContext');
    expect(await returnContext(next)).toMatchObject({ title: 'Log in to connect Litor' });
    // PKCE가 없거나 plain이면 Litor를 업데이트하라고 한다
    const { code_challenge: _c, code_challenge_method: _m, ...noPkce } = q;
    expect(await loadConnect(noPkce)).toEqual({ data: { ok: false, reason: 'update' } });
    expect(await loadConnect({ ...q, code_challenge_method: 'plain' })).toEqual({ data: { ok: false, reason: 'update' } });
    // 로그인했으면 묻는다
    const asked = await loadConnect(q);
    expect(asked.data).toMatchObject({ ok: true, redirectUri: q.redirect_uri, state: 'st4te', device: 'Studio Mac', viewer: { id: me, displayName: 'Brick Builder' } });

    const { url: back } = await connectLitor(q.redirect_uri, q.state, q.device, challenge);
    const u = new URL(back!);
    expect(`${u.origin}${u.pathname}`).toBe(q.redirect_uri);
    expect(u.searchParams.get('state')).toBe('st4te');
    const code = u.searchParams.get('code')!;
    expect(code.length).toBeGreaterThan(20);

    const exchange = (c: unknown) => call('/connect/exchange', { method: 'POST', auth: null, body: JSON.stringify({ code: c, code_verifier: verifier }) });
    const r = await exchange(code);
    expect(r.status).toBe(200);
    const { token: fresh } = await jsonOf(r);
    expect(fresh).toMatch(/^lefa_/);
    const who = await jsonOf(await call('/me', { auth: fresh }));
    expect(who.user.id).toBe(me);
    expect(who.token.name).toBe('Litor on Studio Mac');
    // 두 번째 · 틀린 · 빈 코드 → 400
    for (const c of [code, 'x'.repeat(43), '', undefined, 12]) expect((await exchange(c)).status, String(c)).toBe(400);
    expect((await call('/connect/exchange', { method: 'POST', auth: null, body: 'not json' })).status).toBe(400);

    // 5분이 지난 코드 → 400 (그리고 지워진다)
    const old = new URL((await connectLitor(q.redirect_uri, q.state, q.device, challenge)).url!).searchParams.get('code')!;
    const id = createHash('sha256').update(old).digest('hex');
    await db.update(t.connectCodes).set({ expiresAt: new Date(Date.now() - 1000) }).where(o.eq(t.connectCodes.id, id));
    expect((await exchange(old)).status).toBe(400);
    expect(await db.select().from(t.connectCodes).where(o.eq(t.connectCodes.id, id))).toHaveLength(0);
    // 코드는 해시로만 남는다
    const live = new URL((await connectLitor(q.redirect_uri, q.state, q.device, challenge)).url!).searchParams.get('code')!;
    expect(await db.select().from(t.connectCodes).where(o.eq(t.connectCodes.id, live))).toHaveLength(0);
    expect((await exchange(live)).status).toBe(200);
  });

  it('DELETE /token revokes only the token that made the request', async () => {
    const spare = await tokens.createToken(me, 'Spare');
    const r = await call('/token', { method: 'DELETE', auth: spare });
    expect(r.status).toBe(204);
    expect((await call('/me', { auth: spare })).status).toBe(401);
    expect((await call('/token', { method: 'DELETE', auth: spare })).status).toBe(401);
    expect((await call('/me')).status).toBe(200);
  });
});
