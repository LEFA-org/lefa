// Ops › Funnel (GLB-10): 랜딩 → 가입 → 첫 작품 → 공유 집계 · 비율 · 앞 기간 · 유입처 묶기 · 빈 기간 · staff만 (lefa_test DB). 정의는 docs/analytics-events.md "Ops › Funnel"
// 사이트 전체 수라 다른 테스트의 이벤트와 섞이지 않게 집계 자체는 먼 과거(2001년 · 1990년)의 기간으로 확인하고, 로더는 오늘 기간의 늘어난 만큼만 본다
import { createHash, randomBytes } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';
describe.skipIf(!url)('ops funnel', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let an: typeof import('../src/lib/analytics'); let fn: typeof import('../src/lib/funnel');
  type Who = { id: string; cookie: string; email: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b' | 'c' | 'd' | 'staff' | 'member', Who> = {} as never;
  const load = async (as: Who | null, q: Record<string, string> = {}) => {
    const h = new Headers({ 'user-agent': UA, 'x-forwarded-for': '203.0.113.70' }); if (as) h.set('cookie', `lefa_session=${as.cookie}`);
    const res = await app.request(`http://lefa.local/api/load/ops-funnel?${new URLSearchParams({ __p: '{}', __path: '/ops/funnel', ...q })}`, { headers: h });
    return wire.decode<{ data?: any; notFound?: boolean; redirect?: string }>(await res.text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  let seq = 0;
  type Ev = Partial<typeof import('@lefa/db')['analyticsEvents']['$inferInsert']>;
  const put = (rows: Ev[]) => db.insert(t.analyticsEvents).values(rows.map((r) => ({ kind: 'landing_view' as const, day: '2001-03-15', visitor: `fun${stamp}-${seq++}`, source: 'direct', ...r })));
  const person = async (name: string, role: 'member' | 'staff' = 'member'): Promise<Who> => {
    const email = `fun-${name}-${stamp}@t.local`;
    const [u] = await db.insert(t.users).values({ email, passwordHash: 'x', role }).returning();
    await db.insert(t.profiles).values({ userId: u!.id, displayName: `Fun ${name}`, handle: `fun-${name}-${stamp}` });
    const cookie = randomBytes(24).toString('base64url');
    await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
    return { id: u!.id, cookie, email };
  };
  const step = (f: Awaited<ReturnType<typeof fn.funnel>>, key: string) => f.steps.find((s) => s.key === key)!;

  beforeAll(async () => {
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); an = await import('../src/lib/analytics'); fn = await import('../src/lib/funnel');
    for (const n of ['a', 'b', 'c', 'd'] as const) who[n] = await person(n);
    who.staff = await person('staff', 'staff'); who.member = await person('member');
    await db.delete(t.analyticsEvents).where(o.lt(t.analyticsEvents.day, '2002-01-01')); // 앞선 실행이 남긴 먼 과거 이벤트
    // 지금 기간 = 2001-03-02 ~ 03-31, 앞 기간 = 2001-01-31 ~ 03-01 (now 2001-03-31, 30일)
    await put([
      // 랜딩: 지금 6 (instagram 5 · direct 1), 앞 3 (direct), 두 기간 밖 1
      ...['instagram.com', 'instagram.com', 'instagram.com', 'l.instagram.com', 'l.instagram.com'].map((source, i) => ({ source, day: `2001-03-${10 + i}` })),
      { day: '2001-03-31' }, { day: '2001-02-01' }, { day: '2001-02-02' }, { day: '2001-03-01' }, { day: '2001-01-30' },
      // 가입: 지금 a(direct · 이벤트 두 줄이어도 한 계정) · b(utm instagram) · c(작은 사이트 → Other), 앞 d
      { kind: 'signup_completed', ownerId: who.a.id, visitor: null, day: '2001-03-03' }, { kind: 'signup_completed', ownerId: who.a.id, visitor: null, day: '2001-03-03' },
      { kind: 'signup_completed', ownerId: who.b.id, visitor: null, source: 'instagram', day: '2001-03-04' },
      { kind: 'signup_completed', ownerId: who.c.id, visitor: null, source: 'tiny.example', day: '2001-03-05' },
      { kind: 'signup_completed', ownerId: who.d.id, visitor: null, day: '2001-02-20' },
      // 첫 공개: a는 지금 두 번(한 계정), b는 앞 기간이 처음 → 지금은 아님, c는 2000년이 처음 → 두 기간 모두 아님, d는 지금이 처음
      { kind: 'work_published', ownerId: who.a.id, visitor: null, day: '2001-03-06' }, { kind: 'work_published', ownerId: who.a.id, visitor: null, day: '2001-03-20' },
      { kind: 'work_published', ownerId: who.b.id, visitor: null, day: '2001-02-10' }, { kind: 'work_published', ownerId: who.b.id, visitor: null, day: '2001-03-07' },
      { kind: 'work_published', ownerId: who.c.id, visitor: null, day: '2000-06-01' }, { kind: 'work_published', ownerId: who.c.id, visitor: null, day: '2001-03-08' },
      { kind: 'work_published', ownerId: who.d.id, visitor: null, day: '2001-03-09' },
      // 공유: 지금 a의 작품 두 번 · d의 작품 · b의 프로필(작품이 아니라 세지 않음), 앞 b의 작품
      { kind: 'share_clicked', ownerId: who.a.id, targetKind: 'project', targetId: crypto.randomUUID(), day: '2001-03-21' },
      { kind: 'share_clicked', ownerId: who.a.id, targetKind: 'project', targetId: crypto.randomUUID(), day: '2001-03-22' },
      { kind: 'share_clicked', ownerId: who.d.id, targetKind: 'project', targetId: crypto.randomUUID(), day: '2001-03-23' },
      { kind: 'share_clicked', ownerId: who.b.id, targetKind: 'profile', targetId: who.b.id, day: '2001-03-24' },
      { kind: 'share_clicked', ownerId: who.b.id, targetKind: 'project', targetId: crypto.randomUUID(), day: '2001-02-15' },
    ]);
  });

  it('counts each step in the period and the one before, with step-to-step rates', async () => {
    const f = await fn.funnel(an.periodOf(30, new Date('2001-03-31T12:00:00Z')));
    expect(f.steps.map((s) => s.key)).toEqual(['landing', 'signups', 'firstWork', 'shared']);
    expect(step(f, 'landing')).toMatchObject({ n: 6, prev: 3, rate: null });
    expect(step(f, 'signups')).toMatchObject({ n: 3, prev: 1, rate: { n: 50, prev: 33.3 } });
    expect(step(f, 'firstWork')).toMatchObject({ n: 2, prev: 1, rate: { n: 66.7, prev: 100 } });
    expect(step(f, 'shared')).toMatchObject({ n: 2, prev: 1, rate: { n: 100, prev: 100 } });
    expect(f.empty).toBe(false);
  });

  it('splits landing views and sign-ups by source, grouping small sites and keeping Direct and unknown apart', async () => {
    const { sources } = await fn.funnel(an.periodOf(30, new Date('2001-03-31T12:00:00Z')));
    expect(sources.rows).toEqual([{ key: 'instagram', landing: { n: 5, prev: 0 }, signups: { n: 1, prev: 0 }, rate: { n: 20, prev: null } }]);
    expect(sources.other).toMatchObject({ count: 1, landing: { n: 0, prev: 0 }, signups: { n: 1, prev: 0 }, rate: { n: null, prev: null } });
    expect(sources.direct).toMatchObject({ landing: { n: 1, prev: 3 }, signups: { n: 1, prev: 1 }, rate: { n: 100, prev: 33.3 } });
    expect(sources.unknown).toMatchObject({ landing: { n: 0, prev: 0 }, signups: { n: 0, prev: 0 }, rate: { n: null, prev: null } });
    expect(JSON.stringify(sources)).not.toMatch(/tiny\.example/); // 5 미만 사이트의 이름은 나가지 않는다
  });

  it('a 7-day window only sees its own days', async () => {
    const f = await fn.funnel(an.periodOf(7, new Date('2001-03-31T12:00:00Z'))); // 03-25 ~ 03-31, 앞 03-18 ~ 03-24
    expect(step(f, 'landing')).toMatchObject({ n: 1, prev: 0 });
    expect(step(f, 'signups')).toMatchObject({ n: 0, prev: 0, rate: { n: 0, prev: null } });
    expect(step(f, 'firstWork')).toMatchObject({ n: 0, prev: 0, rate: { n: null, prev: null } }); // a의 03-20은 첫 공개가 아니다
    expect(step(f, 'shared')).toMatchObject({ n: 0, prev: 2 });
  });

  it('an empty period is all zeros with no rates, never NaN', async () => {
    const f = await fn.funnel(an.periodOf(90, new Date('1990-06-01T00:00:00Z')));
    expect(f.empty).toBe(true);
    expect(f.steps.map((s) => [s.n, s.prev])).toEqual([[0, 0], [0, 0], [0, 0], [0, 0]]);
    expect(f.steps.slice(1).map((s) => s.rate)).toEqual([{ n: null, prev: null }, { n: null, prev: null }, { n: null, prev: null }]);
    expect(f.sources).toMatchObject({ rows: [], other: null });
    expect(JSON.stringify(f)).not.toMatch(/NaN|Infinity/);
    expect(fn.rate(0, 0)).toBeNull(); expect(fn.rate(1, 3)).toBe(33.3);
  });

  it('is staff only: members and signed-out people get the same 404', async () => {
    expect(await load(null)).toEqual({ notFound: true });
    expect(await load(who.member)).toEqual({ notFound: true });
    expect(await load(who.a, { days: '7' })).toEqual({ notFound: true });
    const r = await load(who.staff);
    expect(r.data.period.days).toBe(30);
    expect((await load(who.staff, { days: '90' })).data.period.days).toBe(90);
    expect((await load(who.staff, { days: '13' })).data.period.days).toBe(30); // 고를 수 있는 것만
  });

  it('the loader counts today’s events and gives back only totals — no accounts, emails or visitor keys', async () => {
    const before = (await load(who.staff, { days: '7' })).data;
    const today = new Date().toISOString().slice(0, 10);
    await put([{ day: today, source: 'instagram.com' }, { kind: 'signup_completed', ownerId: who.member.id, visitor: null, day: today }]);
    const after = (await load(who.staff, { days: '7' })).data;
    const n = (d: typeof after, k: string) => d.steps.find((s: { key: string }) => s.key === k).n;
    expect(n(after, 'landing') - n(before, 'landing')).toBe(1);
    expect(n(after, 'signups') - n(before, 'signups')).toBe(1);
    expect(after.period).toMatchObject({ days: 7, to: today });
    const json = JSON.stringify(after);
    for (const w of Object.values(who)) { expect(json).not.toContain(w.id); expect(json).not.toContain(w.email); }
    expect(json).not.toMatch(new RegExp(`fun${stamp}-`));
    await db.delete(t.analyticsEvents).where(o.and(o.eq(t.analyticsEvents.day, today), o.like(t.analyticsEvents.visitor, `fun${stamp}-%`)));
    await db.delete(t.analyticsEvents).where(o.and(o.eq(t.analyticsEvents.kind, 'signup_completed'), o.eq(t.analyticsEvents.ownerId, who.member.id)));
  });

  it('reads through the (kind, day) and (owner_id, day, kind) indexes', async () => {
    // 테스트 DB는 작아서 그냥 두면 순서대로 읽는다 — 이 트랜잭션에서만 끄고, 쓸 수 있는 인덱스가 있는지 본다
    await db.transaction(async (tx) => {
      await tx.execute(o.sql`set local enable_seqscan = off`);
      const plan = async (q: ReturnType<typeof o.sql>) => ((await tx.execute(o.sql`explain ${q}`)) as unknown as { 'QUERY PLAN': string }[]).map((r) => r['QUERY PLAN']).join('\n');
      expect(await plan(o.sql`select count(*) from analytics_events e where e.kind in ('landing_view', 'signup_completed', 'share_clicked') and e.day >= '2001-01-31' and e.day <= '2001-03-31'`)).toMatch(/analytics_events_kind_day_idx/);
      expect(await plan(o.sql`select 1 from analytics_events x where x.owner_id = ${who.a.id} and x.day < '2001-03-06' and x.kind = 'work_published'`)).toMatch(/analytics_events_(owner_day|kind_day)_idx/); // 어느 쪽이든 인덱스 (작은 DB는 kind_day를 고르기도 한다)
    });
  });
});
