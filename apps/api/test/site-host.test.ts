// 사이트 주소 (lib/site-host): 영상 엔딩의 "View on Lefa" 줄이 적는 호스트 — 운영은 APP_URL(공개 사이트 주소), APP_URL이 없을 때만 요청이 본 호스트 (개발 서버)
import { afterEach, describe, expect, it } from 'vitest';
import { shortAddress, siteHost, workAddress } from '../src/lib/site-host';

const saved = process.env.APP_URL;
afterEach(() => { if (saved === undefined) delete process.env.APP_URL; else process.env.APP_URL = saved; });

describe('site host (the address line printed into an exported video)', () => {
  it('uses APP_URL when it is set, whatever host the request came in on — so a video made through a dev or preview host still prints the public address', () => {
    process.env.APP_URL = 'https://lefa.pics';
    expect(siteHost(new Headers({ host: 'localhost:3930' }))).toBe('lefa.pics');
    expect(siteHost(new Headers({ 'x-forwarded-host': 'localhost:3930' }))).toBe('lefa.pics');
    expect(shortAddress(siteHost(new Headers({ host: '127.0.0.1:3110' })), 'abc123')).toBe('lefa.pics/r/abc123');
    expect(workAddress(siteHost(new Headers()), 'w1')).toBe('lefa.pics/projects/w1');
  });

  it('falls back to the request host only when APP_URL is empty (local development), and never throws', () => {
    delete process.env.APP_URL;
    expect(siteHost(new Headers({ 'x-forwarded-host': 'localhost:3930', host: '127.0.0.1:3110' }))).toBe('localhost:3930');
    expect(siteHost(new Headers({ host: '127.0.0.1:3110' }))).toBe('127.0.0.1:3110');
    expect(siteHost(new Headers())).toBe('localhost');
    process.env.APP_URL = 'not a url';
    expect(siteHost(new Headers())).toBe('lefa');
  });
});
