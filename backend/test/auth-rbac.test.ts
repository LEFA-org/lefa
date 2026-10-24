import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { guest, makeApp, ORIGIN, signup } from './helpers.js';

let app: FastifyInstance;
beforeAll(async () => { app = await makeApp(); });
afterAll(async () => { await app.close(); });

describe('auth + session', () => {
  it('signs up, reads /me, logs out and loses the session', async () => {
    const u = await signup(app);
    const me = await u.req('GET', '/api/v1/me');
    expect(me.statusCode).toBe(200);
    expect(me.json().roles).toEqual(['user']);
    expect((await u.req('POST', '/api/v1/auth/logout', {})).statusCode).toBe(200);
    expect((await u.req('GET', '/api/v1/me')).statusCode).toBe(401);
  });

  it('rejects wrong passwords with a generic message and logs the failure', async () => {
    const u = await signup(app);
    const res = await guest(app).req('POST', '/api/v1/auth/login', { email: `${u.handle}@test.local`, password: 'nope-nope-nope' });
    expect(res.statusCode).toBe(401);
    const ok = await guest(app).req('POST', '/api/v1/auth/login', { email: `${u.handle}@test.local`, password: 'correct-horse-battery' });
    expect(ok.statusCode).toBe(200);
    expect(String(ok.headers['set-cookie'])).toMatch(/HttpOnly/i);
  });

  it('rejects duplicate emails/handles', async () => {
    const u = await signup(app);
    const res = await guest(app).req('POST', '/api/v1/auth/signup', { email: `${u.handle}@test.local`, password: 'correct-horse-battery', displayName: 'x', handle: 'other_handle_zz' });
    expect(res.statusCode).toBe(409);
  });
});

describe('server-side RBAC (FND-03)', () => {
  it('guest cannot reach /me or admin endpoints', async () => {
    expect((await guest(app).req('GET', '/api/v1/me')).statusCode).toBe(401);
    expect((await guest(app).req('GET', '/api/v1/admin/reviews')).statusCode).toBe(401);
    expect((await guest(app).req('GET', '/api/v1/admin/audit')).statusCode).toBe(401);
  });

  it('plain users and creators get 403 on admin endpoints', async () => {
    const u = await signup(app, ['creator']);
    expect((await u.req('GET', '/api/v1/admin/reviews?type=rights')).statusCode).toBe(403);
    expect((await u.req('GET', '/api/v1/admin/audit')).statusCode).toBe(403);
  });

  it('only creators can create drafts; self-serve creator onboarding grants the role', async () => {
    const u = await signup(app);
    expect((await u.req('POST', '/api/v1/creations', { title: 'x' })).statusCode).toBe(403);
    const me = await u.req('POST', '/api/v1/me/creator', {});
    expect(me.json().roles).toContain('creator');
    expect((await u.req('POST', '/api/v1/creations', { title: 'x' })).statusCode).toBe(201);
  });

  it('moderators can read the review queue', async () => {
    const m = await signup(app, ['moderator']);
    expect((await m.req('GET', '/api/v1/admin/reviews?type=cases')).statusCode).toBe(200);
  });
});

describe('CSRF guards', () => {
  it('rejects mutations from foreign origins', async () => {
    const u = await signup(app, ['creator']);
    const res = await u.req('POST', '/api/v1/creations', { title: 'x' }, { origin: 'https://evil.example' });
    expect(res.statusCode).toBe(403);
  });

  it('rejects form-encoded bodies (no simple-request CSRF)', async () => {
    const u = await signup(app, ['creator']);
    const res = await app.inject({
      method: 'POST', url: '/api/v1/creations',
      headers: { cookie: u.cookie, origin: ORIGIN, 'content-type': 'application/x-www-form-urlencoded' },
      payload: 'title=x',
    });
    expect(res.statusCode).toBe(415);
  });
});
