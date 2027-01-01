// 보안 점검 조치: 요청한 사람의 IP는 우리 쪽 프록시가 정한 값만 믿고(X-Forwarded-For 첫 값은 믿지 않는다),
// RPC · 화면 데이터 입력은 모양부터 확인하고, 가입 응답으로 가입된 메일을 알 수 없게 한다
import { describe, expect, it } from 'vitest';
import { clientIp, withClientIp } from '../../web/client-ip.mjs';
import { securityHeaders } from '../../web/security-headers.mjs';

const H = (o: Record<string, string>) => new Headers(o);

describe('clientIp: who is asking', () => {
  it('trusts only the socket when nothing local sits in front: every IP header is ignored', () => {
    expect(clientIp('203.0.113.5', H({ 'x-forwarded-for': '1.1.1.1', 'cf-connecting-ip': '2.2.2.2', 'x-real-ip': '3.3.3.3' }))).toBe('203.0.113.5');
    expect(clientIp('::ffff:203.0.113.5', H({ 'x-forwarded-for': '1.1.1.1' }))).toBe('203.0.113.5');
  });
  it('behind the local proxy, uses the address Cloudflare wrote, not what the visitor sent', () => {
    expect(clientIp('127.0.0.1', H({ 'cf-connecting-ip': '198.51.100.7', 'x-forwarded-for': '1.1.1.1, 198.51.100.7' }))).toBe('198.51.100.7');
    expect(clientIp('::1', H({ 'cf-connecting-ip': '2001:db8::7' }))).toBe('2001:db8::7');
    expect(clientIp('::ffff:127.0.0.1', H({ 'cf-connecting-ip': '198.51.100.7' }))).toBe('198.51.100.7');
  });
  it('without Cloudflare\'s header takes the LAST hop (our proxy appended it), never the first (the visitor can write that)', () => {
    expect(clientIp('127.0.0.1', H({ 'x-forwarded-for': '9.9.9.9, 8.8.8.8, 198.51.100.7' }))).toBe('198.51.100.7');
    expect(clientIp('127.0.0.1', H({ 'x-forwarded-for': '198.51.100.7' }))).toBe('198.51.100.7');
  });
  it('ignores values that are not IP addresses', () => {
    expect(clientIp('127.0.0.1', H({ 'cf-connecting-ip': 'not-an-ip', 'x-forwarded-for': '1.1.1.1, <script>' }))).toBe('127.0.0.1');
    expect(clientIp(undefined, H({ 'x-forwarded-for': '1.1.1.1' }))).toBe('unknown');
  });
  it('withClientIp leaves exactly one x-forwarded-for and drops the other IP headers', () => {
    const out = withClientIp('127.0.0.1', H({ 'cf-connecting-ip': '198.51.100.7', 'x-forwarded-for': '1.1.1.1, 198.51.100.7', 'x-real-ip': '3.3.3.3', forwarded: 'for=4.4.4.4', 'user-agent': 'x' }));
    expect(out.get('x-forwarded-for')).toBe('198.51.100.7');
    for (const h of ['x-real-ip', 'forwarded', 'true-client-ip', 'cf-connecting-ip']) expect(out.has(h)).toBe(false);
    expect(out.get('user-agent')).toBe('x');
  });
});

describe('securityHeaders', () => {
  it('sets the production set; the dev set has no HSTS and allows the dev server', () => {
    const p = securityHeaders();
    expect(p['x-content-type-options']).toBe('nosniff');
    expect(p['x-frame-options']).toBe('SAMEORIGIN');
    expect(p['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(p['strict-transport-security']).toMatch(/max-age=\d+/);
    expect(p['permissions-policy']).toContain('camera=()');
    const csp = p['content-security-policy']!;
    for (const d of ["default-src 'self'", "object-src 'none'", "base-uri 'self'", "frame-ancestors 'self'", 'upgrade-insecure-requests', "frame-src 'self' https://www.youtube-nocookie.com https://player.vimeo.com"]) expect(csp).toContain(d);
    expect(csp).not.toContain("'unsafe-eval'");
    const d = securityHeaders({ dev: true });
    expect(d['strict-transport-security']).toBeUndefined();
    expect(d['content-security-policy']).toContain("'unsafe-eval'");
  });
});

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('input shape (RPC and screen data)', () => {
  const rpc = async (mod: string, fn: string, body: string, headers: Record<string, string> = { 'x-lefa-rpc': '1' }) => {
    const { default: app } = await import('../src/server');
    return app.request(`http://lefa.local/api/rpc/${mod}/${fn}`, { method: 'POST', body, headers: { 'content-type': 'application/json', ...headers } });
  };
  const enc = async (v: unknown) => (await import('../src/wire')).encode(v as never);

  it('refuses a call without the RPC header, odd names, a body that is not an argument list, and too many arguments', async () => {
    expect((await rpc('auth', 'login', await enc([]), {})).status).toBe(403);
    for (const [m, f] of [['__proto__', 'login'], ['auth', '__proto__'], ['auth', 'constructor'], ['no such', 'x'], ['AUTH', 'login'], ['auth', 'a-b']]) expect((await rpc(m!, f!, await enc([]))).status, `${m}/${f}`).toBe(404);
    expect((await rpc('auth', 'logout', await enc({ not: 'a list' }))).status).toBe(400);
    expect((await rpc('auth', 'logout', 'this is not json')).status).toBe(400);
    expect((await rpc('auth', 'logout', await enc(Array.from({ length: 17 }, (_, i) => i)))).status).toBe(400);
    expect((await rpc('auth', 'logout', await enc(Array.from({ length: 16 }, (_, i) => i)))).status).toBe(200); // 한도 안이면 지나간다
  });

  it('answers 400, not a crash, when the screen-data parameters are not a JSON object of strings', async () => {
    const { default: app } = await import('../src/server');
    for (const p of ['{', '[]', '"x"', 'null', '{"a":{"b":1}}', '{"a":5}']) expect((await app.request(`http://lefa.local/api/load/explore?__p=${encodeURIComponent(p)}`)).status, p).toBe(400);
    expect((await app.request('http://lefa.local/api/load/explore?__p=%7B%7D')).status).toBe(200);
  });

  it('answers the same for a sign-up with a taken email as for any refusal that does not name the account', async () => {
    const { default: app } = await import('../src/server');
    const email = `sec-dup-${Date.now()}@t.local`;
    const { db } = await import('../src/lib/db'); const t = await import('@lefa/db');
    await db.insert(t.users).values({ email, passwordHash: 'x' });
    const form = new FormData(); form.set('name', 'Dup'); form.set('email', email); form.set('password', 'abcdefg1'); form.set('age', 'on'); form.set('agree', 'on');
    const wire = await import('../src/wire');
    const body = new FormData(); body.set('__args', wire.encode([undefined, { __form: 0 }] as never)); for (const [k, v] of form) body.append(`__0:${k}`, v);
    const res = await app.request('http://lefa.local/api/rpc/auth/signup', { method: 'POST', body, headers: { 'x-lefa-rpc': '1', 'x-forwarded-for': `198.51.100.${Math.floor(Math.random() * 200) + 1}` } });
    const out = wire.decode<{ data?: { error?: string; signin?: boolean } }>(await res.text());
    expect(out.data?.error).toBeTruthy();
    expect(out.data?.error).not.toMatch(/already exists|taken|registered/i);
    expect(out.data?.error).toContain('log in or reset your password');
    expect(out.data?.signin).toBe(true); // 화면이 로그인 · 재설정 링크를 붙인다
  });
});
