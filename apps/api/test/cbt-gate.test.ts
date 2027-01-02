// 게이트의 허용 목록과 실제 라우트 · loader · 액션의 대조 (계약 §1.1), 화면 이동 규칙 (§1.3), 웹 계층의 도메인 판별 · 캐시 헤더 (§1.2 · §1.5). DB 없이
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { siteOfHost, withSiteCache } from '../../web/site.mjs';
import { guardMove, pageUrl, type GuardData } from '../../web/src/lib/site-guard';
import { classify, type RouteClass } from '../src/lib/gate';
import { screenMove, type MoveInput } from '../src/lib/site-move';
import { LOADERS } from '../src/loaders-map';
import app from '../src/app';

/** 계약 §1.1의 표. 여기에 없는 것은 모두 M이어야 한다 */
const LOADER_LIST: Record<Exclude<RouteClass, 'M' | 'O'>, string[]> = {
  P: ['cbt-apply', 'cbt-apply-status', 'home', 'login', 'profile', 'project', 'reset', 'reset-token', 'root', 'short-link', 'verify-email', 'waitlist', 'waitlist-cancel', 'waitlist-confirm'],
  S: ['access', 'settings'],
};
const ACCOUNT_ACTIONS = ['publication.cancel', 'publication.narrow', 'publication.withdraw', 'settings.changePassword', 'settings.deleteMyAccount', 'settings.logoutOthers', 'settings.requestDataExport', 'settings.resendVerification', 'settings.revokeToken'];
const ROUTE_LIST: Record<Exclude<RouteClass, 'M'>, string[]> = {
  P: [
    'GET /api/auth/google', 'GET /api/auth/google/callback', 'GET /api/public/files/:pubId/:mediaId', 'GET /api/public/files/:pubId/model/:name', 'GET /i/:code',
    'GET /og/default.png', 'GET /og/projects/:file', 'GET /og/u/:file', 'GET /robots.txt', 'GET /sitemap.xml', 'POST /api/events', 'POST /api/litor/v1/connect/exchange',
  ],
  S: ['DELETE /api/litor/v1/token', 'GET /api/account/exports/:id', 'GET /api/litor/v1/me'],
  O: ['GET /api/ops/po/:id/bricklink.xml', 'GET /api/ops/quotes/:id/bricklink.xml'],
};

const sample = (path: string) => path.replace(/:[A-Za-z]+/g, 'x1').replace(/\*/g, 'a/b');
/** 미들웨어(ALL)와 loader · rpc 입구를 뺀 실제 라우트 */
const routes = [...new Set(app.routes.filter((r) => r.method !== 'ALL' && !r.path.startsWith('/api/load/') && !r.path.startsWith('/api/rpc/')).map((r) => `${r.method} ${r.path}`))];
const actions = async () => {
  const files = readdirSync(fileURLToPath(new URL('../src/actions', import.meta.url))).filter((f) => f.endsWith('.ts'));
  const all: [string, string][] = [];
  for (const f of files) {
    const mod = f.replace(/\.ts$/, '');
    for (const [fn, v] of Object.entries(await import(`../src/actions/${mod}.ts`) as Record<string, unknown>)) if (typeof v === 'function') all.push([mod, fn]);
  }
  return all;
};

describe('the gate’s allow list', () => {
  it('names only the listed loaders; every other loader is members-only or staff-only', () => {
    const names = Object.keys(LOADERS).sort();
    const of = (c: RouteClass) => names.filter((n) => classify('GET', `/api/load/${n}`) === c);
    expect(of('P')).toEqual(LOADER_LIST.P.filter((n) => n in LOADERS)); // reset · reset-token 화면은 아직 loader가 없다
    expect(of('S')).toEqual(LOADER_LIST.S);
    expect(of('O')).toEqual(names.filter((n) => n === 'ops' || n.startsWith('ops-')));
    expect(of('M').length).toBe(names.length - of('P').length - of('S').length - of('O').length);
  });

  it('names only the listed actions; every other action is members-only', async () => {
    const all = await actions();
    expect(all.length).toBeGreaterThan(100); // 모듈을 실제로 훑었다
    for (const [mod, fn] of all) {
      const name = `${mod}.${fn}`;
      const want: RouteClass = mod === 'auth' || mod === 'waitlist' || mod === 'cbt-apply' ? 'P' : ['cbt', 'publication-review', 'ops-waitlist', 'ops-cbt-apply'].includes(mod) ? 'O' : ACCOUNT_ACTIONS.includes(name) ? 'S' : 'M';
      expect(classify('POST', `/api/rpc/${mod}/${fn}`), name).toBe(want);
    }
    for (const name of ACCOUNT_ACTIONS) expect(all.map(([m, f]) => `${m}.${f}`), name).toContain(name);
  });

  it('names only the listed routes; every other route is members-only', () => {
    const of = (c: RouteClass) => routes.filter((r) => { const [method, path] = r.split(' ') as [string, string]; return classify(method, sample(path)) === c; }).sort();
    expect(of('P')).toEqual(ROUTE_LIST.P);
    expect(of('S')).toEqual(ROUTE_LIST.S);
    expect(of('O')).toEqual(ROUTE_LIST.O);
    expect(of('M')).toEqual(expect.arrayContaining(['GET /files/*', 'GET /api/revisions/:id/*', 'POST /api/uploads', 'GET /out/:id', 'GET /api/litor/v1/projects', 'POST /api/litor/v1/wanted']));
  });

  it('treats an unknown path as members-only, and HEAD like GET', () => {
    for (const [m, p] of [['GET', '/api/new-thing'], ['POST', '/api/events/x'], ['GET', '/api/public/files'], ['POST', '/robots.txt'], ['GET', '/api/load/a/b'], ['POST', '/api/rpc/auth']] as const) expect(classify(m, p), `${m} ${p}`).toBe('M');
    expect(classify('HEAD', '/robots.txt')).toBe('P');
    expect(classify('GET', '/api/litor/v1/token')).toBe('M');
  });
});

describe('screen moves', () => {
  const urls = { appUrl: 'https://lefa.pics', betaUrl: 'https://beta.lefa.pics' };
  const move = (path: string, over: Partial<MoveInput> = {}) => screenMove({ phase: 'CBT', site: 'main', access: 'anon', path, ...urls, ...over });
  const WORK = ['/studio', '/studio/projects/1', '/library', '/settings/account', '/notifications', '/feedback/1', '/orders', '/checkout/1', '/get-parts/1', '/connect/litor', '/welcome', '/collections/1', '/ops', '/projects/1/build', '/login', '/signup', '/reset/t', '/verify-email/t', '/access'];
  const PUBLIC = ['/', '/apply', '/waitlist', '/waitlist/cancel', '/waitlist/confirm', '/projects/1', '/@kim', '/u/kim', '/r/abc', '/privacy', '/terms', '/copyright', '/licenses'];
  const OTHER = ['/explore', '/search', '/creators', '/about', '/help', '/parts', '/tools/media', '/posts/1', '/@kim/series/1', '/founding-creators', '/nothing', '/studiox'];

  it('CBT main: work goes to beta with its query, public stays, the rest goes home — whoever you are', () => {
    for (const access of ['anon', 'none', 'member', 'staff'] as const) {
      for (const p of WORK) expect(move(p, { access, search: '?a=1' }), p).toBe(`https://beta.lefa.pics${p}?a=1`);
      for (const p of PUBLIC) expect(move(p, { access }), p).toBeNull();
      for (const p of OTHER) expect(move(p, { access }), p).toBe('/');
    }
  });

  it('CBT beta: strangers log in, accounts without access see B03, members see everything', () => {
    for (const p of ['/login', '/signup', '/reset', '/reset/t', '/verify-email/t', '/privacy', '/account-deleted']) expect(move(p, { site: 'beta' }), p).toBeNull();
    expect(move('/studio', { site: 'beta', search: '?tab=2' })).toBe('/login?next=%2Fstudio%3Ftab%3D2');
    expect(move('/', { site: 'beta' })).toBe('/login?next=%2F');
    for (const access of ['none', 'verify_email'] as const) {
      expect(move('/studio', { site: 'beta', access })).toBe('/access');
      expect(move('/projects/1', { site: 'beta', access })).toBe('/access');
      for (const p of ['/access', '/settings', '/settings/account', '/login']) expect(move(p, { site: 'beta', access }), p).toBeNull();
    }
    for (const access of ['member', 'staff'] as const) for (const p of [...WORK, ...OTHER, ...PUBLIC]) expect(move(p, { site: 'beta', access }), p).toBeNull();
  });

  it('OBT · RELEASE send beta screens to main only; CLOSED and a missing BETA_URL never move', () => {
    for (const phase of ['OBT', 'RELEASE'] as const) {
      expect(move('/studio', { phase, site: 'beta', search: '?a=1' })).toBe('https://lefa.pics/studio?a=1');
      expect(move('/studio', { phase, site: 'main' })).toBeNull();
      expect(move('/studio', { phase, site: 'beta', betaUrl: '' })).toBeNull();
      expect(move('/studio', { phase, site: 'beta', appUrl: urls.betaUrl })).toBeNull();
    }
    for (const site of ['main', 'beta'] as const) for (const p of [...WORK, ...OTHER]) expect(move(p, { phase: 'CLOSED', site }), p).toBeNull();
  });

  it('never bounces: following a move lands within two hops', () => {
    for (const phase of ['CBT', 'OBT', 'RELEASE', 'CLOSED'] as const) for (const access of ['anon', 'none', 'member'] as const) for (const start of ['main', 'beta'] as const) for (const path of [...WORK, ...PUBLIC, ...OTHER]) {
      let at = new URL(path, start === 'main' ? urls.appUrl : urls.betaUrl); let hops = 0;
      for (; hops < 5; hops++) {
        const to = screenMove({ phase, access, site: at.host === 'beta.lefa.pics' ? 'beta' : 'main', path: at.pathname, search: at.search, ...urls });
        if (!to) break;
        at = new URL(to, at);
      }
      expect(hops, `${phase} ${access} ${start} ${path}`).toBeLessThanOrEqual(2);
    }
  });
});

describe('the web layer', () => {
  it('tells the two hosts apart by the host that was really called', () => {
    expect(siteOfHost('beta.lefa.pics', 'https://beta.lefa.pics')).toBe('beta');
    expect(siteOfHost('BETA.localhost:3000', 'http://beta.localhost:3000')).toBe('beta');
    for (const [host, beta] of [['lefa.pics', 'https://beta.lefa.pics'], ['beta.lefa.pics', ''], ['beta.lefa.pics', undefined], ['beta.lefa.pics', 'not a url'], [undefined, 'https://beta.lefa.pics']] as const) expect(siteOfHost(host, beta)).toBe('main');
  });

  it('guards the screens that have no loader of their own, on a full load and on an in-app move', () => {
    const d = (phase: GuardData['phase'], site: GuardData['site'], access: GuardData['access']): GuardData => ({ phase, site, access, betaUrl: 'https://beta.lefa.pics' });
    const go = (data: GuardData, path: string) => guardMove(data, pageUrl(`https://x.test${path}`), 'https://lefa.pics');
    for (const path of ['/about', '/help', '/for-creators', '/account-deleted']) expect([path, go(d('CBT', 'main', 'anon'), path)]).toEqual([path, '/']);
    expect(go(d('CBT', 'main', 'member'), '/signup')).toBe('https://beta.lefa.pics/signup');
    expect(go(d('CBT', 'beta', 'anon'), '/help')).toBe('/login?next=%2Fhelp');
    expect(go(d('CBT', 'beta', 'none'), '/about')).toBe('/access');
    expect(go(d('CBT', 'beta', 'member'), '/about')).toBeNull();
    expect(go(d('OBT', 'beta', 'anon'), '/about')).toBe('https://lefa.pics/about');
    expect(go(d('RELEASE', 'main', 'anon'), '/about')).toBeNull();
    // 화면 안 이동의 요청 주소(.data · _routes)는 화면 주소로 읽는다
    for (const path of ['/privacy.data', '/privacy.data?_routes=root', '/terms.data']) expect([path, go(d('CBT', 'main', 'anon'), path)]).toEqual([path, null]);
    expect(go(d('CBT', 'beta', 'anon'), '/login.data?_routes=root')).toBeNull();
    expect(go(d('CBT', 'main', 'anon'), '/_.data')).toBeNull();
    expect(pageUrl('https://x.test/studio/projects.data?tab=a&_routes=root').href).toBe('https://x.test/studio/projects?tab=a');
    const source = (f: string) => readFileSync(fileURLToPath(new URL(`../../web/src/${f}`, import.meta.url)), 'utf8');
    expect(source('root.tsx')).toContain('throw redirect(move)');
    expect(source('lib/api.server.ts')).toContain('pageUrl(request.url)');
  });

  it('sets cache and robots headers by site and phase', () => {
    const res = (status = 200, type = 'text/html; charset=utf-8', cache?: string) => new Response(status === 302 || status === 304 ? null : 'x', { status, headers: { 'content-type': type, ...(cache ? { 'cache-control': cache } : {}) } });
    const of = (r: Response) => [r.headers.get('cache-control'), r.headers.get('x-robots-tag')];
    for (const phase of ['RELEASE', 'OBT']) { const r = res(404); expect(withSiteCache(r, 'main', phase)).toBe(r); }
    for (const phase of ['CBT', 'RELEASE', undefined]) expect(of(withSiteCache(res(), 'beta', phase))).toEqual(['private, no-store', 'noindex']);
    expect(of(withSiteCache(res(200, 'text/x-script'), 'beta', 'CBT'))).toEqual(['private, no-store', 'noindex']);
    expect(of(withSiteCache(res(), 'main', 'CBT'))).toEqual(['no-cache', null]);
    expect(of(withSiteCache(res(404), 'main', 'CBT'))).toEqual(['no-store', null]);
    // 이미 저장 금지인 화면(/waitlist/cancel · /confirm)은 no-cache로 풀지 않는다
    expect(of(withSiteCache(res(200, 'text/html', 'no-store'), 'main', 'CBT'))).toEqual(['no-store', null]);
    expect(of(withSiteCache(res(200, 'text/x-script', 'no-store'), 'main', 'CLOSED'))).toEqual(['no-store', null]);
    expect(of(withSiteCache(res(200, 'text/html', 'no-store'), 'beta', 'CBT'))).toEqual(['no-store', 'noindex']);
    expect(of(withSiteCache(res(302, 'text/plain'), 'main', 'CBT'))).toEqual(['no-store', null]);
    // 파일 · 정적 자산은 그대로
    expect(of(withSiteCache(res(200, 'image/png', 'public, max-age=60'), 'main', 'CBT'))).toEqual(['public, max-age=60', null]);
    expect(of(withSiteCache(res(304, 'image/png', 'public, no-cache'), 'main', 'CBT'))).toEqual(['public, no-cache', null]);
  });
});
