// 분석 이벤트의 순수 규칙 (DB 없음): 봇 · 유입처 정리 · 일 단위 익명 키 · 소량 집계 보호
import { describe, expect, it } from 'vitest';
import { attribution, cleanLabel, countryOf, dayKey, hostOf, isBot, suppressSmall, visitorHash, visitorWho } from '../src/lib/analytics-normalize';

describe('isBot', () => {
  it('drops crawlers, previews and headless browsers, and a missing user agent', () => {
    for (const ua of ['Googlebot/2.1', 'Mozilla/5.0 (compatible; bingbot)', 'facebookexternalhit/1.1', 'Slackbot-LinkExpanding', 'HeadlessChrome/120', 'Chrome-Lighthouse', 'WhatsApp link preview']) expect(isBot(ua), ua).toBe(true);
    expect(isBot('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15')).toBe(false);
    expect(isBot('')).toBe(true); expect(isBot(null)).toBe(true);
    expect(isBot('', true)).toBe(false); // 서버 안에서 남기는 이벤트는 브라우저 정보가 없어도 된다
    expect(isBot('Googlebot', true)).toBe(true);
  });
});

describe('hostOf', () => {
  it('keeps only a lowercase host and drops www, port, path, query and credentials', () => {
    expect(hostOf('https://WWW.Instagram.com/p/abc?utm_source=x#frag')).toBe('instagram.com');
    expect(hostOf('http://user:pw@l.facebook.com:8080/l.php?u=1')).toBe('l.facebook.com');
    expect(hostOf('instagram.com/lefa')).toBe('instagram.com');
    expect(hostOf('https://shop.example.co.kr./x')).toBe('shop.example.co.kr');
    expect(hostOf(`https://${'a'.repeat(150)}.com/`)!.length).toBeLessThanOrEqual(100);
  });
  it('refuses what is not a web host', () => {
    for (const v of ['', '   ', null, undefined, 42, 'javascript:alert(1)', 'ftp://x.com', 'not a url', 'http://[::1]/', 'http://localhostx', 'android-app://com.google.android.gm']) expect(hostOf(v), String(v)).toBeNull();
    expect(hostOf('http://localhost:3000/x')).toBe('localhost');
  });
});

describe('cleanLabel', () => {
  it('lowercases, joins words with a dash, strips odd characters and caps the length', () => {
    expect(cleanLabel('  Spring Sale 2026! ')).toBe('spring-sale-2026');
    expect(cleanLabel('Newsletter_01')).toBe('newsletter_01');
    expect(cleanLabel('x'.repeat(200))).toHaveLength(64);
    for (const v of ['', '   ', '!!!', null, undefined, 5, {}]) expect(cleanLabel(v)).toBeNull();
  });
});

describe('attribution', () => {
  const own = ['lefa.example'];
  it('prefers utm_source, then the referrer host, and calls the rest direct', () => {
    expect(attribution({ utmSource: 'Instagram', utmMedium: 'Social', utmCampaign: 'Launch Week', referrer: 'https://l.instagram.com/x' }, own)).toEqual({ source: 'instagram', medium: 'social', campaign: 'launch-week' });
    expect(attribution({ referrer: 'https://www.google.com/search?q=lego' }, own)).toEqual({ source: 'google.com', medium: null, campaign: null });
    expect(attribution({}, own)).toEqual({ source: 'direct', medium: null, campaign: null });
    expect(attribution({ referrer: '' }, own).source).toBe('direct');
  });
  it('keeps visits from our own site apart as lefa (not direct), subdomains included', () => {
    expect(attribution({ referrer: 'https://lefa.example/explore' }, own).source).toBe('lefa');
    expect(attribution({ referrer: 'https://www.lefa.example/' }, own).source).toBe('lefa');
    expect(attribution({ referrer: 'https://notlefa.example/' }, own).source).toBe('notlefa.example');
  });
  it('keeps an unreadable referrer apart from direct: it is unattributed (null)', () => {
    expect(attribution({ referrer: 'javascript:alert(1)' }, own).source).toBeNull();
    expect(attribution({ referrer: 'garbage with spaces' }, own).source).toBeNull();
    // utm이 있으면 referrer가 읽히지 않아도 utm이 이긴다
    expect(attribution({ utmSource: 'mail', referrer: 'garbage with spaces' }, own).source).toBe('mail');
  });
  it('never keeps a path or query string from the referrer', () => {
    const a = attribution({ referrer: 'https://news.example.com/article/secret-id?token=abc' }, own);
    expect(JSON.stringify(a)).not.toMatch(/secret|token|article/);
  });
});

describe('countryOf', () => {
  it('accepts a real ISO-2 code in any case and nothing else', () => {
    expect(countryOf('kr')).toBe('KR'); expect(countryOf(' JP ')).toBe('JP');
    for (const v of ['XX', 'T1', '', 'KOR', null, undefined]) expect(countryOf(v), String(v)).toBeNull();
  });
});

describe('visitorHash', () => {
  it('is stable within a day and does not link days or people', () => {
    const who = visitorWho(null, '203.0.113.7', 'Mozilla/5.0 Test');
    expect(visitorHash('2026-12-01', who)).toBe(visitorHash('2026-12-01', who));
    expect(visitorHash('2026-12-01', who)).not.toBe(visitorHash('2026-12-02', who));
    expect(visitorHash('2026-12-01', who)).not.toBe(visitorHash('2026-12-01', visitorWho(null, '203.0.113.8', 'Mozilla/5.0 Test')));
    expect(visitorHash('2026-12-01', visitorWho('user-1', '203.0.113.7', 'x'))).toBe(visitorHash('2026-12-01', visitorWho('user-1', '198.51.100.2', 'y'))); // 로그인했으면 사람으로
  });
  it('carries neither the IP nor the user agent', () => {
    const h = visitorHash(dayKey(), visitorWho(null, '203.0.113.7', 'Mozilla/5.0 Test'));
    expect(h).toHaveLength(22);
    expect(h).not.toMatch(/203|Mozilla/);
  });
});

describe('suppressSmall', () => {
  const rows = [{ c: 'KR', n: 40 }, { c: 'JP', n: 12 }, { c: 'DE', n: 5 }, { c: 'FR', n: 4 }, { c: 'IT', n: 3 }, { c: 'NO', n: 1 }];
  it('hides rows under k and reports the rest as one "other" number', () => {
    const r = suppressSmall(rows);
    expect(r.shown.map((x) => x.c)).toEqual(['KR', 'JP', 'DE']); // 5명은 보인다 (k 이상)
    expect(r.other).toBe(8); expect(r.suppressed).toBe(3);
  });
  it('gives no "other" number when the hidden rows add up to fewer than k, so one hidden row cannot be derived', () => {
    const r = suppressSmall([{ c: 'KR', n: 40 }, { c: 'NO', n: 2 }, { c: 'IS', n: 1 }]);
    expect(r.shown).toHaveLength(1); expect(r.other).toBeNull(); expect(r.suppressed).toBe(2);
  });
  it('honours another k and leaves nothing hidden when every row is large enough', () => {
    expect(suppressSmall(rows, 10).shown.map((x) => x.c)).toEqual(['KR', 'JP']);
    expect(suppressSmall([{ n: 9 }, { n: 7 }])).toEqual({ shown: [{ n: 9 }, { n: 7 }], other: null, suppressed: 0 });
    expect(suppressSmall([])).toEqual({ shown: [], other: null, suppressed: 0 });
  });
});
