// R12: 비공개 · 삭제로 막힌 화면 응답은 색인하지 말고 저장하지도 말라고 머리로 알린다 (운영의 두 웹 진입점 — server.mjs · Workers — 이 같은 규칙을 쓴다)
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { withSecurityHeaders } from '../../web/workers/security-headers';

const through = (status: number, headers: Record<string, string> = {}) => withSecurityHeaders(new Response(null, { status, headers })).headers;

describe('a refused screen is not indexed and not stored', () => {
  it.each([401, 403, 404, 410])('%i gets noindex and no-store', (status) => {
    const h = through(status);
    expect(h.get('x-robots-tag')).toBe('noindex');
    expect(h.get('cache-control')).toBe('no-store');
  });
  it('a screen that opens keeps its own rules: nothing is added', () => {
    for (const status of [200, 302, 304, 500]) {
      const h = through(status);
      expect(h.get('x-robots-tag'), `${status}`).toBeNull();
      expect(h.get('cache-control'), `${status}`).toBeNull();
    }
  });
  it('what the API already decided stays', () => {
    const h = through(404, { 'x-robots-tag': 'noindex, nofollow', 'cache-control': 'public, max-age=600' });
    expect(h.get('x-robots-tag')).toBe('noindex, nofollow');
    expect(h.get('cache-control')).toBe('public, max-age=600');
  });
  it('the Node web server applies the same rule', () => {
    expect(readFileSync(resolve(__dirname, '../../web/server.mjs'), 'utf8')).toContain('deniedHeaders(res.status)');
  });
});
