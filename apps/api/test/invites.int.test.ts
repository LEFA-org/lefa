// 초대 링크 (S3 · FND-06 · AN07) · Analytics 보고서 CSV (S3 · ANL-08): 주인만 · 한도(getLimits) · 추측할 수 없는 코드 · 열기(/i/:code)와 하루 한 번 ·
// 멈춘 · 지운 코드는 보통 방문 · 가입 귀속(같은 브라우저 · 같은 날은 한 번, 되풀이는 멈춤) · 5 미만 보호 · CSV에 숨긴 숫자가 없음 (lefa_test DB)
import { createHash, randomBytes } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';
describe.skipIf(!url)('invite links and the analytics report', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let inv: typeof import('../src/lib/invites'); let cfg: typeof import('../src/lib/founding-config');
  type Who = { id: string; cookie: string; handle: string };
  const stamp = Date.now();
  const who: Record<'owner' | 'other' | 'staff', Who> = {} as never;
  let work = ''; let otherWork = '';
  type Opt = { ua?: string; ip?: string; headers?: Record<string, string>; method?: string; body?: BodyInit; cookie?: string };
  const web = (path: string, as: Who | null, o2: Opt = {}) => {
    const h = new Headers(o2.headers);
    const jar = [as ? `lefa_session=${as.cookie}` : '', o2.cookie ?? ''].filter(Boolean).join('; ');
    if (jar) h.set('cookie', jar);
    h.set('user-agent', o2.ua ?? UA); h.set('x-forwarded-for', o2.ip ?? '203.0.113.70');
    return app.request(`http://lefa.local${path}`, { method: o2.method ?? 'GET', body: o2.body, headers: h, redirect: 'manual' });
  };
  const rpc = async (fn: string, args: unknown[], as: Who | null) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/rpc/invites/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const stats = async (as: Who | null, q: Record<string, string> = {}) =>
    wire.decode<{ data?: any; notFound?: boolean; redirect?: string }>(await (await web(`/api/load/studio-stats?${new URLSearchParams({ __p: '{}', __path: '/studio/stats', ...q })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const person = async (name: string, role = 'member'): Promise<Who> => {
    const handle = `inv-${name}-${stamp}`;
    const [u] = await db.insert(t.users).values({ email: `inv-${name}-${stamp}@t.local`, passwordHash: 'x', role }).returning();
    await db.insert(t.profiles).values({ userId: u!.id, displayName: `Inv ${name}`, handle });
    const cookie = randomBytes(24).toString('base64url');
    await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
    return { id: u!.id, cookie, handle };
  };
  const linkOf = async (id: string) => (await db.select().from(t.inviteLinks).where(o.eq(t.inviteLinks.id, id)))[0]!;
  const opens = (linkId: string) => db.select().from(t.analyticsEvents).where(o.and(o.eq(t.analyticsEvents.kind, 'invite_opened'), o.eq(t.analyticsEvents.linkId, linkId)));
  /** 메일 가입 (rpc) — 초대 쿠키를 들고 */
  const signup = async (tag: string, cookie: string, o2: Opt = {}) => {
    const f = new FormData();
    for (const [k, v] of Object.entries({ name: `Invited ${tag}`, email: `inv-new-${tag}-${stamp}@t.local`, password: 'invited-123', age: 'on', agree: 'on' })) f.append(`__1:${k}`, v);
    f.set('__args', wire.encode([undefined, { __form: 1 }]));
    const res = await web('/api/rpc/auth/signup', null, { ...o2, method: 'POST', body: f, headers: { 'x-lefa-rpc': '1' }, cookie });
    expect(wire.decode<{ redirect?: string }>(await res.text()).redirect).toMatch(/^\/welcome/);
    return { res, user: (await db.select().from(t.users).where(o.eq(t.users.email, `inv-new-${tag}-${stamp}@t.local`)))[0]! };
  };

  beforeAll(async () => {
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); inv = await import('../src/lib/invites'); cfg = await import('../src/lib/founding-config');
    for (const n of ['owner', 'other'] as const) who[n] = await person(n);
    who.staff = await person('staff', 'staff');
    const mk = async (owner: string, title: string) => (await db.insert(t.projects).values({ ownerId: owner, title, slug: `inv-${title.replace(/\s/g, '-')}-${stamp}`, status: 'published', publishedAt: new Date(), permissions: t.DEFAULT_PERMISSIONS }).returning())[0]!.id;
    work = await mk(who.owner.id, 'Invite Tower'); otherWork = await mk(who.other.id, 'Not Yours');
    const limits = await import('../src/lib/limits');
    await limits.resetLimits('invite:'); await limits.resetLimits('signup:');
  });

  describe('making and managing links (owner only)', () => {
    it('makes a named link with an unguessable code and checks the name and the work', async () => {
      expect((await rpc('createInviteLink', [{ name: '  ' }], who.owner)).data).toMatchObject({ error: 'Give the link a name.' });
      expect((await rpc('createInviteLink', [{ name: 'x'.repeat(61) }], who.owner)).data.error).toMatch(/under 60/);
      expect((await rpc('createInviteLink', [{ name: 'Theirs', projectId: otherWork }], who.owner)).data).toMatchObject({ error: 'Choose one of your public works.' });
      expect((await rpc('createInviteLink', [{ name: 'Nope' }], null)).data).toMatchObject({ error: 'Log in first.' });
      const r = (await rpc('createInviteLink', [{ name: 'Brick club   Seoul', projectId: work }], who.owner)).data;
      expect(r).toMatchObject({ ok: true, message: 'Invite link made' });
      expect(r.code).toMatch(/^[A-Za-z0-9]{10}$/);
      const l = await linkOf(r.id);
      expect(l).toMatchObject({ ownerId: who.owner.id, name: 'Brick club Seoul', projectId: work, status: 'active', deletedAt: null });
      expect(Math.round((l.expiresAt.getTime() - l.createdAt.getTime()) / 86_400_000)).toBe(cfg.INVITES.expiresDays);
      expect(new Set(Array.from({ length: 200 }, () => inv.newInviteCode())).size).toBe(200);
    });

    it('lets only the owner rename, stop, resume and delete', async () => {
      const { id } = (await rpc('createInviteLink', [{ name: 'Forum post' }], who.owner)).data;
      for (const [fn, args] of [['renameInviteLink', [id, 'Mine now']], ['stopInviteLink', [id]], ['resumeInviteLink', [id]], ['deleteInviteLink', [id]]] as const) {
        expect((await rpc(fn, [...args], who.other)).data).toMatchObject({ error: 'That invite link isn’t there any more.' });
      }
      expect(await linkOf(id)).toMatchObject({ name: 'Forum post', status: 'active', deletedAt: null });
      expect((await rpc('renameInviteLink', [id, 'Forum thread'], who.owner)).data).toMatchObject({ ok: true });
      expect((await rpc('stopInviteLink', [id], who.owner)).data).toMatchObject({ ok: true, message: 'Link stopped' });
      expect((await linkOf(id)).status).toBe('paused');
      expect((await rpc('resumeInviteLink', [id], who.owner)).data).toMatchObject({ ok: true });
      expect((await rpc('deleteInviteLink', [id], who.owner)).data).toMatchObject({ ok: true });
      expect((await linkOf(id)).deletedAt).not.toBeNull();
      expect((await rpc('renameInviteLink', [id, 'Back'], who.owner)).data).toMatchObject({ error: 'That invite link isn’t there any more.' });
      // 남의 Analytics에는 없다
      const theirs = (await stats(who.other, { tab: 'invites' })).data.invites;
      expect(theirs.links).toEqual([]);
    });

    it('allows the free number of running links (getLimits), counts stopped ones out, and a grant raises it', async () => {
      const free = cfg.FREE_LIMITS.invite_links.limit;
      const { running } = await inv.inviteLimit(who.owner.id);
      const made: string[] = [];
      for (let i = running; i < free; i++) made.push((await rpc('createInviteLink', [{ name: `Run ${i}` }], who.owner)).data.id);
      expect((await rpc('createInviteLink', [{ name: 'One too many' }], who.owner)).data).toMatchObject({ error: `You have ${free} invite links running. Stop one to make another.` });
      await rpc('stopInviteLink', [made[0]], who.owner);
      const extra = (await rpc('createInviteLink', [{ name: 'Room again' }], who.owner)).data;
      expect(extra.ok).toBe(true);
      expect((await rpc('resumeInviteLink', [made[0]], who.owner)).data.error).toMatch(/Stop one to make another/);
      // Ops가 준 혜택이 무료 한도를 대신한다
      const ent = await import('../src/lib/entitlements');
      expect(await ent.grantEntitlement(who.staff.id, { handle: who.owner.handle, kind: 'invite_links', limit: free + 2, period: 'month', reason: 'Club organiser', notify: false })).toMatchObject({ ok: true });
      expect(await ent.getLimits(who.owner.id, 'invite_links')).toMatchObject({ limit: free + 2, source: 'grant' });
      expect((await rpc('resumeInviteLink', [made[0]], who.owner)).data.ok).toBe(true);
      // 다른 테스트를 위해 자리를 비운다
      for (const id of [...made, extra.id]) await rpc('deleteInviteLink', [id], who.owner);
    });
  });

  describe('opening a link and signing up through it', () => {
    let link = { id: '', code: '' };
    beforeAll(async () => { link = (await rpc('createInviteLink', [{ name: 'Instagram bio' }], who.owner)).data; });

    it('counts an open once per browser a day, sets only the code in a cookie and sends people to the profile, tagged', async () => {
      const res = await web(`/i/${link.code}`, null, { headers: { referer: 'https://www.instagram.com/p/abc?igsh=secret' } });
      expect(res.status).toBe(302);
      expect(res.headers.get('location')).toBe(`/@${who.owner.handle}?utm_source=invite&utm_medium=invite-link`);
      expect(res.headers.get('x-robots-tag')).toMatch(/noindex/);
      const cookie = res.headers.get('set-cookie') ?? '';
      expect(cookie).toMatch(new RegExp(`^lefa_invite=${link.code}; Path=/; Max-Age=\\d+; HttpOnly; SameSite=Lax`));
      await web(`/i/${link.code}`, null); // 같은 브라우저 · 같은 날
      await web(`/i/${link.code}`, null, { ip: '203.0.113.71' }); // 다른 사람
      await web(`/i/${link.code}`, who.owner, { ip: '203.0.113.72' }); // 주인 본인 — 세지 않고 쿠키도 없다
      await web(`/i/${link.code}`, null, { ua: 'facebookexternalhit/1.1', ip: '203.0.113.73' }); // 링크 미리보기
      const rows = await opens(link.id);
      expect(rows).toHaveLength(2);
      expect(rows.find((r) => r.source === 'instagram.com')).toMatchObject({ ownerId: who.owner.id, targetKind: 'profile', targetId: who.owner.id });
      expect(JSON.stringify(rows)).not.toMatch(/203\.0\.113|Mozilla|igsh|secret/);
      const own = await web(`/i/${link.code}`, who.other, { ip: '203.0.113.74' });
      expect(own.headers.get('set-cookie')).toBeNull(); // 이미 계정이 있는 사람에게는 쿠키를 두지 않는다
    });

    it('sends stopped, deleted, unknown and malformed codes on as a normal visit, without counting', async () => {
      const w = (await rpc('createInviteLink', [{ name: 'To the tower', projectId: work }], who.owner)).data;
      expect((await web(`/i/${w.code}`, null, { ip: '203.0.113.80' })).headers.get('location')).toBe(`/projects/${work}?utm_source=invite&utm_medium=invite-link`);
      await rpc('stopInviteLink', [w.id], who.owner);
      const stopped = await web(`/i/${w.code}`, null, { ip: '203.0.113.81' });
      expect([stopped.status, stopped.headers.get('location'), stopped.headers.get('set-cookie')]).toEqual([302, `/projects/${work}`, null]);
      await rpc('deleteInviteLink', [w.id], who.owner);
      expect((await web(`/i/${w.code}`, null, { ip: '203.0.113.82' })).headers.get('location')).toBe('/');
      expect((await web('/i/ZZZZZZZZZZ', null)).headers.get('location')).toBe('/');
      expect((await web('/i/short', null)).headers.get('location')).toBe('/');
      expect(await opens(w.id)).toHaveLength(1);
      // 끝난 링크도 보통 방문
      const e = (await rpc('createInviteLink', [{ name: 'Old one' }], who.owner)).data;
      await db.update(t.inviteLinks).set({ expiresAt: new Date(Date.now() - 1000) }).where(o.eq(t.inviteLinks.id, e.id));
      expect((await web(`/i/${e.code}`, null, { ip: '203.0.113.83' })).headers.get('location')).toBe(`/@${who.owner.handle}`);
      expect((await rpc('resumeInviteLink', [e.id], who.owner)).data.error).toMatch(/expired/);
      await rpc('deleteInviteLink', [e.id], who.owner);
    });

    it('attributes a sign-up from the cookie once per browser a day, clears the cookie, and pauses a link with repeats', async () => {
      const jar = `lefa_invite=${link.code}`;
      const a = await signup('a', jar, { ip: '198.51.100.10' });
      expect(a.res.headers.get('set-cookie')).toMatch(/lefa_invite=;/);
      expect(await db.select().from(t.inviteSignups).where(o.eq(t.inviteSignups.userId, a.user.id))).toMatchObject([{ inviteId: link.id }]);
      // 같은 브라우저(IP · 브라우저) · 같은 날 다시: 세지 않고 되풀이로 적는다
      const b = await signup('b', jar, { ip: '198.51.100.10' });
      expect(await db.select().from(t.inviteSignups).where(o.eq(t.inviteSignups.userId, b.user.id))).toEqual([]);
      expect((await linkOf(link.id)).repeats).toBe(1);
      // 다른 브라우저는 센다, 쿠키 없는 가입은 아무 링크에도 붙지 않는다
      const c = await signup('c', jar, { ip: '198.51.100.11' });
      expect((await db.select().from(t.inviteSignups).where(o.eq(t.inviteSignups.userId, c.user.id))).length).toBe(1);
      const d = await signup('d', '', { ip: '198.51.100.12' });
      expect(await db.select().from(t.inviteSignups).where(o.eq(t.inviteSignups.userId, d.user.id))).toEqual([]);
      for (const x of ['e', 'f']) await signup(x, jar, { ip: '198.51.100.10' });
      expect(await linkOf(link.id)).toMatchObject({ repeats: cfg.INVITES.reviewAfterRepeats, status: 'review' });
      expect((await rpc('resumeInviteLink', [link.id], who.owner)).data.error).toMatch(/Lefa paused this link/);
      // 멈춘 뒤에는 열어도 쿠키가 없다
      expect((await web(`/i/${link.code}`, null, { ip: '198.51.100.13' })).headers.get('set-cookie')).toBeNull();
    });

    it('stops counting sign-ups when a link is full, but still opens Lefa', async () => {
      const f = (await rpc('createInviteLink', [{ name: 'Full house' }], who.owner)).data;
      const users = await db.insert(t.users).values(Array.from({ length: cfg.INVITES.signupsPerLink }, (_, i) => ({ email: `inv-full-${i}-${stamp}@t.local`, passwordHash: 'x' }))).returning({ id: t.users.id });
      await db.insert(t.inviteSignups).values(users.map((u, i) => ({ userId: u.id, inviteId: f.id, day: '2026-01-01', visitor: `full-${i}` })));
      const open = await web(`/i/${f.code}`, null, { ip: '198.51.100.20' });
      expect(open.headers.get('location')).toMatch(/utm_source=invite/);
      expect(open.headers.get('set-cookie')).toBeNull();
      const late = await signup('late', `lefa_invite=${f.code}`, { ip: '198.51.100.21' });
      expect(await db.select().from(t.inviteSignups).where(o.eq(t.inviteSignups.userId, late.user.id))).toEqual([]);
      const row = (await stats(who.owner, { tab: 'invites' })).data.invites.links.find((l: { id: string }) => l.id === f.id);
      expect(row).toMatchObject({ state: 'full', signedUp: cfg.INVITES.signupsPerLink });
      await db.delete(t.users).where(o.inArray(t.users.id, users.map((u) => u.id)));
      await rpc('deleteInviteLink', [f.id], who.owner);
    });
  });

  describe('Analytics › Invites and the CSV report', () => {
    it('shows counts only, hiding 1 to 4 per link and leaving small groups out of the totals', async () => {
      await db.update(t.inviteLinks).set({ deletedAt: new Date() }).where(o.eq(t.inviteLinks.ownerId, who.owner.id)); // 앞 테스트의 링크는 치운다 (지운 링크는 숫자에도 없다)
      const big = (await rpc('createInviteLink', [{ name: 'Big club' }], who.owner)).data;
      const small = (await rpc('createInviteLink', [{ name: 'One friend' }], who.owner)).data;
      const ev = (linkId: string, n: number, k: string) => db.insert(t.analyticsEvents).values(Array.from({ length: n }, (_, i) => ({ kind: 'invite_opened' as const, ownerId: who.owner.id, day: '2026-11-20', visitor: `${k}-${stamp}-${i}`, source: 'direct', linkId, targetKind: 'profile' as const, targetId: who.owner.id })));
      await ev(big.id, 7, 'big'); await ev(small.id, 2, 'small');
      const people = await db.insert(t.users).values(Array.from({ length: 6 }, (_, i) => ({ email: `inv-k-${i}-${stamp}@t.local`, passwordHash: 'x' }))).returning({ id: t.users.id });
      await db.insert(t.inviteSignups).values(people.map((u, i) => ({ userId: u.id, inviteId: i < 5 ? big.id : small.id, day: '2026-11-20', visitor: `k-${i}` })));
      await db.insert(t.projects).values({ ownerId: people[5]!.id, title: 'First!', slug: `inv-first-${stamp}`, status: 'published', publishedAt: new Date(), permissions: t.DEFAULT_PERMISSIONS });

      const r = await stats(who.owner, { tab: 'invites' });
      const v = r.data.invites;
      const b = v.links.find((l: { id: string }) => l.id === big.id); const s = v.links.find((l: { id: string }) => l.id === small.id);
      expect(b).toMatchObject({ name: 'Big club', opened: 7, signedUp: 5, firstWork: 0, state: 'active', path: `/i/${big.code}` });
      expect(s).toMatchObject({ name: 'One friend', opened: null, signedUp: null, firstWork: null });
      expect(v.kpis.opened.hidden && v.kpis.signedUp.hidden && v.kpis.firstWork.hidden).toBe(true);
      expect(v.kpis.signedUp.n).toBe(v.links.reduce((x: number, l: { signedUp: number | null }) => x + (l.signedUp ?? 0), 0)); // 숨긴 칸은 합계에도 없다
      expect(v.limits).toMatchObject({ max: cfg.FREE_LIMITS.invite_links.limit + 2, /* 위에서 준 혜택 */ signupsPerLink: cfg.INVITES.signupsPerLink, expiresDays: cfg.INVITES.expiresDays });
      expect(v.since).toMatch(/^\d{4}-\d\d-\d\dT/);
      expect(JSON.stringify(r.data)).not.toMatch(/visitor|"k-\d|small-|inv-k-|First!/); // 누가 가입했는지 · 방문자 키는 없다
      expect(inv.guardSmall([0, 3, 4, 9])).toEqual({ shown: [0, null, null, 9], total: 16, hidden: false });
      expect(inv.guardSmall([2, 9])).toEqual({ shown: [null, 9], total: 9, hidden: true });

      // CSV: 화면과 같은 숫자, 숨긴 칸은 "Fewer than 5"
      const csv = await web('/api/analytics/export?tab=invites', who.owner);
      expect(csv.status).toBe(200);
      expect(csv.headers.get('content-type')).toBe('text/csv; charset=utf-8');
      expect(csv.headers.get('content-disposition')).toMatch(/^attachment; filename="lefa-analytics-invites-all-time-\d{4}-\d\d-\d\d\.csv"$/);
      const bytes = new Uint8Array(await csv.arrayBuffer());
      expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]); // UTF-8 BOM (Excel)
      const text = new TextDecoder().decode(bytes); // BOM은 디코더가 떼어 낸다
      expect(text).toContain('Invite links,Big club,Opened,7');
      expect(text).toContain('Invite links,One friend,Opened,Fewer than 5 — not shown');
      expect(text).not.toMatch(/One friend,Opened,2|Signed up,1\r/);
      // 가입한 사람이 계정을 지우면 그 귀속도, 링크 주인이 지우면 링크도 사라진다
      await (await import('../src/lib/account-delete')).deleteAccount(people[0]!.id);
      expect(await db.select().from(t.inviteSignups).where(o.eq(t.inviteSignups.userId, people[0]!.id))).toEqual([]);
      await db.delete(t.users).where(o.inArray(t.users.id, people.map((u) => u.id)));
    });

    it('exports the period and tab on screen, owner only, without small groups, visitor keys or IPs', async () => {
      const day = new Date().toISOString().slice(0, 10);
      const put = (rows: Partial<typeof t.analyticsEvents.$inferInsert>[]) => db.insert(t.analyticsEvents).values(rows.map((r, i) => ({ kind: 'work_view' as const, ownerId: who.owner.id, day, visitor: `csv-${stamp}-${i}-${Math.random()}`, source: 'direct', targetKind: 'project' as const, targetId: work, ...r })));
      await put([...Array.from({ length: 6 }, () => ({ country: 'KR', source: 'instagram' })), ...Array.from({ length: 2 }, () => ({ country: 'JP', source: 'reddit.com' })), { country: 'DE', source: '=HYPERLINK("x")' }]);
      await db.update(t.projects).set({ title: '=cmd|calc' }).where(o.eq(t.projects.id, work));
      const res = await web('/api/analytics/export?days=7&tab=countries', who.owner);
      expect(res.headers.get('content-disposition')).toMatch(/filename="lefa-analytics-countries-\d{4}-\d\d-\d\d_\d{4}-\d\d-\d\d\.csv"/);
      const c = await res.text();
      expect(c.split('\r\n')[0]).toBe('section,item,detail,value,previous_period');
      expect(c).toMatch(/\r\nCountries,KR,ISO country code,6,\r\n/);
      expect(c).not.toMatch(/JP|DE/); // 2 · 1인 나라는 이름도 숫자도 없다
      expect(c).toContain('Too few came from those countries to show, even added together.');
      const off = await (await web('/api/analytics/export?tab=sources&compare=off', who.owner)).text();
      expect(off.split('\r\n')[0]).toBe('section,item,detail,value');
      expect(off).toContain('Sources,instagram,,6');
      expect(off).not.toMatch(/reddit|HYPERLINK/);
      const ov = await (await web('/api/analytics/export', who.owner)).text();
      expect(ov).toContain(`"'=cmd|calc"`); // 스프레드시트가 수식으로 읽지 않게
      expect(ov).not.toMatch(/csv-\d|203\.0\.113|visitor/);
      const one = await web(`/api/analytics/export?tab=works&work=${work}`, who.owner);
      expect(one.headers.get('content-disposition')).toMatch(/lefa-analytics-work-/);
      // 남 · 로그인하지 않은 사람
      expect((await web(`/api/analytics/export?tab=works&work=${work}`, who.other)).status).toBe(404);
      expect((await web('/api/analytics/export', null)).status).toBe(401);
      const theirs = await (await web('/api/analytics/export?tab=countries', who.other)).text();
      expect(theirs).not.toContain('KR');
      // 링크 주인이 계정을 지우면 링크도 없다
      const gone = await person('gone');
      const l = (await rpc('createInviteLink', [{ name: 'Leaving' }], gone)).data;
      await (await import('../src/lib/account-delete')).deleteAccount(gone.id);
      expect(await db.select().from(t.inviteLinks).where(o.eq(t.inviteLinks.id, l.id))).toEqual([]);
      expect((await web(`/i/${l.code}`, null)).headers.get('location')).toBe('/');
    });
  });
});
