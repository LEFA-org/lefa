// 외부 링크 주소 규칙 (S1 · lib/link-policy): https만 · 계정 정보 없음 · IP · localhost · 내부망 이름 없음 · 기본 포트만 · 길이 · 막는 목록
import { afterEach, describe, expect, it } from 'vitest';
import { checkExternalLink, checkLinkUrl, checkProfileLinks, cleanLinkLabel, LINK_DENYLIST, profileLinksFrom } from '../src/lib/link-policy';

const err = (raw: string) => { const r = checkLinkUrl(raw); return r.ok ? null : r.error; };

describe('checkLinkUrl', () => {
  it('accepts https shop links and tidies them', () => {
    expect(checkLinkUrl('https://Gumroad.com/l/castle?ref=lefa#buy')).toEqual({ ok: true, url: 'https://gumroad.com/l/castle?ref=lefa#buy', host: 'gumroad.com' });
    expect(checkLinkUrl('  rebrickable.com/mocs/MOC-1234/  ')).toMatchObject({ ok: true, url: 'https://rebrickable.com/mocs/MOC-1234/' });
    expect(checkLinkUrl('https://shop.example.co.kr.')).toMatchObject({ ok: true, host: 'shop.example.co.kr' });
    expect(checkLinkUrl('https://bücher.example.com/x')).toMatchObject({ ok: true, host: 'xn--bcher-kva.example.com' });
  });

  it('refuses anything that is not https', () => {
    for (const raw of ['http://gumroad.com/l/x', 'javascript:alert(1)', 'JAVASCRIPT:alert(1)', 'data:text/html,<script>alert(1)</script>', 'ftp://files.example.com/a', 'file:///etc/passwd', 'mailto:a@b.com', 'vbscript:msgbox(1)'])
      expect(err(raw), raw).toBeTruthy();
    expect(err('http://gumroad.com')).toBe('Links need to start with https://.');
  });

  it('refuses credentials, IP addresses, local names and custom ports', () => {
    expect(err('https://user:pass@gumroad.com/')).toBe('Links can’t have a username or password in them.');
    expect(err('https://gumroad.com@evil.example.net/')).toBe('Links can’t have a username or password in them.');
    for (const raw of ['https://127.0.0.1/', 'https://10.0.0.5/admin', 'https://[::1]/', 'https://[::ffff:127.0.0.1]/', 'https://0x7f000001/', 'https://2130706433/', 'https://127.1/', 'https://169.254.169.254/latest/meta-data'])
      expect(err(raw), raw).toBe('Use the site’s name, not an IP address.');
    for (const raw of ['https://localhost/', 'https://foo.localhost/', 'https://printer.local/', 'https://intranet/', 'https://db.internal/', 'https://router.lan', 'https://x.home.arpa/'])
      expect(err(raw), raw).toBe('This address is on a private network, so it can’t be added.');
    expect(err('https://gumroad.com:8443/l/x')).toBe('Links can’t include a port number, like :8080. Remove it and try again.');
    expect(checkLinkUrl('https://gumroad.com:443/l/x')).toMatchObject({ ok: true, url: 'https://gumroad.com/l/x' }); // 기본 포트는 지운다
  });

  it('refuses blanks, spaces, control and direction characters, and very long links', () => {
    expect(err('')).toBe('Enter a link.');
    expect(err('   ')).toBe('Enter a link.');
    expect(err('https://gum road.com')).toBe('That doesn’t look like a web link.');
    expect(err('https://gumroad.com/‮gpj.exe')).toBe('That doesn’t look like a web link.');
    expect(err('https://gumroad.com/\u0000')).toBe('That doesn’t look like a web link.');
    expect(err(`https://gumroad.com/${'a'.repeat(2100)}`)).toBe('That link is too long.');
    expect(err('https://')).toBe('That doesn’t look like a web link.');
  });

  afterEach(() => { LINK_DENYLIST.length = 0; });
  it('has a deny list hook that is empty by default and also covers subdomains', () => {
    expect(checkLinkUrl('https://shady.example.net/x').ok).toBe(true);
    LINK_DENYLIST.push('shady.example.net');
    expect(err('https://shady.example.net/x')).toBe('Links to this site aren’t allowed on Lefa.');
    expect(err('https://www.shady.example.net/x')).toBe('Links to this site aren’t allowed on Lefa.');
    expect(checkLinkUrl('https://notshady.example.net/x').ok).toBe(true);
  });
});

describe('external and profile links', () => {
  it('cleans labels and falls back to the host', () => {
    expect(cleanLinkLabel('  My\n\tShop‮  ', 'x.com')).toBe('My Shop');
    expect(cleanLinkLabel('', 'www.gumroad.com')).toBe('gumroad.com');
    expect(cleanLinkLabel('x'.repeat(80), 'a.com')).toHaveLength(40);
  });

  it('checks a project link: kind is required, other links are never for sale', () => {
    expect(checkExternalLink({ kind: 'shop', url: 'https://gumroad.com' })).toEqual({ ok: false, error: 'Choose what kind of link this is.' });
    expect(checkExternalLink({ kind: 'paid', url: 'https://gumroad.com/l/x', saleStatus: 'sold_out' })).toEqual({ ok: true, value: { kind: 'paid', label: 'gumroad.com', url: 'https://gumroad.com/l/x', saleStatus: 'sold_out' } });
    expect(checkExternalLink({ kind: 'other', url: 'https://flickr.com/x', saleStatus: 'available', label: 'Photos' })).toMatchObject({ ok: true, value: { saleStatus: 'not_for_sale', label: 'Photos' } });
    expect(checkExternalLink({ kind: 'free', url: 'https://rebrickable.com/x', saleStatus: 'bogus' })).toMatchObject({ ok: true, value: { saleStatus: 'available' } });
    expect(checkExternalLink({ kind: 'free', url: 'http://rebrickable.com/x' })).toEqual({ ok: false, error: 'Links need to start with https://.' });
  });

  it('checks profile links in order, skips blank rows and caps them at four', () => {
    expect(checkProfileLinks([{ kind: 'shop', label: 'Shop', url: 'shop.example.com' }, { url: '', label: '' }, { kind: 'nope', url: 'https://flickr.com/x' }]))
      .toEqual({ ok: true, links: [{ kind: 'shop', label: 'Shop', url: 'https://shop.example.com/' }, { kind: 'website', label: 'flickr.com', url: 'https://flickr.com/x' }] });
    expect(checkProfileLinks([{ url: 'https://a.com' }, { url: 'https://127.0.0.1' }])).toEqual({ ok: false, error: 'Use the site’s name, not an IP address.', row: 2 });
    expect(checkProfileLinks(Array.from({ length: 9 }, (_, i) => ({ url: `https://s${i}.com` })))).toMatchObject({ ok: false, error: 'You can add up to 8 links.' });
  });

  it('reads old string lists and new objects, and hides bad ones from visitors', () => {
    const stored = ['mirakang.dev', { kind: 'shop', label: 'Shop', url: 'https://shop.example.com/' }, { kind: 'website', label: 'Old', url: 'https://10.0.0.1/' }, 42, null];
    expect(profileLinksFrom(stored)).toEqual([
      { kind: 'website', label: 'mirakang.dev', url: 'https://mirakang.dev/' },
      { kind: 'shop', label: 'Shop', url: 'https://shop.example.com/' },
      { kind: 'website', label: 'Old', url: 'https://10.0.0.1/' },
    ]);
    expect(profileLinksFrom(stored, true).map((l) => l.label)).toEqual(['mirakang.dev', 'Shop']);
    expect(profileLinksFrom('nope')).toEqual([]);
  });
});
