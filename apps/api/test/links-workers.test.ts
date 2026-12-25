// 링크 읽기 — Workers 구현 (fetch + DNS-over-HTTPS 검사). Node의 DNS 고정은 못 쓰므로: 접속 전에 A · AAAA를 모두 확인하고, 리다이렉트는 손으로 따라가며 매번 다시 확인한다
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('#platform/links-fetch', async () => await import('../src/platform/links-fetch.workers'));

type Answer = Record<string, { A?: string[]; AAAA?: string[] }>;
describe('links on Workers (fetch + DoH)', () => {
  let links: typeof import('../src/lib/links'); let w: typeof import('../src/platform/links-fetch.workers');
  let dns: Answer; let pages: Record<string, () => Response>; let calls: { url: string; init?: RequestInit }[];
  beforeEach(async () => {
    links = await import('../src/lib/links'); w = await import('../src/platform/links-fetch.workers');
    expect(links.isPrivateAddress).toBe(w.isPrivateAddress); // 정말 Workers 구현이 꽂혔는지
    calls = []; dns = {}; pages = {};
    w.linkTesting.resolve = null;
    w.linkTesting.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const u = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url); calls.push({ url: u.href, init });
      if (u.hostname === 'cloudflare-dns.com') {
        const name = u.searchParams.get('name')!, type = u.searchParams.get('type') as 'A' | 'AAAA';
        const data = dns[name]?.[type] ?? [];
        return Response.json({ Status: 0, Answer: [{ name, type: 5, data: 'alias.example.' }, ...data.map((d) => ({ name, type: type === 'A' ? 1 : 28, data: d }))] });
      }
      const make = pages[u.href]; if (!make) return new Response('nope', { status: 404 });
      return make();
    }) as typeof fetch;
  });
  const html = (title: string) => () => new Response(`<html><head><title>${title}</title></head></html>`, { status: 200, headers: { 'content-type': 'text/html' } });
  const redirect = (to: string) => () => new Response(null, { status: 302, headers: { location: to } });

  it('reads a public page, asking DNS for both A and AAAA first, without letting fetch follow redirects', async () => {
    dns['blog.example.com'] = { A: ['93.184.216.34'], AAAA: ['2606:2800:220:1::1'] }; pages['https://blog.example.com/a'] = html('Hello');
    const r = await links.checkLink('https://blog.example.com/a');
    expect(r).toMatchObject({ ok: true, title: 'Hello' });
    const dohTypes = calls.filter((c) => c.url.includes('cloudflare-dns.com')).map((c) => new URL(c.url).searchParams.get('type')).sort();
    expect(dohTypes).toEqual(['A', 'AAAA']);
    expect(calls.find((c) => c.url === 'https://blog.example.com/a')!.init!.redirect).toBe('manual');
  });

  it('refuses a name that resolves to a private address — even if only one of its addresses is private', async () => {
    dns['internal.example.com'] = { A: ['10.0.0.5'] }; pages['https://internal.example.com/'] = html('secret');
    expect(await links.checkLink('https://internal.example.com/')).toEqual({ ok: false, error: links.BLOCKED });
    dns['mixed.example.com'] = { A: ['93.184.216.34'], AAAA: ['::1'] }; pages['https://mixed.example.com/'] = html('x');
    expect(await links.checkLink('https://mixed.example.com/')).toEqual({ ok: false, error: links.BLOCKED });
    dns['meta.example.com'] = { A: ['169.254.169.254'] };
    expect(await links.checkLink('https://meta.example.com/')).toEqual({ ok: false, error: links.BLOCKED });
    expect(calls.some((c) => c.url.startsWith('https://internal.example.com'))).toBe(false); // 접속하지 않았다
  });

  it('checks IP-literal addresses directly, with no DNS lookup', async () => {
    expect(await links.checkLink('http://169.254.169.254/latest/meta-data')).toEqual({ ok: false, error: links.BLOCKED });
    expect(await links.checkLink('http://[::ffff:127.0.0.1]/')).toEqual({ ok: false, error: links.BLOCKED });
    expect(calls).toHaveLength(0);
  });

  it('re-checks every redirect hop: a public page that redirects to a private address is refused', async () => {
    dns['a.example.com'] = { A: ['93.184.216.34'] }; dns['evil.example.com'] = { A: ['127.0.0.1'] };
    pages['https://a.example.com/go'] = redirect('https://evil.example.com/x'); pages['https://evil.example.com/x'] = html('secret');
    expect(await links.checkLink('https://a.example.com/go')).toEqual({ ok: false, error: links.BLOCKED });
    pages['https://a.example.com/ip'] = redirect('http://10.0.0.1/admin');
    expect(await links.checkLink('https://a.example.com/ip')).toEqual({ ok: false, error: links.BLOCKED });
    expect(calls.some((c) => c.url.startsWith('https://evil.example.com'))).toBe(false);
  });

  it('follows a redirect to another public site, up to the limit', async () => {
    dns['a.example.com'] = { A: ['93.184.216.34'] }; dns['b.example.com'] = { A: ['93.184.216.35'] };
    pages['https://a.example.com/go'] = redirect('https://b.example.com/landing'); pages['https://b.example.com/landing'] = html('Landed');
    expect(await links.checkLink('https://a.example.com/go')).toMatchObject({ ok: true, title: 'Landed' });
    pages['https://a.example.com/loop'] = redirect('https://a.example.com/loop');
    await expect(links.safeFetch('https://a.example.com/loop', { accept: /html/ })).rejects.toThrow(/redirects too many/);
  });

  it('only the usual web ports, only http(s), no passwords in the address', async () => {
    dns['a.example.com'] = { A: ['93.184.216.34'] };
    expect(await links.checkLink('https://a.example.com:8443/')).toMatchObject({ ok: false });
    await expect(links.safeFetch('ftp://a.example.com/', { accept: /./ })).rejects.toBeInstanceOf(links.BlockedLinkError);
    await expect(links.safeFetch('https://u:p@a.example.com/', { accept: /./ })).rejects.toBeInstanceOf(links.BlockedLinkError);
  });

  it('caps the body size and rejects non-pages; an unknown name reads as “can’t find this site”', async () => {
    dns['big.example.com'] = { A: ['93.184.216.34'] };
    pages['https://big.example.com/'] = () => new Response('<title>Big</title>' + 'x'.repeat(2_000_000), { headers: { 'content-type': 'text/html' } });
    const r = await links.safeFetch('https://big.example.com/', { accept: /html/, maxBytes: 1000 });
    expect(r.body.length).toBe(1000);
    pages['https://big.example.com/img'] = () => new Response('GIF', { headers: { 'content-type': 'image/gif' } });
    await expect(links.safeFetch('https://big.example.com/img', { accept: /html/ })).rejects.toThrow(/isn’t a web page/);
    await expect(links.safeFetch('https://nowhere.example.com/', { accept: /html/ })).rejects.toThrow(/couldn’t find this site/);
  });
});
