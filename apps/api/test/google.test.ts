// Google 로그인: 토큰 교환 · 사용자 정보(가짜 fetch)와 계정 잇기(lefa_test DB)
import { beforeAll, describe, expect, it } from 'vitest';
import { googleAuthUrl, googleProfile } from '../src/lib/google';

const res = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('google oauth', () => {
  beforeAll(() => { process.env.GOOGLE_CLIENT_ID = 'cid'; process.env.GOOGLE_CLIENT_SECRET = 'secret'; });

  it('builds the consent URL', () => {
    const u = new URL(googleAuthUrl('http://localhost:3000/api/auth/google/callback', 'st'));
    expect(u.origin).toBe('https://accounts.google.com');
    expect(u.searchParams.get('client_id')).toBe('cid');
    expect(u.searchParams.get('state')).toBe('st');
    expect(u.searchParams.get('scope')).toBe('openid email profile');
  });

  it('exchanges the code and reads the profile', async () => {
    const calls: [string, RequestInit | undefined][] = [];
    const f = (async (url: string, init?: RequestInit) => {
      calls.push([url, init]);
      return url.includes('/token') ? res({ access_token: 'at' }) : res({ sub: '123', email: 'Fox@Example.com', email_verified: true, name: 'Fox' });
    }) as typeof fetch;
    const g = await googleProfile('code1', 'http://x/cb', f);
    expect(g).toEqual({ sub: '123', email: 'fox@example.com', emailVerified: true, name: 'Fox' });
    const body = new URLSearchParams(calls[0]![1]!.body as URLSearchParams);
    expect(body.get('code')).toBe('code1');
    expect(body.get('client_secret')).toBe('secret');
    expect(body.get('grant_type')).toBe('authorization_code');
    expect((calls[1]![1]!.headers as Record<string, string>).authorization).toBe('Bearer at');
  });

  it('fails when Google refuses the code', async () => {
    const f = (async () => res({ error: 'invalid_grant' }, 400)) as unknown as typeof fetch;
    await expect(googleProfile('bad', 'http://x/cb', f)).rejects.toThrow(/token 400/);
  });
});

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('google account linking', () => {
  let g: typeof import('../src/lib/google'); let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db');
  const stamp = Date.now();
  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); g = await import('../src/lib/google');
  });

  it('links a verified email to an existing confirmed account, then finds it by sub', async () => {
    const { eq } = await import('drizzle-orm');
    const [u] = await db.insert(t.users).values({ email: `g-${stamp}@t.local`, passwordHash: 'x', emailVerifiedAt: new Date() }).returning();
    const id = await g.googleUser({ sub: `sub-${stamp}`, email: `g-${stamp}@t.local`, emailVerified: true, name: 'G' });
    expect(id).toBe(u!.id);
    expect((await db.select().from(t.users).where(eq(t.users.id, id)))[0]!.googleSub).toBe(`sub-${stamp}`);
    expect(await g.googleUser({ sub: `sub-${stamp}`, email: 'changed@t.local', emailVerified: true, name: 'G' })).toBe(u!.id);
  });

  it('creates a new account with a profile and no usable password', async () => {
    const { eq } = await import('drizzle-orm');
    const id = await g.googleUser({ sub: `new-${stamp}`, email: `new-${stamp}@t.local`, emailVerified: true, name: 'New Person' });
    const [u] = await db.select().from(t.users).where(eq(t.users.id, id));
    const [p] = await db.select().from(t.profiles).where(eq(t.profiles.userId, id));
    expect(u!.passwordHash.startsWith('google$')).toBe(true);
    expect(p!.displayName).toBe('New Person');
  });

  it('takes back an unconfirmed account someone registered with your email: its password and sessions stop working', async () => {
    const { eq } = await import('drizzle-orm');
    const [squat] = await db.insert(t.users).values({ email: `squat-${stamp}@t.local`, passwordHash: 'scrypt$attacker' }).returning();
    await db.insert(t.sessions).values({ id: `sess-${stamp}`, userId: squat!.id, expiresAt: new Date(Date.now() + 3600_000) });
    const id = await g.googleUser({ sub: `owner-${stamp}`, email: `squat-${stamp}@t.local`, emailVerified: true, name: 'Owner' });
    expect(id).toBe(squat!.id);
    const [u] = await db.select().from(t.users).where(eq(t.users.id, id));
    expect(u!.passwordHash.startsWith('google$')).toBe(true);
    expect(u!.emailVerifiedAt).not.toBeNull();
    expect(u!.googleSub).toBe(`owner-${stamp}`);
    expect(await db.select().from(t.sessions).where(eq(t.sessions.userId, id))).toHaveLength(0);
  });

  it('won’t attach an unverified email to someone else’s account', async () => {
    await db.insert(t.users).values({ email: `taken-${stamp}@t.local`, passwordHash: 'x' });
    await expect(g.googleUser({ sub: `x-${stamp}`, email: `taken-${stamp}@t.local`, emailVerified: false, name: 'X' })).rejects.toThrow(/not verified/);
  });
});
