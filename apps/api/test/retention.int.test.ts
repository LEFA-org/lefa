// 보관 기간 정리 (lib/retention, lefa_test DB): 기간이 지난 것만 지우거나 알아볼 수 없게 바꾸고, 기간 안의 것 · 아직 처리 중인 것은 둔다
import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('retention sweep', () => {
  let db: typeof import('../src/lib/db')['db']; let o: typeof import('drizzle-orm'); let sweep: typeof import('../src/lib/retention')['sweepRetention'];
  let user = '';
  const DAY = 86_400_000; const ago = (d: number) => new Date(Date.now() - d * DAY).toISOString();
  const q = async <T = Record<string, unknown>>(s: ReturnType<typeof import('drizzle-orm')['sql']>) => (await db.execute(s)) as unknown as T[];
  const count = async (table: string, column: string, value: string) => Number((await q<{ n: number }>(o.sql`select count(*)::int as n from ${o.sql.identifier(table)} where ${o.sql.identifier(column)} = ${value}`))[0]!.n);

  beforeAll(async () => {
    ({ db } = await import('../src/lib/db')); o = await import('drizzle-orm'); ({ sweepRetention: sweep } = await import('../src/lib/retention'));
    [{ id: user }] = await q<{ id: string }>(o.sql`insert into users (email, password_hash) values (${`retention-${Date.now()}@t.local`}, 'x') returning id`) as [{ id: string }];
  });

  it('removes finished records past their period and keeps the rest', async () => {
    const mark = randomUUID();
    const support = (status: string, days: number) => db.execute(o.sql`insert into support_requests (user_id, topic, subject, status, updated_at) values (${user}, 'other', ${mark}, ${status}, ${ago(days)})`);
    await support('closed', 366); await support('closed', 364); await support('open', 366);
    const feedback = (status: string, days: number) => db.execute(o.sql`insert into feedbacks (user_id, type, category, title, description, status, updated_at) values (${user}, 'bug', 'other', ${mark}, 'd', ${status}, ${ago(days)})`);
    await feedback('done', 366); await feedback('deferred', 366); await feedback('declined', 364);
    const report = (status: string, days: number) => db.execute(o.sql`insert into reports (reporter_id, target_kind, target_id, reason, note, status, resolved_at, created_at) values (${user}, 'post', ${randomUUID()}, 'spam', ${mark}, ${status}, ${ago(days)}, ${ago(days)})`);
    await report('dismissed', 1096); await report('actioned', 1094); await report('open', 1096);
    const appeal = (status: string, days: number) => db.execute(o.sql`insert into appeals (user_id, target_kind, target_id, decision_at, body, status, decided_at, created_at) values (${user}, 'post', ${randomUUID()}, ${ago(days)}, ${mark}, ${status}, ${ago(days)}, ${ago(days)})`);
    await appeal('rejected', 1096); await appeal('accepted', 1094); await appeal('open', 1096);
    const audit = (days: number) => db.execute(o.sql`insert into audit_log (action, target_kind, target_id, created_at) values ('test.retention', 'user', ${mark}, ${ago(days)})`);
    await audit(1096); await audit(1094);

    await sweep();

    expect(await count('support_requests', 'subject', mark)).toBe(2);
    expect(await count('feedbacks', 'title', mark)).toBe(2);
    expect(await count('reports', 'note', mark)).toBe(2);
    expect(await count('appeals', 'body', mark)).toBe(2);
    expect(await count('audit_log', 'target_id', mark)).toBe(1);
  });

  it('rewrites old visitor values so the same visitor on one day still counts once', async () => {
    const owner = user; const old = ago(91).slice(0, 10); const recent = ago(89).slice(0, 10);
    const view = (day: string, visitor: string) => db.execute(o.sql`insert into page_views (target_kind, target_id, owner_id, day, visitor) values ('project', ${randomUUID()}, ${owner}, ${day}, ${visitor})`);
    // 'zz-'는 바꾼 값(16진수 해시)에 우연히 나올 수 없는 글자
    await view(old, 'zz-one'); await view(old, 'zz-one'); await view(old, 'zz-two'); await view(recent, 'ccc');
    const values = async (day: string) => (await q<{ visitor: string }>(o.sql`select visitor from page_views where owner_id = ${owner} and day = ${day} order by visitor`)).map((r) => r.visitor);

    await sweep();
    const after = await values(old);
    expect(after).toHaveLength(3);
    expect(after.every((v) => v.startsWith('x:') && !v.includes('zz-'))).toBe(true);
    expect(new Set(after).size).toBe(2);
    expect(await values(recent)).toEqual(['ccc']);

    await sweep();
    expect(await values(old)).toEqual(after);
  });

  it('removes closed-beta records only after the beta has been over for the period', async () => {
    const key = `retention-${randomUUID()}`;
    await db.execute(o.sql`insert into cbt_access (email_key, status) values (${key}, 'active')`);
    const ids: number[] = [];
    const log = async (from: string | null, to: string, days: number) => ids.push(Number((await q<{ id: number }>(o.sql`insert into service_phase_log (from_phase, to_phase, observed_at) values (${from}, ${to}, ${ago(days)}) returning id`))[0]!.id));
    try {
      await log(null, 'CBT', 200);
      await sweep(); expect(await count('cbt_access', 'email_key', key)).toBe(1);
      await log('CBT', 'OBT', 89);
      await sweep(); expect(await count('cbt_access', 'email_key', key)).toBe(1);
      await log('CBT', 'OBT', 91);
      await sweep(); expect(await count('cbt_access', 'email_key', key)).toBe(0);
    } finally {
      for (const id of ids) await db.execute(o.sql`delete from service_phase_log where id = ${id}`);
      await db.execute(o.sql`delete from cbt_access where email_key = ${key}`);
    }
  });
});
