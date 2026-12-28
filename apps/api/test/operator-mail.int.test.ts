// 신고 · 문의가 들어오면 운영자에게 메일 (lib/operator-mail): 주소가 있을 때만, 종류와 /ops 링크만, 반복 접수는 한도 안에서 (lefa_test DB)
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('mail to the operator', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db');
  let wire: typeof import('../src/wire'); let outbox: typeof import('../src/lib/outbox'); let limits: typeof import('../src/lib/limits'); let mail: typeof import('../src/lib/operator-mail');
  const stamp = Date.now();
  const sent: { to: string; subject: string; text: string }[] = [];
  let fail = false;
  type Who = { id: string; cookie: string };
  const who: Record<'ana' | 'ben' | 'maker' | 'staff', Who> = {} as never;
  const projects: string[] = [];

  const rpc = async (mod: string, fn: string, args: unknown[], as: Who) => {
    const r = await app.request(`http://lefa.local/api/rpc/${mod}/${fn}`, { method: 'POST', body: wire.encode(args), headers: { cookie: `lefa_session=${as.cookie}`, 'x-lefa-rpc': '1', 'content-type': 'application/json' } });
    return wire.decode<{ data?: any }>(await r.text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const report = (as: Who, n: number, note = 'private words about it') => rpc('settings', 'reportContent', ['project', projects[n], 'spam', note], as);
  /** 메일은 응답 뒤에 나간다 — 늘어날 때까지 기다리고, 늘지 않는 것을 볼 때는 잠깐 둔다 */
  const mails = async (n: number) => { await vi.waitFor(() => expect(sent.length).toBeGreaterThanOrEqual(n), { timeout: 3000 }); await quiet(); expect(sent).toHaveLength(n); };
  const quiet = () => new Promise((r) => setTimeout(r, 300));

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-opmail-'));
    t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); outbox = await import('../src/lib/outbox'); limits = await import('../src/lib/limits'); mail = await import('../src/lib/operator-mail');
    outbox.setMailTransport({ sendMail: async (m) => { if (fail) throw new Error('mail server is away'); sent.push(m); } });
    for (const name of ['ana', 'ben', 'maker', 'staff'] as const) {
      const [u] = await db.insert(t.users).values({ email: `opm-${name}-${stamp}@t.local`, passwordHash: 'x', role: name === 'staff' ? 'staff' : 'member' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `Opm ${name}`, handle: `opm-${name}-${stamp}` });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    for (let i = 0; i < 4; i++) {
      const [p] = await db.insert(t.projects).values({ ownerId: who.maker.id, title: `Opm ${i}`, slug: `opm-${i}-${stamp}`, status: 'published', permissions: t.DEFAULT_PERMISSIONS }).returning();
      projects.push(p!.id);
    }
  });
  beforeEach(async () => { await limits.resetLimits('opmail'); await limits.resetLimits('support'); sent.length = 0; fail = false; process.env.OPERATOR_EMAIL = 'ops@t.local'; process.env.APP_URL = 'https://lefa.test'; });
  afterAll(() => { delete process.env.OPERATOR_EMAIL; delete process.env.APP_URL; outbox.setMailTransport(null); });

  it('sends nothing and counts nothing without OPERATOR_EMAIL', async () => {
    delete process.env.OPERATOR_EMAIL;
    expect(await report(who.ana, 0)).toMatchObject({ ok: true });
    expect(await rpc('support', 'contactLefa', ['bug', 'Something broke when I saved'], who.ana)).toMatchObject({ ok: true });
    await quiet();
    expect(sent).toEqual([]);
    expect(await mail.mailOperator(who.ana.id, { type: 'support', topic: 'My account' })).toBe(false);
  });

  it('mails the kind and the /ops link for a report — not what was written or who sent it', async () => {
    expect(await report(who.ana, 1)).toMatchObject({ ok: true });
    await mails(1);
    expect(sent[0]).toMatchObject({ to: 'ops@t.local', subject: '[Lefa] New report', text: 'Kind: project · Spam or advertising\nhttps://lefa.test/ops/reports' });
  });

  it('keeps the mailbox quiet: one per kind per ten minutes, one per sender per hour, and none for reporting the same thing again', async () => {
    expect(await report(who.ben, 0)).toMatchObject({ ok: true });
    await mails(1);
    await report(who.ana, 2); await report(who.ben, 2); // 같은 종류는 10분 안에 다시 보내지 않는다
    await mails(1);
    await limits.resetLimits('opmail:kind'); // 10분이 지났다
    await report(who.ben, 3); // ben은 이번 시간에 이미 한 번 알렸다
    await mails(1);
    expect(await report(who.ben, 3, 'again')).toMatchObject({ ok: true }); // 열린 신고를 고친 것
    await limits.resetLimits('opmail');
    await report(who.ben, 3, 'once more');
    await quiet();
    expect(sent).toHaveLength(1);
  });

  it('stops after the daily limit', async () => {
    for (let i = 0; i < mail.OPERATOR_MAIL_LIMITS.perDay[0]; i++) await limits.rateLimited('opmail:day', ...mail.OPERATOR_MAIL_LIMITS.perDay);
    expect(await mail.mailOperator(who.ana.id, { type: 'support', topic: 'My account' })).toBe(false);
    expect(sent).toEqual([]);
    await limits.resetLimits('opmail:day');
    expect(await mail.mailOperator(who.ana.id, { type: 'support', topic: 'My account' })).toBe(true); // 막혔던 때 센 것은 돌려줬다
  });

  it('mails a new support request and the member’s follow-up, not the staff reply', async () => {
    const made = await rpc('support', 'contactLefa', ['account', 'I can’t change my password at all'], who.ana);
    await mails(1);
    expect(sent[0]).toMatchObject({ subject: '[Lefa] New support request', text: 'Kind: My account\nhttps://lefa.test/ops/support' });
    await limits.resetLimits('opmail');
    expect(await rpc('support', 'replySupport', [made.id, 'Try the reset link'], who.staff)).toMatchObject({ ok: true });
    await quiet();
    expect(sent).toHaveLength(1);
    expect(await rpc('support', 'replySupport', [made.id, 'That did not work either'], who.ana)).toMatchObject({ ok: true });
    await mails(2);
    expect(sent[1]!.subject).toBe('[Lefa] Reply on a support request');
    expect(sent.map((m) => m.text).join()).not.toMatch(/password at all|did not work/);
  });

  it('a mail that fails does not fail the report, and the next one is tried', async () => {
    fail = true;
    expect(await mail.mailOperator(who.ana.id, { type: 'report', target: 'post', reason: 'Spam or advertising' })).toBe(false);
    fail = false;
    expect(await mail.mailOperator(who.ana.id, { type: 'report', target: 'post', reason: 'Spam or advertising' })).toBe(true);
  });
});
