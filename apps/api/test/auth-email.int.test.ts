// 메일 확인 링크 · 로그인 실패 제한 · 메일 본문은 서버 로그에 남기지 않기 (lefa_test DB)
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('email confirmation and login limits', () => {
  let a: typeof import('../src/lib/auth-email'); let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let dir = '';
  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'lefa-mail-')); process.env.STORAGE_DIR = dir;
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); a = await import('../src/lib/auth-email');
  });
  const lastLink = () => /verify-email\/([\w-]+)/.exec(readFileSync(join(dir, 'outbox.log'), 'utf8').trim().split('\n').pop()!)![1]!;

  it('confirms an email once from the emailed link, and keeps the link out of the server log', async () => {
    const [u] = await db.insert(t.users).values({ email: `verify-${Date.now()}@t.local`, passwordHash: 'x' }).returning();
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    await a.sendVerification(u!.id, u!.email);
    expect(log.mock.calls.flat().join(' ')).not.toContain('verify-email/'); // 토큰이 있는 본문은 로그에 없다
    log.mockRestore();
    const token = lastLink();
    expect(await a.verifyEmail(token)).toBe('verified');
    expect((await db.select().from(t.users).where(o.eq(t.users.id, u!.id)))[0]!.emailVerifiedAt).not.toBeNull();
    expect(await a.verifyEmail(token)).toBe('expired'); // 한 번만
    expect(await a.verifyEmail('not-a-token')).toBe('expired');
  });

  it('refuses an expired link', async () => {
    const [u] = await db.insert(t.users).values({ email: `late-${Date.now()}@t.local`, passwordHash: 'x' }).returning();
    await a.sendVerification(u!.id, u!.email);
    const token = lastLink();
    await db.update(t.emailVerifications).set({ expiresAt: new Date(Date.now() - 1000) }).where(o.eq(t.emailVerifications.userId, u!.id));
    expect(await a.verifyEmail(token)).toBe('expired');
    expect((await db.select().from(t.users).where(o.eq(t.users.id, u!.id)))[0]!.emailVerifiedAt).toBeNull();
  });

  it('locks an email after 5 failed logins in 15 minutes, and a success clears it', async () => {
    const email = `guess-${Date.now()}@t.local`;
    for (let i = 0; i < a.LOGIN_LIMIT.tries - 1; i++) await a.loginFailed(email);
    expect(await a.loginLocked(email)).toBe(false);
    await a.loginFailed(email);
    expect(await a.loginLocked(email)).toBe(true);
    expect(await a.loginLocked(`other-${email}`)).toBe(false);
    // 15분이 지난 실패는 세지 않는다
    await db.update(t.authFailures).set({ createdAt: new Date(Date.now() - 16 * 60_000) }).where(o.eq(t.authFailures.email, email));
    expect(await a.loginLocked(email)).toBe(false);
    await a.loginFailed(email); await a.loginSucceeded(email);
    expect(await db.select().from(t.authFailures).where(o.eq(t.authFailures.email, email))).toHaveLength(0);
  });
});
