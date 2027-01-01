// CBT 게이트와 참여 권한 (lefa_test DB): 비회원 · 미승인 · 테스터 · 운영자 × 단계, 저장해 둔 응답의 재생 차단, Litor 토큰, 초대 · 가입, RELEASE는 지금 그대로
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
const APP = 'http://localhost:3000', BETA = 'http://beta.localhost:3000';

describe.skipIf(!url)('CBT gate', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let phase: typeof import('../src/lib/service-phase'); let access: typeof import('../src/lib/cbt-access'); let tokens: typeof import('../src/lib/tokens'); let auth: typeof import('../src/lib/auth');
  let limits: typeof import('../src/lib/limits'); let wire: typeof import('../src/wire'); let google: typeof import('../src/lib/google');
  let LOADERS: typeof import('../src/loaders-map')['LOADERS']; let classify: typeof import('../src/lib/gate')['classify'];
  const stamp = Date.now(); let seq = 0;
  const people: string[] = [];
  type Person = { id: string; email: string; cookie: string; token: string };
  let staff: Person, tester: Person, plain: Person;

  const reset = async () => {
    await db.delete(t.servicePhaseLog);
    await db.execute(o.sql`update projects set public_hold = false where public_hold`);
    await db.execute(o.sql`update profiles set public_hold = false where public_hold`);
    phase.resetPhaseSync();
  };
  const env = (value: string) => {
    vi.stubEnv('SERVICE_PHASE', value); vi.stubEnv('APP_URL', APP); vi.stubEnv('BETA_URL', BETA);
    phase.resetPhaseSync();
  };
  const person = async (extra: Partial<typeof t.users.$inferInsert> = {}): Promise<Person> => {
    const n = ++seq;
    const email = `gate-${stamp}-${n}@t.local`;
    const [u] = await db.insert(t.users).values({ email, passwordHash: 'x', emailVerifiedAt: new Date(), ...extra }).returning();
    await db.insert(t.profiles).values({ userId: u!.id, displayName: `Gate ${n}`, handle: `gate${n}_${stamp}`.slice(0, 30) });
    const session = randomBytes(24).toString('base64url');
    await db.insert(t.sessions).values({ id: createHash('sha256').update(session).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
    people.push(u!.id);
    return { id: u!.id, email, cookie: `lefa_session=${session}`, token: await tokens.createToken(u!.id, 'test') };
  };

  type Who = Person | null;
  type Opt = { site?: 'main' | 'beta'; method?: string; headers?: Record<string, string>; body?: string };
  const call = (who: Who, path: string, { site = 'main', method = 'GET', headers = {}, body }: Opt = {}) => app.request(`http://lefa.local${path}`, {
    method, body, redirect: 'manual',
    headers: { 'x-lefa-site': site, ...(who ? { cookie: who.cookie, ...(path.startsWith('/api/litor/') ? { authorization: `Bearer ${who.token}` } : {}) } : {}), ...headers },
  });
  const decode = async (res: Response) => wire.decode<Record<string, unknown>>(await res.text());
  const load = async (who: Who, name: string, path: string, site: 'main' | 'beta' = 'main') => {
    const res = await call(who, `/api/load/${name}?__path=${encodeURIComponent(path)}`, { site });
    expect(res.headers.get('cache-control')).toBe('no-store');
    return decode(res);
  };
  const rpc = (who: Who, mod: string, fn: string, args: unknown[] = [], headers: Record<string, string> = {}) =>
    call(who, `/api/rpc/${mod}/${fn}`, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json', ...headers } });
  const form = async <T,>(fn: () => Promise<T>) => fn().then((v) => ({ value: v, redirect: null as string | null }), (e: { url?: string }) => ({ value: undefined as T | undefined, redirect: e.url ?? null }));
  const grants = (userId: string) => db.select().from(t.cbtAccess).where(o.eq(t.cbtAccess.userId, userId));

  beforeAll(async () => {
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    phase = await import('../src/lib/service-phase'); access = await import('../src/lib/cbt-access'); tokens = await import('../src/lib/tokens'); auth = await import('../src/lib/auth');
    limits = await import('../src/lib/limits'); wire = await import('../src/wire'); google = await import('../src/lib/google');
    ({ LOADERS } = await import('../src/loaders-map')); ({ classify } = await import('../src/lib/gate'));
    await reset();
    staff = await person({ role: 'staff' }); tester = await person(); plain = await person();
    await access.grantAccess(staff.id, { userId: tester.id });
  });
  beforeEach(async () => { await reset(); env('CBT'); await limits.resetLimits('signup'); });
  afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });
  afterAll(async () => {
    await reset();
    await db.delete(t.cbtAccess).where(o.sql`${t.cbtAccess.emailKey} like ${`%${stamp}%`}`);
    await db.execute(o.sql`delete from users where email like ${`%${stamp}%`}`);
    if (people.length) await db.delete(t.users).where(o.inArray(t.users.id, people));
  });

  it('refuses every unlisted loader, action and route to strangers and to accounts without access', async () => {
    let checked = 0;
    for (const name of Object.keys(LOADERS)) {
      const cls = classify('GET', `/api/load/${name}`);
      if (cls === 'P') continue;
      expect(await load(null, name, '/'), name).toEqual({ redirect: '/login?next=%2F' });
      if (cls !== 'S') expect(await load(plain, name, '/'), name).toEqual({ redirect: '/access' });
      checked++;
    }
    const dir = fileURLToPath(new URL('../src/actions', import.meta.url));
    for (const file of readdirSync(dir)) {
      const mod = file.replace(/\.ts$/, '');
      for (const [fn, v] of Object.entries(await import(`../src/actions/${mod}.ts`) as Record<string, unknown>)) {
        const cls = classify('POST', `/api/rpc/${mod}/${fn}`);
        if (typeof v !== 'function' || cls === 'P' || cls === 'S') continue;
        const anon = await rpc(null, mod, fn), none = await rpc(plain, mod, fn);
        expect([anon.status, none.status], `${mod}.${fn}`).toEqual(cls === 'O' ? [404, 404] : [401, 403]);
        expect(anon.headers.get('cache-control')).toBe('no-store');
        checked++;
      }
    }
    const routes = [...new Set(app.routes.filter((r) => r.method !== 'ALL' && !/^\/api\/(load|rpc)\//.test(r.path)).map((r) => `${r.method} ${r.path}`))];
    for (const route of routes) {
      const [method, pattern] = route.split(' ') as [string, string];
      const path = pattern.replace(/:[A-Za-z]+/g, 'x1').replace(/\*/g, 'a/b');
      const cls = classify(method, path);
      if (cls === 'P' || cls === 'S') continue;
      const anon = await call(null, path, { method }), none = await call(plain, path, { method });
      // /out은 참여자가 아니면 있는지도 알리지 않는다
      expect([anon.status, none.status], route).toEqual(cls === 'O' || path.startsWith('/out/') ? [404, 404] : [401, 403]);
      expect(none.headers.get('cache-control'), route).toBe('no-store');
      checked++;
    }
    expect(checked).toBeGreaterThan(200);
  });

  it('answers 401 and 403 in the shape each client reads', async () => {
    expect(await decode(await rpc(null, 'studio', 'x'))).toEqual({ error: 'Log in first.' });
    expect(await decode(await rpc(plain, 'studio', 'x'))).toEqual({ error: 'This is open to closed beta testers only.' });
    expect(await (await call(null, '/api/litor/v1/projects')).json()).toMatchObject({ code: 'unauthorized' });
    expect(await (await call(plain, '/api/litor/v1/projects')).json()).toMatchObject({ code: 'forbidden' });
    expect(await (await call(plain, '/files/a/b')).json()).toMatchObject({ code: 'forbidden' });
    // 로그인만 하면 되는 곳은 미승인 계정에게 열려 있다
    expect((await call(plain, '/api/litor/v1/me')).status).toBe(200);
    expect((await call(null, '/api/litor/v1/me')).status).toBe(401);
    expect(await load(plain, 'access', '/access', 'beta')).toMatchObject({ data: { access: 'none', email: plain.email, maintenance: false } });
    const section = encodeURIComponent('{"section":"account"}');
    expect(await decode(await call(plain, `/api/load/settings?__p=${section}&__path=/settings/account`, { site: 'beta' }))).toHaveProperty('data');
  });

  it('lets testers and staff in, on either host for the API and files', async () => {
    for (const who of [tester, staff]) {
      for (const site of ['main', 'beta'] as const) {
        expect((await call(who, '/api/litor/v1/projects', { site })).status).toBe(200);
        expect((await call(who, '/files/a/b', { site })).status).toBe(404); // 게이트를 지나 파일이 없다
      }
      expect((await rpc(who, 'notifications', 'markAllRead')).status).toBe(200);
      expect(await load(who, 'studio-projects', '/studio/projects', 'beta')).toHaveProperty('data');
    }
    // 화면은 beta에서. main의 작업 화면은 누구든 beta로, 그 밖의 비공개 화면은 /로
    for (const who of [null, plain, tester, staff]) {
      expect(await load(who, 'studio-projects', '/studio/projects')).toEqual({ redirect: `${BETA}/studio/projects` });
      expect(await load(who, 'explore', '/explore')).toEqual({ redirect: '/' });
    }
    expect(decode(await call(null, `/api/load/verify-email?__p=${encodeURIComponent('{"token":"t"}')}&__path=/verify-email/t&x=1`))).resolves.toEqual({ redirect: `${BETA}/verify-email/t?x=1` });
    // /ops: 참여자여도 운영자가 아니면 404
    expect((await rpc(tester, 'cbt', 'grant', [{ email: 'a@b.co' }])).status).toBe(404);
    expect((await call(tester, '/api/ops/po/x/bricklink.xml')).status).toBe(404);
    expect(await load(tester, 'ops-access', '/ops/access', 'beta')).toEqual({ notFound: true });
    expect(await load(staff, 'ops-access', '/ops/access', 'beta')).toHaveProperty('data.rows');
  });

  it('keeps a tester on their saved work (T03) and out of someone else’s private one (T04)', async () => {
    const other = await person();
    await access.grantAccess(staff.id, { userId: other.id });
    const [p] = await db.insert(t.projects).values({ ownerId: other.id, title: 'Secret build', slug: `secret-${stamp}`, status: 'draft', visibility: 'private', permissions: t.DEFAULT_PERMISSIONS }).returning();
    const [rev] = await db.insert(t.revisions).values({ projectId: p!.id, number: 1, source: 'web_upload', sourceFileKey: 'models/x/a.ldr', sourceFileName: 'a.ldr', status: 'ready', packageKey: 'packages/x' }).returning();
    const key = `media/${other.id}/secret-${stamp}.png`;
    await db.insert(t.media).values({ ownerId: other.id, kind: 'image', storageKey: key, mime: 'image/png', bytes: 1 });

    const own = `__p=${encodeURIComponent(JSON.stringify({ id: p!.id }))}&__path=/studio/projects/${p!.id}`;
    expect(await decode(await call(other, `/api/load/studio-project?${own}`, { site: 'beta' }))).toHaveProperty('data');
    expect(await decode(await call(other, `/api/load/studio-project?${own}`))).toEqual({ redirect: `${BETA}/studio/projects/${p!.id}` });

    expect(await decode(await call(tester, `/api/load/studio-project?${own}`, { site: 'beta' }))).toEqual({ notFound: true });
    expect(await decode(await call(tester, `/api/load/project?__p=${encodeURIComponent(JSON.stringify({ id: p!.id }))}&__path=/projects/${p!.id}`, { site: 'beta' }))).toEqual({ notFound: true });
    expect((await call(tester, `/api/revisions/${rev!.id}/manifest.json`)).status).toBe(403);
    for (const path of [`/files/${key}`, `/api/projects/${p!.id}/model-file`, `/api/projects/${p!.id}/instructions`, `/api/litor/v1/projects/${p!.id}`]) expect((await call(tester, path)).status, path).toBe(404);
    await db.delete(t.projects).where(o.eq(t.projects.id, p!.id));
  });

  it('closes on the next request after a revoke, without replaying what was stored', async () => {
    const who = await person();
    await access.grantAccess(staff.id, { userId: who.id });
    const create = () => call(who, '/api/litor/v1/projects', { method: 'POST', body: JSON.stringify({ title: 'Gate replay' }), headers: { 'content-type': 'application/json', 'idempotency-key': `gate-${stamp}` } });
    const key = { 'idempotency-key': `gate-rpc-${stamp}` };
    expect((await create()).status).toBe(201);
    expect((await create()).headers.get('idempotent-replayed')).toBe('true');
    expect((await rpc(who, 'notifications', 'markAllRead', [], key)).status).toBe(200);
    expect((await rpc(who, 'notifications', 'markAllRead', [], key)).headers.get('idempotent-replayed')).toBe('true');

    const [row] = await grants(who.id);
    // 사유 없이는 회수되지 않고 권한이 그대로다
    expect(await decode(await rpc(staff, 'cbt', 'revoke', [{ id: row!.id, reason: '  ' }]))).toMatchObject({ data: { error: 'Write a reason.' } });
    expect((await rpc(who, 'notifications', 'markAllRead', [])).status).toBe(200);
    expect(await decode(await rpc(staff, 'cbt', 'revoke', [{ id: row!.id, reason: 'left the beta' }]))).toMatchObject({ data: { ok: true } });
    const again = await create(), rpcAgain = await rpc(who, 'notifications', 'markAllRead', [], key);
    expect([again.status, rpcAgain.status]).toEqual([403, 403]);
    expect([again.headers.get('idempotent-replayed'), rpcAgain.headers.get('idempotent-replayed')]).toEqual([null, null]);
  });

  it('links an email invite only once the address is confirmed, and a revoke takes the invite too', async () => {
    const email = `invite-${stamp}@t.local`;
    expect(await decode(await rpc(staff, 'cbt', 'grant', [{ email: `  ${email.toUpperCase()} ` }]))).toMatchObject({ data: { ok: true } });
    expect(await access.grantAccess(staff.id, { email })).toEqual({ error: 'That account already has access.' });
    expect(await access.grantAccess(staff.id, { email: 'nope' })).toEqual({ error: 'Enter an account or a valid email address.' });

    const who = await person({ email, emailVerifiedAt: null });
    expect(await access.accessOf({ id: who.id, role: 'user' })).toBe('verify_email');
    expect((await call(who, '/files/a/b')).status).toBe(403);
    expect(await load(who, 'access', '/access', 'beta')).toMatchObject({ data: { access: 'verify_email' } });
    await db.update(t.users).set({ emailVerifiedAt: new Date() }).where(o.eq(t.users.id, who.id));
    // 확인 직후 동시에 온 요청들도 모두 통과한다
    expect((await Promise.all([1, 2, 3].map(async () => (await call(who, '/files/a/b')).status)))).toEqual([404, 404, 404]);
    const [row] = await grants(who.id);
    expect(row).toMatchObject({ emailKey: email, status: 'active' });
    expect(row!.claimedAt).not.toBeNull();

    expect(await access.revokeAccess(staff.id, row!.id)).toEqual({ ok: true });
    expect((await call(who, '/files/a/b')).status).toBe(403);
    expect(await access.revokeAccess(staff.id, row!.id)).toEqual({ error: 'That access record wasn’t found.' });
    const audit = await db.select().from(t.auditLog).where(o.and(o.eq(t.auditLog.targetId, row!.id), o.eq(t.auditLog.actorId, staff.id)));
    expect(audit.map((a) => a.action).sort()).toEqual(['cbt_access.grant', 'cbt_access.revoke']);
    expect(JSON.stringify(audit)).not.toContain(email);
  });

  it('does not let a leftover invite bring a revoked account back', async () => {
    const who = await person();
    await access.grantAccess(staff.id, { userId: who.id });
    await db.insert(t.cbtAccess).values({ emailKey: who.email }); // 계정 권한과 따로 남은 메일 초대
    const [row] = await grants(who.id);
    expect(await access.revokeAccess(staff.id, row!.id)).toEqual({ ok: true });
    expect((await call(who, '/files/a/b')).status).toBe(403);
    expect(await db.select().from(t.cbtAccess).where(o.and(o.eq(t.cbtAccess.emailKey, who.email), o.eq(t.cbtAccess.status, 'active')))).toHaveLength(0);
  });

  it('gives an existing account its waiting invite instead of a second row', async () => {
    const who = await person({ emailVerifiedAt: null });
    await access.grantAccess(staff.id, { email: who.email });
    expect(await access.grantAccess(staff.id, { userId: who.id })).toEqual({ ok: true });
    expect(await grants(who.id)).toHaveLength(1);
    expect(await access.grantAccess(staff.id, { userId: who.id })).toEqual({ error: 'That account already has access.' });
    expect(await access.grantAccess(staff.id, { email: who.email })).toEqual({ error: 'That account already has access.' });
    expect(await access.grantAccess(staff.id, { userId: randomUUID() })).toEqual({ error: 'That access record wasn’t found.' });
  });

  it('signs up only invited emails in CBT, nobody when closed, and anyone once open', async () => {
    const actions = await import('../src/actions/auth');
    const signup = (email: string) => {
      const f = new FormData();
      for (const [k, v] of Object.entries({ name: 'New Person', email, password: 'abcd1234', age: 'on', agree: 'on' })) f.set(k, v);
      return form(() => actions.signup(undefined, f));
    };
    const exists = async (email: string) => (await db.select({ id: t.users.id }).from(t.users).where(o.eq(t.users.email, email))).length;
    const stranger = `stranger-${stamp}@t.local`, invited = `welcome-${stamp}@t.local`;
    const refused = await signup(stranger);
    expect(refused.value?.error).toContain('only invited emails');
    // 이미 계정이 있는 메일도 같은 답 — 가입 여부가 드러나지 않는다
    expect((await signup(plain.email)).value?.error).toBe(refused.value?.error);
    expect(await exists(stranger)).toBe(0);
    await access.grantAccess(staff.id, { email: invited });
    expect((await signup(invited)).redirect).toContain('/welcome');
    const [made] = await db.select().from(t.users).where(o.eq(t.users.email, invited));
    expect(await grants(made!.id)).toHaveLength(0); // 가입만으로는 권한이 없다 (확인 전)

    // 초대받은 주소에 계정이 이미 있어도 같은 답 — 초대 여부도 가입 여부도 드러나지 않는다
    const held = await person({ emailVerifiedAt: null });
    await access.grantAccess(staff.id, { email: held.email });
    expect((await signup(held.email)).value?.error).toBe(refused.value?.error);

    env('typo');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await signup(`closed-${stamp}@t.local`)).value?.error).toBe('New accounts can’t be created right now.');
    await access.grantAccess(staff.id, { email: `closed-invited-${stamp}@t.local` });
    expect((await signup(`closed-invited-${stamp}@t.local`)).value?.error).toBe('New accounts can’t be created right now.');
    env('OBT');
    expect((await signup(stranger)).redirect).toContain('/welcome');
  });

  it('holds Google to the same rule for new accounts only', async () => {
    const g = (email: string) => ({ sub: `sub-${email}`, email, emailVerified: true, name: 'G' });
    await expect(google.googleUser(g(`g-stranger-${stamp}@t.local`))).rejects.toMatchObject({ reason: 'invite_only' });
    expect(await google.googleUser(g(plain.email))).toBe(plain.id); // 있는 계정의 로그인은 된다
    const invited = `g-invited-${stamp}@t.local`;
    await access.grantAccess(staff.id, { email: invited });
    const id = await google.googleUser(g(invited));
    expect(await access.accessOf({ id, role: 'user' })).toBe('member');
    env('typo'); vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(google.googleUser(g(`g-closed-${stamp}@t.local`))).rejects.toMatchObject({ reason: 'closed' });
  });

  it('asks Google to come back to the host the browser is on', async () => {
    vi.stubEnv('GOOGLE_CLIENT_ID', 'id'); vi.stubEnv('GOOGLE_CLIENT_SECRET', 'secret');
    const to = async (site: 'main' | 'beta') => new URL((await call(null, '/api/auth/google', { site })).headers.get('location')!).searchParams.get('redirect_uri');
    expect(await to('main')).toBe(`${APP}/api/auth/google/callback`);
    expect(await to('beta')).toBe(`${BETA}/api/auth/google/callback`);
  });

  it('serves the landing data on the CBT main, and tells every screen the phase and access', async () => {
    expect(await load(null, 'home', '/')).toEqual({ data: { launch: { phase: 'CBT', signupOpen: true, openDate: null, featured: [], betaUrl: BETA, contact: 'support@lefa.pics' } } });
    expect(await load(tester, 'home', '/', 'beta')).toEqual({ redirect: '/explore' });
    expect(await load(null, 'home', '/', 'beta')).toEqual({ redirect: '/login?next=%2F' });
    expect(await load(plain, 'home', '/', 'beta')).toEqual({ redirect: '/access' });
    for (const [who, want] of [[null, 'anon'], [plain, 'none'], [tester, 'member'], [staff, 'staff']] as const) {
      expect(await load(who, 'root', '/explore', 'beta')).toMatchObject({ data: { phase: 'CBT', site: 'beta', access: want, betaUrl: BETA } });
    }
    expect(await decode(await call(null, `/api/load/login?__path=/login&next=${encodeURIComponent('/studio')}`, { site: 'beta' }))).toMatchObject({ data: { next: '/studio', ctx: null } });
  });

  it('closed: same permissions, no host moves', async () => {
    env(''); vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const site of ['main', 'beta'] as const) {
      expect(await load(null, 'studio-projects', '/studio/projects', site)).toEqual({ redirect: '/login?next=%2Fstudio%2Fprojects' });
      expect(await load(plain, 'explore', '/explore', site)).toEqual({ redirect: '/access' });
      expect(await load(tester, 'studio-projects', '/studio/projects', site)).toHaveProperty('data');
      expect(await load(null, 'home', '/', site)).toMatchObject({ data: { launch: { phase: 'CLOSED', signupOpen: false, betaUrl: '' } } });
      expect((await call(plain, '/files/a/b', { site })).status).toBe(403);
    }
  });

  it('keeps invite links and robots closed during CBT', async () => {
    const invite = await call(tester, '/i/whatever');
    expect([invite.status, invite.headers.get('location')]).toEqual([302, '/']);
    const robots = async (site: 'main' | 'beta') => (await call(null, '/robots.txt', { site })).text();
    expect(await robots('beta')).toBe('User-agent: *\nDisallow: /\n');
    expect(await robots('main')).toContain('Sitemap: http://localhost:3000/sitemap.xml');
    const [p] = await db.insert(t.projects).values({ ownerId: tester.id, title: 'Unapproved', slug: `gate-${stamp}`, status: 'published', publishedAt: new Date(), permissions: t.DEFAULT_PERMISSIONS }).returning();
    const locs = async (site: 'main' | 'beta') => [...(await (await call(null, '/sitemap.xml', { site })).text()).matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1]!);
    expect(await locs('beta')).toEqual([]);
    const main = await locs('main');
    expect(main).toContain(`${APP}/`);
    expect(main.join(' ')).not.toContain(p!.id);
    expect(main).not.toContain(`${APP}/explore`);
    // CBT를 거치고 열면 승인 없는 게시작은 보류라 여전히 빠진다
    env('RELEASE');
    expect((await locs('main')).join(' ')).not.toContain(p!.id);
    await reset(); // CBT를 켠 적 없는 RELEASE
    expect(await locs('main')).toEqual(expect.arrayContaining([`${APP}/explore`, `${APP}/projects/${p!.id}`]));
    await db.delete(t.projects).where(o.eq(t.projects.id, p!.id));
  });

  it('RELEASE behaves as before on the main host', async () => {
    env('RELEASE');
    for (const who of [null, plain, tester]) {
      expect(await load(who, 'home', '/')).toEqual({ redirect: '/explore' });
      expect(await load(who, 'explore', '/explore')).toHaveProperty('data');
    }
    expect(await load(null, 'studio-projects', '/studio/projects')).toEqual({ redirect: '/login?next=%2Fstudio%2Fprojects' });
    expect(await load(plain, 'studio-projects', '/studio/projects')).toHaveProperty('data');
    expect(await load(plain, 'access', '/access')).toEqual({ redirect: '/explore' });
    expect((await call(plain, '/files/a/b')).status).toBe(404);
    expect((await call(plain, '/api/litor/v1/projects')).status).toBe(200);
    expect((await rpc(plain, 'notifications', 'markAllRead')).status).toBe(200);
    // 운영자는 CBT를 켜기 전에 권한을 줄 수 있다
    expect(await load(staff, 'ops-access', '/ops/access')).toHaveProperty('data.rows');
    expect(await load(plain, 'ops-access', '/ops/access')).toEqual({ notFound: true });
    expect((await rpc(plain, 'cbt', 'grant', [{ email: 'a@b.co' }])).status).toBe(200);
    expect(await decode(await rpc(plain, 'cbt', 'grant', [{ email: 'a@b.co' }]))).toEqual({ notFound: true });
  });

  it('OBT sends beta screens to main and leaves the API alone; going back to CBT closes again', async () => {
    env('OBT');
    expect(await load(plain, 'studio-projects', '/studio/projects', 'beta')).toEqual({ redirect: `${APP}/studio/projects` });
    expect(await load(plain, 'studio-projects', '/studio/projects')).toHaveProperty('data');
    expect((await call(plain, '/api/litor/v1/projects', { site: 'beta' })).status).toBe(200);
    expect((await rpc(plain, 'notifications', 'markAllRead')).status).toBe(200);
    const late = await person();
    env('CBT');
    expect((await call(late, '/files/a/b')).status).toBe(403);
    expect(await load(late, 'access', '/access', 'beta')).toMatchObject({ data: { access: 'none', maintenance: true } });
    expect(await load(plain, 'access', '/access', 'beta')).toMatchObject({ data: { maintenance: false } }); // 열기 전에 가입한 계정
    expect(await auth.safeNext('/access')).toBe('/access');
  });
});
