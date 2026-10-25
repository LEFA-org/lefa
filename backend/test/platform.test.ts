import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { ModulesContainer } from '@nestjs/core';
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
    const raw = (contentType: string, payload: string) => app.inject({ method: 'POST', url: '/api/v1/auth/login', headers: { origin: ORIGIN, 'content-type': contentType }, payload });
    const shape = (r: { statusCode: number; json: () => any }) => [r.statusCode, Object.keys(r.json()), Object.keys(r.json().error).sort()];
    expect(shape(await raw('application/json', '{nope'))).toEqual([400, ['error'], ['code', 'message']]);
    expect(shape(await raw('application/x-www-form-urlencoded', 'email=a'))).toEqual([415, ['error'], ['code', 'message']]);
    expect(shape(await raw('application/json', JSON.stringify({ x: 'a'.repeat(1_100_000) })))).toEqual([413, ['error'], ['code', 'message']]);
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

  it('every /admin route rejects guests (401) and non-staff users (403)', async () => {
    const routes: Array<{ method: string; url: string }> = [];
    for (const mod of app.get(ModulesContainer).values()) {
      for (const { metatype } of mod.controllers.values()) {
        if (!metatype) continue;
        const base = String(Reflect.getMetadata(PATH_METADATA, metatype) ?? '');
        for (const key of Object.getOwnPropertyNames(metatype.prototype)) {
          const fn = metatype.prototype[key];
          const path = Reflect.getMetadata(PATH_METADATA, fn);
          if (key === 'constructor' || path === undefined) continue;
          const full = [base, String(path)].filter(Boolean).join('/').replace(/\/+/g, '/').replace(/^\//, '');
          if (!full.startsWith('admin')) continue;
          const method = RequestMethod[Reflect.getMetadata(METHOD_METADATA, fn) as number]!;
          routes.push({ method, url: `/api/v1/${full.replace(/:\w+/g, '00000000-0000-4000-8000-000000000000')}` });
        }
      }
    }
    expect(routes.length).toBeGreaterThan(20);
    const user = await signup(app);
    for (const r of routes) {
      const body = r.method === 'GET' ? undefined : {};
      expect([r, (await guest(app).req(r.method, r.url, body)).statusCode]).toEqual([r, 401]);
      expect([r, (await user.req(r.method, r.url, body)).statusCode]).toEqual([r, 403]);
    }
  });
});
