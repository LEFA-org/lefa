// 06-22 · 06-11: 링크 정규화 · 분류 · SSRF 막기 (내부 주소 · 리다이렉트 우회 · DNS rebinding · 포트 · 크기)
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BLOCKED, BlockedLinkError, checkLink, classify, isPrivateAddress, linkTesting, normalizeUrl, pageTitle, rebrickableTitle, safeFetch } from '../src/lib/links';

describe('normalizeUrl', () => {
  it.each([
    ['youtu.be/dQw4w9WgXcQ?si=abc', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'],
    ['https://m.youtube.com/watch?v=dQw4w9WgXcQ&feature=share&t=42s', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s'],
    ['https://www.youtube.com/shorts/dQw4w9WgXcQ', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'],
    ['https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'],
    ['instagram.com/p/C1a2b3d4/?igsh=xyz&utm_source=ig', 'https://www.instagram.com/p/C1a2b3d4/'],
    ['https://www.instagram.com/brickfox/reel/C9z/', 'https://www.instagram.com/reel/C9z/'],
    ['https://player.vimeo.com/video/76979871?h=1', 'https://vimeo.com/76979871'],
    ['https://Rebrickable.com/mocs/MOC-152341/brickfox/steampunk-elephant/#comments', 'https://www.rebrickable.com/mocs/MOC-152341/brickfox/steampunk-elephant'],
    ['https://blog.example.com/post/?utm_campaign=x&b=2&a=1', 'https://blog.example.com/post?a=1&b=2'],
  ])('%s → %s', (raw, want) => expect(normalizeUrl(raw)).toBe(want));

  it('refuses what isn’t a web link', () => {
    for (const raw of ['', 'hello world', 'javascript:alert(1)', 'file:///etc/passwd', 'ftp://x.com/a', 'https://user:pw@example.com/', 'http://localhost/', 'data:text/html,hi']) expect(normalizeUrl(raw), raw).toBeNull();
  });
});

describe('classify', () => {
  it('plays YouTube and Vimeo, links the rest', () => {
    expect(classify('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toMatchObject({ provider: 'url', embed: { kind: 'youtube', id: 'dQw4w9WgXcQ' }, site: 'YouTube' });
    expect(classify('https://vimeo.com/76979871')).toMatchObject({ embed: { kind: 'vimeo', id: '76979871' } });
    expect(classify('https://www.instagram.com/p/C1/')).toMatchObject({ provider: 'instagram', embed: null });
    expect(classify('https://www.rebrickable.com/mocs/MOC-1')).toMatchObject({ provider: 'rebrickable', embed: null });
    expect(classify('https://www.flickr.com/photos/x/1')).toMatchObject({ provider: 'flickr' });
    expect(classify('https://blog.example.com/a')).toMatchObject({ provider: 'url', embed: null, site: 'blog.example.com' });
  });
});

// Rebrickable: MOC 정보는 공식 API에 없고 페이지는 봇 확인으로 막혀 있다 — 페이지를 요청하지 않고 주소에서만 이름을 만든다
describe('rebrickable links', () => {
  it('makes a name from the address and never asks the site', async () => {
    expect(rebrickableTitle('https://rebrickable.com/mocs/MOC-79165/some-designer/my-castle-keep/')).toBe('My Castle Keep · MOC-79165');
    expect(rebrickableTitle('https://rebrickable.com/mocs/MOC-79165/')).toBe('MOC-79165');
    expect(rebrickableTitle('https://rebrickable.com/mocs/moc-79165')).toBe('MOC-79165');
    expect(rebrickableTitle('https://rebrickable.com/sets/75192-1/millennium-falcon/')).toBe('');
    const r = await checkLink('https://www.rebrickable.com/mocs/MOC-79165/designer/red-bridge/#parts');
    expect(r).toMatchObject({ ok: true, title: 'Red Bridge · MOC-79165', info: { provider: 'rebrickable', site: 'Rebrickable' } }); // 네트워크 없이도 돈다
  });
});

describe('isPrivateAddress', () => {
  it.each(['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.0.10', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255',
    '::1', '::', 'fc00::1', 'fd12:3456::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:10.0.0.1', '64:ff9b::a00:1', '2002:7f00:1::', 'not-an-ip'])('blocks %s', (ip) => expect(isPrivateAddress(ip)).toBe(true));
  it.each(['93.184.216.34', '8.8.8.8', '172.32.0.1', '2606:4700::6810:84e5'])('allows %s', (ip) => expect(isPrivateAddress(ip)).toBe(false));
});

describe('pageTitle', () => {
  it('prefers og:title, then <title>, and decodes entities', () => {
    expect(pageTitle('<head><title>Plain</title><meta property="og:title" content="Steampunk &amp; Gears"></head>')).toBe('Steampunk & Gears');
    expect(pageTitle('<meta content="Reversed &#39;order&#39;" property="og:title">')).toBe('Reversed \'order\'');
    expect(pageTitle('<title>\n  Building the  trunk joint \n</title>')).toBe('Building the trunk joint');
    expect(pageTitle('<p>no title</p>')).toBe('');
  });
});

describe('safeFetch', () => {
  let server: Server; let port = 0; let hits: string[] = [];
  beforeAll(async () => {
    server = createServer((req, res) => {
      hits.push(req.url ?? '');
      const go = (to: string) => { res.writeHead(302, { location: to }); res.end(); };
      if (req.url === '/page') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end('<title>Test page</title>'); }
      else if (req.url === '/to-metadata') go('http://169.254.169.254/latest/meta-data/');
      else if (req.url === '/to-loopback') go(`http://127.0.0.1:${port + 1}/admin`);
      else if (req.url === '/to-v6') go('http://[::1]/');
      else if (req.url === '/to-file') go('file:///etc/passwd');
      else if (req.url === '/to-page') go('/page');
      else if (req.url === '/loop') go('/loop');
      else if (req.url === '/image') { res.writeHead(200, { 'content-type': 'image/png' }); res.end(Buffer.alloc(10)); }
      else if (req.url === '/huge') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(`<title>Big</title>${'x'.repeat(2_000_000)}`); }
      else if (req.url === '/slow') { setTimeout(() => { res.writeHead(200, { 'content-type': 'text/html' }); res.end('late'); }, 3000); }
      else { res.writeHead(404); res.end(); }
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    port = (server.address() as AddressInfo).port;
    linkTesting.loopbackPort = port; // 이 테스트 서버만 내부 주소라도 접속을 허락한다
  });
  afterAll(() => { linkTesting.loopbackPort = null; linkTesting.resolve = null; server.close(); });
  const at = (path: string) => `http://127.0.0.1:${port}${path}`;
  const html = { accept: /text\/html/ };

  it('reads a page and follows a safe redirect', async () => {
    expect((await safeFetch(at('/page'), html)).body.toString()).toBe('<title>Test page</title>');
    expect((await safeFetch(at('/to-page'), html)).url).toBe(at('/page'));
  });

  it('refuses private addresses directly and after a redirect', async () => {
    for (const url of ['http://169.254.169.254/latest/meta-data/', 'http://10.0.0.1/', 'http://[::1]/', 'http://[::ffff:127.0.0.1]/', `http://127.0.0.1:${port + 1}/`]) await expect(safeFetch(url, html), url).rejects.toBeInstanceOf(BlockedLinkError);
    for (const p of ['/to-metadata', '/to-loopback', '/to-v6', '/to-file']) await expect(safeFetch(at(p), html), p).rejects.toBeInstanceOf(BlockedLinkError);
  });

  it('refuses a name that resolves to a private address, even next to a public one (DNS rebinding)', async () => {
    linkTesting.resolve = async () => [{ address: '93.184.216.34', family: 4 }, { address: '10.0.0.5', family: 4 }];
    try { await expect(safeFetch('http://rebind.example/', html)).rejects.toBeInstanceOf(BlockedLinkError); }
    finally { linkTesting.resolve = null; }
  });

  it('refuses unusual ports, too many redirects, other content and slow sites, and stops reading big pages', async () => {
    linkTesting.resolve = async () => [{ address: '93.184.216.34', family: 4 }];
    try { await expect(safeFetch('http://public.example:8080/', html)).rejects.toThrow(/usual web ports/); }
    finally { linkTesting.resolve = null; }
    await expect(safeFetch(at('/loop'), html)).rejects.toThrow(/too many times/);
    await expect(safeFetch(at('/image'), html)).rejects.toThrow(/isn’t a web page/);
    await expect(safeFetch(at('/slow'), { ...html, timeoutMs: 300 })).rejects.toThrow(/too long/);
    const big = await safeFetch(at('/huge'), { ...html, maxBytes: 4096 });
    expect(big.body.length).toBe(4096);
  });

  it('checkLink: blocks private links, keeps a link without a title when the page can’t be read', async () => {
    expect(await checkLink('http://192.168.0.10/admin')).toEqual({ ok: false, error: BLOCKED });
    expect(await checkLink('not a link')).toMatchObject({ ok: false });
    linkTesting.resolve = async () => { throw new Error('offline'); };
    try { expect(await checkLink('https://blog.example.com/post')).toMatchObject({ ok: true, title: '', info: { provider: 'url', site: 'blog.example.com' } }); }
    finally { linkTesting.resolve = null; }
    // 인스타그램은 읽으러 가지 않는다 (로그인 벽)
    const before = hits.length;
    expect(await checkLink('instagram.com/p/C1a2b3d4')).toMatchObject({ ok: true, title: '', info: { provider: 'instagram', url: 'https://www.instagram.com/p/C1a2b3d4/' } });
    expect(hits.length).toBe(before);
  });
});
