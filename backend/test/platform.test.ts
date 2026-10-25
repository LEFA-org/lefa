import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { App } from '../src/app.js';
import { guest, makeApp, ORIGIN, signup } from './helpers.js';

// Cross-cutting HTTP behaviour that every route shares (Nest guards, filter, Fastify hooks).
let app: App;
beforeAll(async () => { app = await makeApp(); });
afterAll(async () => { await app.close(); });

describe('platform', () => {
  it('health check outside the API prefix', async () => {
    const r = await app.inject({ method: 'GET', url: '/healthz' });
    expect(r.json()).toEqual({ ok: true });
  });

  it('every response carries the security headers', async () => {
    const r = await guest(app).req('GET', '/api/v1/me');
    expect(r.statusCode).toBe(401);
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    expect(r.headers['referrer-policy']).toBe('same-origin');
    expect(r.headers['cache-control']).toBe('no-store');
  });

  it('errors keep the {error:{code,message}} shape — guards, validation, unknown routes, bad JSON', async () => {
    expect((await guest(app).req('GET', '/api/v1/me')).json()).toEqual({ error: { code: 'unauthorized', message: '로그인이 필요합니다.' } });
    const invalid = (await guest(app).req('POST', '/api/v1/auth/login', { email: 'nope' })).json();
    expect(invalid.error).toMatchObject({ code: 'bad_request', details: { email: expect.any(Array) } });
    expect((await guest(app).req('GET', '/api/v1/does-not-exist')).json().error.code).toBe('not_found');
    const bad = await app.inject({ method: 'POST', url: '/api/v1/auth/login', headers: { origin: ORIGIN, 'content-type': 'application/json' }, payload: '{nope' });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error).toBeDefined();
  });

  it('a cross-site origin cannot mutate with a cookie', async () => {
    const u = await signup(app);
    const r = await u.req('POST', '/api/v1/me/creator', {}, { origin: 'https://evil.example' });
    expect(r.statusCode).toBe(403);
  });

  it('rate limits are per route and per user', async () => {
    const codes: number[] = [];
    for (let i = 0; i < 22; i++) {
      codes.push((await guest(app).req('POST', '/api/v1/auth/login', { email: 'nobody@test.local', password: 'wrong-password' }, { 'x-forwarded-for': '10.9.9.9' })).statusCode);
    }
    expect(codes.slice(0, 20).every((c) => c === 401)).toBe(true);
    expect(codes.slice(20)).toEqual([429, 429]);
    // Another client is unaffected; unlimited routes stay unlimited.
    expect((await guest(app).req('POST', '/api/v1/auth/login', { email: 'nobody@test.local', password: 'wrong-password' }, { 'x-forwarded-for': '10.9.9.10' })).statusCode).toBe(401);
    const u = await signup(app);
    for (let i = 0; i < 25; i++) expect((await u.req('GET', '/api/v1/me')).statusCode).toBe(200);
  });
});
