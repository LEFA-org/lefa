// CBT → OBT의 공통 기반 (lefa_test DB): 단계가 바뀔 때 거는 공개 보류, 보류 작품이 남에게 닫히는 것, 새 표의 제약
import { createHash, randomBytes } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const url = process.env.DATABASE_URL_TEST;

describe.skipIf(!url)('CBT foundation', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let phase: typeof import('../src/lib/service-phase'); let v: typeof import('../src/lib/visibility'); let outbox: typeof import('../src/lib/outbox');
  let limits: typeof import('../src/lib/limits'); let wire: typeof import('../src/wire');
  const stamp = Date.now(); let seq = 0;
  const people: string[] = [];

  const reset = async () => {
    await db.delete(t.servicePhaseLog);
    await db.execute(o.sql`update projects set public_hold = false where public_hold`);
    await db.execute(o.sql`update profiles set public_hold = false where public_hold`);
    phase.resetPhaseSync();
  };
  /** 배포로 환경 변수가 바뀌고 첫 요청이 온 것처럼 */
  const deploy = async (value: string) => {
    vi.stubEnv('SERVICE_PHASE', value);
    vi.stubEnv('APP_URL', 'http://localhost:3000');
    vi.stubEnv('BETA_URL', 'http://beta.localhost:3000');
    return phase.syncPhase();
  };
  const history = () => db.select().from(t.servicePhaseLog).orderBy(t.servicePhaseLog.id);
  const person = async () => {
    const n = ++seq;
    const [u] = await db.insert(t.users).values({ email: `cbt-${stamp}-${n}@t.local`, passwordHash: 'x' }).returning();
    await db.insert(t.profiles).values({ userId: u!.id, displayName: `Cbt ${n}`, handle: `cbt${n}_${stamp}`.slice(0, 30) });
    people.push(u!.id);
    return u!.id;
  };
  const work = async (ownerId: string, extra: Partial<typeof t.projects.$inferInsert> = {}) => {
    const n = ++seq;
    const [p] = await db.insert(t.projects).values({ ownerId, title: `Held ${n}`, slug: `held-${stamp}-${n}`, status: 'published', publishedAt: new Date(), permissions: t.DEFAULT_PERMISSIONS, ...extra }).returning();
    return p!.id;
  };
  const record = (ownerId: string, targetId: string, extra: Partial<typeof t.publications.$inferInsert> = {}) =>
    db.insert(t.publications).values({ targetKind: 'work', targetId, ownerId, ...extra });
  const held = async (ids: string[]) => {
    const rows = await db.select({ id: t.projects.id, hold: t.projects.publicHold }).from(t.projects).where(o.inArray(t.projects.id, ids));
    return ids.map((id) => rows.find((r) => r.id === id)!.hold);
  };
  const matches = async (id: string, where: import('drizzle-orm').SQL) => (await db.execute(o.sql`select 1 from projects pr where pr.id = ${id} and ${where}`) as unknown as unknown[]).length === 1;

  beforeAll(async () => {
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    phase = await import('../src/lib/service-phase'); v = await import('../src/lib/visibility'); outbox = await import('../src/lib/outbox');
    limits = await import('../src/lib/limits'); wire = await import('../src/wire');
    await reset();
  });
  beforeEach(async () => { await reset(); });
  afterEach(() => { vi.unstubAllEnvs(); outbox.setMailTransport(null); vi.restoreAllMocks(); });
  afterAll(async () => {
    await reset();
    if (people.length) await db.delete(t.users).where(o.inArray(t.users.id, people));
  });

  it('records a phase once, and a RELEASE that never saw CBT changes nothing', async () => {
    const me = await person(); const open = await work(me);
    expect(await deploy('RELEASE')).toBe('RELEASE');
    await phase.syncPhase();
    phase.resetPhaseSync(); // 다른 프로세스
    await phase.syncPhase();
    expect((await history()).map((r) => [r.fromPhase, r.toPhase])).toEqual([[null, 'RELEASE']]);
    await deploy('OBT');
    expect((await history()).map((r) => r.toPhase)).toEqual(['RELEASE', 'OBT']);
    expect(await held([open])).toEqual([false]);
  });

  it('writes one row when requests arrive together', async () => {
    vi.stubEnv('SERVICE_PHASE', 'OBT');
    await Promise.all([phase.syncPhase(), phase.syncPhase(), phase.syncPhase()]);
    expect((await history()).length).toBe(1);
  });

  it('holds what was published or submitted, when the first CBT ends', async () => {
    const me = await person(), other = await person(), untouched = await person();
    const open = await work(me), link = await work(me, { visibility: 'unlisted' }), secret = await work(me, { visibility: 'private' });
    const draft = await work(me, { status: 'draft', publishedAt: null });
    const submitted = await work(me, { status: 'draft', publishedAt: null });
    await deploy('RELEASE');
    await record(me, submitted, { status: 'cancelled', submittedAt: new Date(Date.now() - 86_400_000) }); // 첫 CBT는 모든 기록
    await db.insert(t.publications).values({ targetKind: 'creator', targetId: other, ownerId: other, status: 'rejected' });

    await deploy('CBT');
    expect((await history()).at(-1)).toMatchObject({ fromPhase: 'RELEASE', toPhase: 'CBT', keptIds: [] });
    expect(await held([open])).toEqual([false]); // 들어갈 때는 걸지 않는다

    await deploy('OBT');
    expect(await held([open, link, secret, draft, submitted])).toEqual([true, true, true, false, true]);
    const holds = await db.select({ id: t.profiles.userId, hold: t.profiles.publicHold }).from(t.profiles).where(o.inArray(t.profiles.userId, [me, other, untouched]));
    expect(Object.fromEntries(holds.map((h) => [h.id, h.hold]))).toEqual({ [me]: false, [other]: true, [untouched]: false });
    // CBT 뒤에 새로 만든 작품은 지금과 같다
    expect(await held([await work(me)])).toEqual([false]);
  });

  it('keeps released works open through a second CBT, but not ones submitted during it', async () => {
    const me = await person();
    const released = await work(me), stillHeld = await work(me);
    await deploy('RELEASE'); await deploy('CBT');
    await record(me, released, { status: 'withdrawn', withdrawnAt: new Date() });
    await deploy('OBT');
    await db.update(t.projects).set({ publicHold: false }).where(o.eq(t.projects.id, released)); // 주인이 "누구에게나 공개하기"
    const later = await work(me), laterSubmitted = await work(me);

    await deploy('CBT'); // 되돌리기
    const kept = (await history()).at(-1)!.keptIds;
    expect(kept).toEqual(expect.arrayContaining([released, later, laterSubmitted]));
    expect(kept).not.toContain(stillHeld);
    const during = await work(me);
    await record(me, laterSubmitted);

    await deploy('RELEASE');
    expect(await held([released, stillHeld, later, laterSubmitted, during])).toEqual([false, true, false, true, true]);
  });

  it('leaves the history and the holds alone while the setting is broken', async () => {
    const me = await person(); const open = await work(me);
    await deploy('RELEASE'); await deploy('CBT');
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const mails: { to: string; subject: string; text: string }[] = [];
    outbox.setMailTransport({ sendMail: async (m) => { mails.push(m); } });
    vi.stubEnv('OPERATOR_EMAIL', 'ops@t.local');
    await limits.resetLimits('opmail:service-phase');

    expect(await deploy('obt')).toBe('CLOSED');
    await phase.syncPhase();
    await vi.waitFor(() => expect(mails.length).toBe(1));
    expect(mails[0]).toMatchObject({ to: 'ops@t.local' });
    expect(mails[0]!.text).toContain('SERVICE_PHASE');
    expect(error.mock.calls.filter((c) => String(c[0]).startsWith('[service-phase] closed'))).toHaveLength(1);
    phase.resetPhaseSync(); // 다른 프로세스도 하루 안에는 메일을 더 보내지 않는다
    await phase.syncPhase();
    await new Promise((r) => setTimeout(r, 200));
    expect(mails.length).toBe(1);
    expect((await history()).map((r) => r.toPhase)).toEqual(['RELEASE', 'CBT']);
    expect(await held([open])).toEqual([false]);
    await limits.resetLimits('opmail:service-phase');
  });

  it('closes a held work and its posts to everyone but the owner', async () => {
    const me = await person(), visitor = await person();
    const open = await work(me), closed = await work(me, { publicHold: true });
    const link = await work(me, { visibility: 'unlisted', publicHold: true });
    for (const where of [v.projectReachable(), v.projectPublic(), v.projectListed(), v.projectShared()]) {
      expect(await matches(open, where)).toBe(true);
      expect(await matches(closed, where)).toBe(false);
    }
    expect(await matches(link, v.projectReachable())).toBe(false);
    expect(await matches(closed, v.projectVisible(visitor))).toBe(false);
    expect(await matches(closed, v.projectVisible(null))).toBe(false);
    expect(await matches(closed, v.projectVisible(me))).toBe(true);

    const [onClosed] = await db.insert(t.posts).values({ authorId: me, projectId: closed, kind: 'progress', body: 'held', visibility: 'public' }).returning();
    const [alone] = await db.insert(t.posts).values({ authorId: me, kind: 'general', body: 'alone', visibility: 'public' }).returning();
    const sees = async (id: string, who: string | null) => (await db.execute(o.sql`select 1 from posts po where po.id = ${id} and ${v.postVisible(who)}`) as unknown as unknown[]).length === 1;
    expect(await sees(onClosed!.id, null)).toBe(false);
    expect(await sees(onClosed!.id, visitor)).toBe(false);
    expect(await sees(onClosed!.id, me)).toBe(true);
    expect(await sees(alone!.id, null)).toBe(true);
  });

  it('looks at the last row again until the deploy has settled', async () => {
    await deploy('CBT'); await deploy('OBT');
    const stale = () => db.insert(t.servicePhaseLog).values({ fromPhase: 'OBT', toPhase: 'CBT' }); // 아직 떠 있던 옛 버전이 CBT를 다시 적었다
    await stale();
    await phase.syncPhase();
    expect((await history()).map((r) => r.toPhase)).toEqual(['CBT', 'OBT', 'CBT', 'OBT']);
    // 적힌 지 오래되면 기억하고 더 읽지 않는다
    await db.execute(o.sql`update service_phase_log set observed_at = now() - interval '1 day'`);
    await phase.syncPhase();
    await stale();
    await phase.syncPhase();
    expect((await history()).at(-1)!.toPhase).toBe('CBT');
  });

  it('takes no lock while the last row already says this phase', async () => {
    await deploy('RELEASE');
    await db.transaction(async (tx) => {
      await tx.execute(o.sql`select pg_advisory_xact_lock(hashtextextended('lefa:service-phase', 0))`);
      expect(await phase.syncPhase()).toBe('RELEASE'); // 잠금을 잡으려 했다면 여기서 끝나지 않는다
    });
  });

  it('keeps a held work among the owner’s featured and ordered works when the portfolio is saved', async () => {
    const me = await person(), visitor = await person();
    const open = await work(me), closed = await work(me, { publicHold: true });
    const token = randomBytes(24).toString('base64url');
    await db.insert(t.sessions).values({ id: createHash('sha256').update(token).digest('hex'), userId: me, expiresAt: new Date(Date.now() + 3600_000) });
    const cookie = `lefa_session=${token}`;
    const mine = async () => (await db.select().from(t.profiles).where(o.eq(t.profiles.userId, me)))[0]!;
    const load = async () => wire.decode<{ data: { profile: { featured: string[] }; works: { id: string; state: string }[] } }>(
      await (await app.request('http://lefa.local/api/load/studio-portfolio?__p=%7B%7D&__path=%2Fstudio%2Fportfolio', { headers: { cookie } })).text()).data;

    const before = await load();
    expect(before.works.find((w) => w.id === closed)!.state).toBe('public');
    const body = new FormData(); body.set('__args', wire.encode([null, { __form: 1 }]));
    const p = await mine();
    for (const [k, value] of [['displayName', p.displayName], ['handle', p.handle!], ['featuredSent', '1'], ['featured', closed], ['featured', open],
      ['worksSent', '1'], ['worksSort', 'custom'], ['worksOrder', closed], ['worksOrder', open]] as const) body.append(`__1:${k}`, value);
    const res = await app.request('http://lefa.local/api/rpc/settings/saveProfile', { method: 'POST', body, headers: { cookie, 'x-lefa-rpc': '1' } });
    expect(wire.decode<{ data: unknown }>(await res.text()).data).toMatchObject({ ok: true });
    expect(await mine()).toMatchObject({ featuredProjectIds: [closed, open], worksOrder: [closed, open] });
    expect((await load()).profile.featured).toEqual([closed, open]);

    // 남에게는 보류 작품이 빠지고, 주인의 글에는 작품 카드가 그대로 붙는다
    const { projectCardsByIds } = await import('../src/lib/queries/projects');
    expect((await projectCardsByIds(visitor, [closed, open])).map((c) => c.id)).toEqual([open]);
    const { postById } = await import('../src/lib/queries/posts');
    const [post] = await db.insert(t.posts).values({ authorId: me, projectId: closed, kind: 'progress', body: 'mine', visibility: 'public' }).returning();
    expect((await postById(me, post!.id))!.project?.id).toBe(closed);
    expect(await postById(visitor, post!.id)).toBeNull();
  });

  it('keeps the new tables to their rules', async () => {
    const me = await person(); const target = await work(me);
    const violates = async (p: PromiseLike<unknown>, constraint: string) => {
      const e = await Promise.resolve(p).then(() => null, (x: unknown) => x as { cause?: { constraint_name?: string } });
      expect(e?.cause?.constraint_name).toBe(constraint);
    };
    await db.insert(t.cbtAccess).values({ userId: me });
    await violates(db.insert(t.cbtAccess).values({ userId: me }), 'cbt_access_active_user_key');
    await violates(db.insert(t.cbtAccess).values({}), 'cbt_access_who_check');
    await db.update(t.cbtAccess).set({ status: 'revoked' }).where(o.eq(t.cbtAccess.userId, me));
    await db.insert(t.cbtAccess).values({ userId: me }); // 회수한 뒤에는 다시 줄 수 있다
    await violates(db.insert(t.cbtAccess).values({ emailKey: 'A@t.local' }), 'cbt_access_email_key_check');

    await record(me, target); await record(me, target, { status: 'approved' }); await record(me, target, { status: 'superseded' });
    await violates(record(me, target), 'publications_pending_key');
    await violates(record(me, target, { status: 'approved' }), 'publications_approved_key');

    const event = { kind: 'waitlist_open' as const, day: '2026-12-30', visitor: `v-${stamp}`, content: 'hero' };
    expect((await db.insert(t.analyticsEvents).values(event).onConflictDoNothing().returning()).length).toBe(1);
    expect((await db.insert(t.analyticsEvents).values(event).onConflictDoNothing().returning()).length).toBe(0); // 하루 한 번
    await db.delete(t.analyticsEvents).where(o.eq(t.analyticsEvents.visitor, event.visitor));
  });
});
