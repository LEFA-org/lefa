// 모든 화면 훑기: 라우터(apps/web/src/routes.ts)의 화면을 하나도 빼지 않고, 맞는 로그인 상태로 열어 본다.
// 표는 e2e/route-smoke-table.mjs (여기와 apps/api/test/route-smoke-table.test.ts가 같이 읽는다 — 새 화면을 표에 안 적으면 CI가 막는다).
// 화면마다 (라이트 테마, 데스크톱 1440):
//  ① 주소가 맞는 곳에 닿는다 (로그인해야 하는 화면을 안 한 사람이 열면 /login, 운영자 화면을 일반 회원이 열면 404 "Page not found")
//  ② 서버 오류(HTTP 5xx · "Something went wrong")가 아니다 ③ 화면의 main 영역과 보이는 제목이 있다 ④ pageerror · console.error가 없다
//  ⑤ 같은 출처 요청이 4xx · 5xx로 끝나지 않는다 (ALLOWED_FAILED_REQUESTS에 이유와 함께 적은 것만 빼고) ⑥ axe(wcag2a · wcag2aa)의 심각 · 치명이 0이다
//  ⑦ 휴대폰 폭 390px으로 줄여도 가로 스크롤이 없다
// 끝에 화면 → 확인한 상태 → 결과 표를 찍고 E2E_ARTIFACTS/route-smoke.json에 쓴다. 고치지 않은 제품 문제는 KNOWN_FAILING에 이유와 함께 적는다
// (실패로 세지만 "알려진 실패"로 따로 센다. 고쳐서 통과하는데 목록에 남아 있으면 그것도 실패다 — intermittent: true인 것만 빼고).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AxeBuilder } from '@axe-core/playwright';
import { ACCOUNTS, ALLOWED_FAILED_REQUESTS, EXCLUDED, KNOWN_FAILING, ROUTES, routerPatterns } from '../route-smoke-table.mjs';
import { buildFixtures } from '../route-smoke-fixtures.mjs';

const PASSWORD = 'lefa-demo-1';

export default {
  name: 'route smoke: every route in the router opens in the right sign-in state (renders, no errors, no failed requests, axe, no sideways scroll on a phone)',
  tags: ['routes', 'a11y', 'mobile', 'smoke'],
  async run({ b, base, expect, ready, artifacts, p, email }) {
    const started = Date.now();
    const origin = new URL(base).origin;

    // 0. 라우터의 모든 화면이 표에 있다 (CI의 같은 검사를 여기서도 — 표가 낡았으면 시작하기 전에 멈춘다)
    const patterns = (await routerPatterns()).map((r) => r.pattern);
    const tabled = new Set(ROUTES.map((r) => r.pattern));
    const missing = patterns.filter((x) => !tabled.has(x) && !(x in EXCLUDED));
    expect(!missing.length, `routes missing from e2e/route-smoke-table.mjs (add them to ROUTES or to EXCLUDED with a reason): ${missing.join(', ')}`);

    // 1. 로그인 상태마다 브라우저 문맥 하나, 페이지 하나 (라이트 테마). 시드 계정은 로그인 화면으로, 가입 계정은 03의 로그인을 그대로
    const newCtx = async (storageState) => {
      const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, ...(storageState ? { storageState } : {}) });
      await ctx.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
      return ctx;
    };
    const watch = (page) => {
      const acct = { page, cur: null };
      const log = (kind, text) => acct.cur?.[kind].push(text);
      page.on('pageerror', (e) => log('errors', `pageerror: ${e.message.split('\n')[0]}`));
      page.on('console', (m) => { if (m.type() === 'error' && !/^Failed to load resource/.test(m.text())) log('errors', `console.error: ${m.text().split('\n')[0].slice(0, 200)}`); });
      page.on('response', (r) => { if (r.status() >= 400 && new URL(r.url()).origin === origin) log('failed', `${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`); });
      page.on('requestfailed', (r) => { if (new URL(r.url()).origin === origin && !/ERR_ABORTED/.test(r.failure()?.errorText ?? '')) log('failed', `${r.failure()?.errorText} ${r.method()} ${new URL(r.url()).pathname}`); });
      return acct;
    };
    const open = async (who, state) => {
      const ctx = await newCtx(state);
      const acct = watch(ready(await ctx.newPage()));
      return Object.assign(acct, { ctx, who, email: ACCOUNTS[who] });
    };
    const signIn = async (who) => {
      const acct = await open(who);
      const page = acct.page;
      await page.goto(`${base}/login`);
      await page.fill('input[name=email]', ACCOUNTS[who]); await page.fill('input[name=password]', PASSWORD);
      await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 }), page.click('button[type=submit]')]);
      return acct;
    };
    const accts = { anon: await open('anon'), member: await signIn('member'), creator: await signIn('creator'), staff: await signIn('staff') };
    accts.shared = await open('shared', await p.context().storageState()); accts.shared.email = email;

    // 2. 고정물
    const { fx, failed: fxFailed } = await buildFixtures({ base, accts, shared: accts.shared });
    for (const [k, why] of Object.entries(fxFailed)) console.log(`   fixture ${k}: not created — ${why}`);

    // 3. 한 화면 열기
    const settle = async (page) => {
      await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {});
      await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity), null, { timeout: 4000 }).catch(() => {});
    };
    const allowedFailed = (s) => ALLOWED_FAILED_REQUESTS.some((a) => a.pattern.test(s));
    // exp: { landing: 문자열 | 정규식, notFound: boolean, full: boolean(화면이 제대로 그려져야 하는 것 — main · 제목 · axe) }
    const visit = async (acct, url, exp) => {
      const page = acct.page; const cur = acct.cur = { errors: [], failed: [] };
      const problems = []; const warns = []; let axeMinor = 0;
      let status = null;
      try {
        const res = await page.goto(base + url, { waitUntil: 'domcontentloaded', timeout: 30000 });
        status = res?.status() ?? null;
        await settle(page);
      } catch (e) { return { url, status, final: null, problems: [`did not open: ${e.message.split('\n')[0]}`], warns, axeMinor }; }
      const final = new URL(page.url());
      const path = final.pathname;
      // ① 닿은 곳
      const want = typeof exp.landing === 'function' ? exp.landing(fx) : exp.landing ?? new URL(url, base).pathname;
      if (!(want instanceof RegExp ? want.test(path) : path === want)) problems.push(`landed on ${path}${final.search ? '?…' : ''}, expected ${want}`);
      // ② ③ 그려진 모습
      const info = await page.evaluate(() => {
        const shown = (el) => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return cs.visibility !== 'hidden' && cs.display !== 'none' && r.width > 0 && r.height > 0; };
        const body = document.body.innerText;
        const main = document.querySelector('main, [role=main]');
        return { main: !!main, mainNamed: !!(main?.getAttribute('aria-label') || main?.getAttribute('aria-labelledby')), h1: [...document.querySelectorAll('h1')].filter(shown).length, heads: [...document.querySelectorAll('h1, h2, h3, [role=heading]')].filter(shown).length,
          notFound: /Page not found/.test(body), serverError: /Something went wrong/.test(body), lang: document.documentElement.lang };
      });
      if (status && status >= 500) problems.push(`HTTP ${status}`);
      if (info.serverError) problems.push('shows "Something went wrong"');
      if (exp.notFound) { if (!info.notFound) problems.push('expected the "Page not found" screen'); }
      else {
        if (info.notFound) problems.push('shows "Page not found"');
        if (exp.full) {
          if (!info.main) problems.push('no main landmark');
          if (!info.heads && !info.mainNamed) problems.push('no visible heading (and the main landmark has no name)');
          else if (!info.heads) warns.push('no visible heading (main landmark is named)');
          else if (!info.h1) warns.push('no visible h1');
        }
      }
      // ④ ⑤
      for (const e of new Set(cur.errors)) problems.push(e);
      // 일부러 404를 보이는 화면(없는 주소 · 일반 회원의 Ops)을 서버가 그리면 문서 자체가 404다 — 그 문서 요청만 실패로 세지 않는다
      const own = `404 GET ${new URL(url, base).pathname}`;
      for (const f of new Set(cur.failed)) if (!(exp.notFound && f === own) && !allowedFailed(f)) problems.push(`failed request: ${f}`);
      // ⑥ axe (라이트 · 심각 · 치명만 실패, 나머지는 센다)
      if (exp.full || exp.notFound) {
        const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze().catch((e) => ({ violations: [], error: e.message }));
        if (r.error) warns.push(`axe did not run: ${r.error.split('\n')[0]}`);
        for (const v of r.violations) {
          if (v.impact === 'serious' || v.impact === 'critical') problems.push(`axe ${v.id} (${v.impact}) × ${v.nodes.length}: ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
          else axeMinor += v.nodes.length;
        }
      }
      // ⑦ 휴대폰 폭
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(350);
      const w = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
      if (w.sw > w.cw + 1) problems.push(`sideways scroll at 390px (${w.sw} > ${w.cw})`);
      await page.setViewportSize({ width: 1440, height: 900 });
      return { url, status, final: path, problems, warns, axeMinor };
    };

    // 4. 표를 돈다
    const results = [];
    const urlsOf = (r) => { const u = typeof r.url === 'function' ? r.url(fx) : r.url; return u ? [u].flat() : null; };
    for (const r of ROUTES) {
      const urls = urlsOf(r);
      const row = { pattern: r.pattern, kind: r.kind, state: r.state ?? null, file: null, states: [] };
      results.push(row);
      if (!urls) { row.states.push({ who: '-', status: 'unchecked', why: `fixture missing: ${r.pattern}`, urls: [] }); continue; }
      const login = r.kind !== 'public' && r.kind !== 'staff';
      const who = r.as ?? (r.kind === 'creator' ? 'creator' : r.kind === 'staff' ? 'staff' : 'member');
      // 상태 목록: 로그인 안 한 사람 → (맞는) 로그인한 사람. 운영자 화면은 일반 회원도
      const plan = [];
      if (r.kind === 'public') plan.push(['anon', { full: !r.notFound, notFound: r.notFound, landing: r.landing }], ['member', { full: !r.notFound, notFound: r.notFound, landing: r.landing }]);
      else if (r.kind === 'staff') plan.push(['anon', { notFound: true, landing: r.landing }], ['member', { notFound: true, landing: r.landing }], ['staff', { full: true, landing: r.landing }]);
      else plan.push(['anon', { landing: '/login' }], [who, { full: true, landing: r.landing }]);
      for (const [a, exp] of plan) {
        const acct = accts[a];
        const state = { who: a, status: 'ok', urls: [] };
        // 로그인 안 한 사람이 열면 로그인 화면으로 가는 것만 본다 (그 화면 자체는 /login 항목이 본다) — 첫 주소만
        for (const url of (a === 'anon' && login ? [urls[0]] : urls)) {
          const v = await visit(acct, url, exp);
          state.urls.push(v);
          if (v.problems.length) state.status = 'fail';
        }
        row.states.push(state);
      }
    }

    // 5. 결과: 알려진 실패({ reason, problem })와 맞춰 본다 — 그 상태의 문제가 모두 problem에 맞을 때만 "알려진 실패"로 센다
    const key = (pattern, who) => `${pattern} @ ${who}`;
    let failing = 0, knownFailing = 0, passing = 0, unchecked = 0; const stale = [];
    for (const row of results) for (const s of row.states) {
      if (s.status === 'unchecked') { unchecked++; continue; }
      const known = KNOWN_FAILING[key(row.pattern, s.who)];
      const all = (s.urls ?? []).flatMap((v) => v.problems);
      if (s.status === 'fail' && known && all.every((x) => known.problem.test(x))) { s.status = 'known-failing'; s.why = known.reason; knownFailing++; }
      else if (s.status === 'fail') { failing++; if (known) s.why = 'a problem beyond the known one'; }
      else { passing++; if (known && !known.intermittent) stale.push(`${key(row.pattern, s.who)} passes now — remove it from KNOWN_FAILING`); }
    }
    for (const k of Object.keys(KNOWN_FAILING)) if (!results.some((r) => r.states.some((s) => key(r.pattern, s.who) === k))) stale.push(`KNOWN_FAILING has no such route/state: ${k}`);

    const routesChecked = results.filter((r) => r.states.some((s) => s.status !== 'unchecked')).length;
    const routesUnchecked = results.filter((r) => r.states.every((s) => s.status === 'unchecked')).length;
    const routesFailing = results.filter((r) => r.states.some((s) => s.status === 'fail'));
    const routesKnown = results.filter((r) => r.states.some((s) => s.status === 'known-failing'));
    const summary = { routesInRouter: patterns.length, routesInTable: ROUTES.length, checked: routesChecked, excluded: Object.keys(EXCLUDED).length, uncheckedForFixture: routesUnchecked, stateChecks: { passing, failing, knownFailing, unchecked },
      routesFailing: routesFailing.map((r) => r.pattern), routesKnownFailing: routesKnown.map((r) => r.pattern), seconds: Math.round((Date.now() - started) / 1000), fixtures: fx, fixturesNotCreated: fxFailed };

    mkdirSync(artifacts, { recursive: true });
    writeFileSync(join(artifacts, 'route-smoke.json'), JSON.stringify({ summary, excluded: EXCLUDED, knownFailing: Object.fromEntries(Object.entries(KNOWN_FAILING).map(([k, v]) => [k, { reason: v.reason, problem: String(v.problem) }])), routes: results }, null, 2));

    const mark = (s) => (s.status === 'ok' ? 'ok' : s.status === 'unchecked' ? 'UNCHECKED' : s.status === 'known-failing' ? 'known-fail' : 'FAIL');
    const lines = results.map((r) => `  ${r.pattern.padEnd(48)} ${r.states.map((s) => `${s.who}:${mark(s)}`).join('  ')}${r.state ? `  (${r.state})` : ''}`);
    console.log(`\nroute smoke — route × signed-in state\n${lines.join('\n')}`);
    for (const r of results) for (const s of r.states) for (const v of s.urls ?? []) {
      if (v.problems.length) console.log(`   ✗ ${r.pattern} @ ${s.who} ${v.url}${s.status === 'known-failing' ? ' [known]' : ''}\n       ${v.problems.join('\n       ')}`);
    }
    console.log(`\nroutes: ${summary.routesInRouter} in the router · ${summary.checked} checked · ${summary.excluded} excluded · ${routesUnchecked} unchecked (no fixture) · ${routesFailing.length} failing · ${routesKnown.length} known-failing`);
    console.log(`state checks: ${passing} passing · ${failing} failing · ${knownFailing} known-failing · ${unchecked} unchecked — ${summary.seconds}s — table in ${join(artifacts, 'route-smoke.json')}`);

    for (const a of Object.values(accts)) await a.ctx.close().catch(() => {});
    const bad = [...routesFailing.map((r) => `${r.pattern}: ${r.states.filter((s) => s.status === 'fail').map((s) => s.who).join(', ')}`), ...stale, ...(routesUnchecked ? [`${routesUnchecked} routes have no fixture`] : [])];
    expect(!bad.length, `route smoke: ${routesFailing.length} routes failing, ${stale.length} stale known-failing entries, ${routesUnchecked} unchecked\n${bad.join('\n')}`);
  },
};
