// 휴대폰(390 × 844)에서 깨지는 화면 찾기: 사이트와 Studio · 설정의 주요 화면을 돌면서
//  ① 가로 스크롤이 생기는지 ② 글이 한 글자 폭으로 눌린 칸(좁은 칸에 긴 글이 세로로 쌓임)이 있는지 ③ 오른쪽 화면 밖으로 삐져나온 것이 있는지 ④ 글끼리 겹침 ⑤ 잘림 ⑥ 누르는 곳(단추 · 링크 · 탭 · 칩 · 입력 칸)이 44 × 44보다 작은지(lib.mjs의 findSmallTargets; 글 속 인라인 링크는 WCAG 예외)를 뽑는다
// 스크롤 상자 안(가로 탭 · 표 · 캐러셀)과 숨은 것(닫힌 서랍)은 센 곳에서 뺀다. 다만 표 칸은 스크롤 상자 안이어도 센다(findSqueezed): 살 것 표가 "수량"을 한 글자씩 쌓고도 지나갔던 자리
// 시간이 길어 언어마다 한 시나리오(122-mobile-sweep-en · -ko · -ja)로 나눴다. 화면 · 폭 · 검사는 여기 한 곳에 있다
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { editorTab, findSmallTargets, findSqueezed, publishProject } from './lib.mjs';

const LDR = ['0 Mobile sweep', '0 Name: mobile-sweep.ldr', '0 Author: e2e', '', '1 4 0 0 0 1 0 0 0 1 0 0 0 1 3004.dat', '1 1 40 0 0 1 0 0 0 1 0 0 0 1 3022.dat', ''].join('\n');

const probe = () => {
  const vw = innerWidth; const found = [];
  const sel = (el) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${[...el.classList].slice(0, 2).map((c) => `.${c}`).join('')}`;
  const visible = (el) => { const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) return false; if (el.checkVisibility && !el.checkVisibility()) return false; /* 닫힌 <details> 안(content-visibility)은 그려지지 않아도 칸이 남는다 */ const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const scrollBox = (el) => { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) { const c = getComputedStyle(p); if (/(auto|scroll|hidden|clip)/.test(c.overflowX) && p.scrollWidth > p.clientWidth - 1 || /(auto|scroll)/.test(c.overflowX)) return true; if (c.visibility === 'hidden' || c.display === 'none') return true; } return false; };
  // 고정 · 붙는 막대(아래 탭 · 위 머리글) 안의 것은 화면 위를 덮는 것이 맞다
  const pinned = (el) => { for (let q = el; q && q !== document.body; q = q.parentElement) { const ps = getComputedStyle(q).position; if (ps === 'fixed' || ps === 'sticky') return true; } return false; };
  const doc = document.documentElement;
  if (doc.scrollWidth > vw + 1) {
    let worst = null; for (const el of document.body.querySelectorAll('*')) { if (!visible(el) || scrollBox(el)) continue; const r = el.getBoundingClientRect(); if (r.right > vw + 1 && (!worst || r.right > worst.right)) worst = { el, right: r.right }; }
    found.push(`h-scroll ${doc.scrollWidth}>${vw}${worst ? ` ← ${sel(worst.el)} (right ${Math.round(worst.right)})` : ''}`);
  }
  const seen = new Set();
  for (const el of document.body.querySelectorAll('*')) {
    if (!visible(el) || scrollBox(el)) continue; const cs = getComputedStyle(el); if (cs.display === 'inline') continue;
    const r = el.getBoundingClientRect();
    const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim();
    const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.4;
    if (own.length >= 8 && r.width < 64 && r.height > lh * 2.2 && !seen.has(sel(el))) { seen.add(sel(el)); found.push(`squeezed ${sel(el)} ${Math.round(r.width)}px "${own.slice(0, 24)}"`); }
    else if (r.right > vw + 2 && r.width < vw * 2 && !seen.has(`o${sel(el)}`)) { seen.add(`o${sel(el)}`); found.push(`overflow-right ${sel(el)} right=${Math.round(r.right)} "${(el.textContent || '').trim().slice(0, 20)}"`); }
  }
  // ④ 글끼리 겹침: 같은 부모 안의 글 조각 두 개의 칸이 30% 넘게 겹치면 (눌린 칸 위로 글이 흘러넘친 모양 — 위의 "Media" 위에 "이번 달"이 얹힌 것)
  const leaves = [...document.body.querySelectorAll('*')].filter((el) => visible(el) && !scrollBox(el) && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length >= 3) && !pinned(el));
  for (let i = 0; i < leaves.length && found.length < 8; i++) for (let j = i + 1; j < Math.min(leaves.length, i + 12); j++) {
    const A = leaves[i], B = leaves[j]; if (A.contains(B) || B.contains(A)) continue;
    const a = A.getBoundingClientRect(), b = B.getBoundingClientRect(); const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    if (w > 6 && h > 6 && (w * h) / Math.min(a.width * a.height, b.width * b.height) > 0.3 && !seen.has(`x${sel(A)}${sel(B)}`)) { seen.add(`x${sel(A)}${sel(B)}`); found.push(`overlap ${sel(A)} "${(A.textContent || '').trim().slice(0, 16)}" × ${sel(B)} "${(B.textContent || '').trim().slice(0, 16)}"`); }
  }
  // ⑤ 잘림: 글이 칸보다 넓은데 말줄임표도 가로 스크롤도 없이 그냥 잘린다
  for (const el of document.body.querySelectorAll('*')) {
    if (found.length >= 8) break; if (!visible(el)) continue; const cs = getComputedStyle(el);
    if (/(hidden|clip)/.test(cs.overflowX) && cs.textOverflow !== 'ellipsis' && !cs.webkitLineClamp && el.scrollWidth > el.clientWidth + 3 && el.clientWidth > 0 && (el.textContent || '').trim().length > 3 && cs.display !== 'inline' && !el.matches('html,body,[class*="carousel"],[class*="slider"],[class*="marquee"]') && !seen.has(`c${sel(el)}`)) { seen.add(`c${sel(el)}`); found.push(`clipped ${sel(el)} ${el.scrollWidth}>${el.clientWidth} "${(el.textContent || '').trim().slice(0, 20)}"`); }
  }
  return found.slice(0, 8);
};

/** 한 언어(lang)의 훑기 시나리오. E2E_MOBILE_LANGS에 없는 언어는 아무것도 하지 않는다 */
export const mobileSweep = (lang) => ({
  name: `the main screens fit a phone (${lang}): no sideways scroll, no text squeezed into a sliver, nothing pushed off the right edge, every tap target is at least 44px`,
  tags: ['mobile', 'studio'],
  async run({ b, base, expect, p, state }) {
    if (!(process.env.E2E_MOBILE_LANGS ?? 'en,ko,ja').split(',').includes(lang)) return;
    const bad = [];
    // 한 작품 (Studio · 작품 화면용): 데스크톱 쪽 p로 만들고, 휴대폰 문맥이 같은 로그인으로 돈다. 같은 실행에서 앞 언어 조각이 만들어 두었으면 그것을 쓴다
    if (!state.mobileSweepWork) {
      const file = join(mkdtempSync(join(tmpdir(), 'lefa-e2e-mob-')), 'mobile-sweep.ldr'); writeFileSync(file, LDR);
      await p.goto(`${base}/studio/projects/new`);
      await p.fill('input[name=title]', 'E2E Mobile'); await p.selectOption('select[name=category]', 'Vehicles');
      await Promise.all([p.waitForURL(/\/studio\/projects\/[0-9a-f-]{36}/), p.getByRole('button', { name: 'Create work' }).click()]);
      state.mobileSweepWork = p.url().split('?')[0];
      await editorTab(p, 'Showcase'); await p.setInputFiles('input[name=model]', file); await p.getByRole('button', { name: 'Upload' }).click();
      await p.getByText('Ready', { exact: true }).waitFor({ timeout: 30000 });
      await publishProject(p);
    }
    const editor = state.mobileSweepWork; const id = editor.split('/').pop();

    const storageState = await p.context().storageState();
    const host = new URL(base).hostname;
    const mine = [`/projects/${id}`, `/projects/${id}?tab=parts`, `/projects/${id}?tab=3d`, `/parts/3004?color=4&work=${id}`, `${editor.replace(base, '')}?tab=overview`, `${editor.replace(base, '')}?tab=showcase`, `${editor.replace(base, '')}?tab=parts`, `${editor.replace(base, '')}?tab=links`, `${editor.replace(base, '')}?tab=publish`];
    const site = ['/explore', '/creators', '/search?q=car', '/parts', '/tools', '/founding-creators', '/for-creators', '/help', '/about', '/terms', '/privacy', '/copyright'];
    const account = ['/library', '/library?tab=parts', '/notifications', '/settings', '/settings/profile', '/settings/notifications', '/settings/help', '/settings/benefits', '/settings/blocked', '/settings/connections', '/settings/account',
      '/studio', '/studio/projects', '/studio/posts', '/studio/feedback', '/studio/instruction-reports', '/studio/stats', '/studio/portfolio', '/studio/projects/new', '/studio/posts/new', '/studio/import', '/studio/import/new'];
    // 폭 × 언어: 한국어 · 일본어는 글이 더 길어 먼저 깨진다. 360은 작은 안드로이드
    const WIDTHS = (process.env.E2E_MOBILE_WIDTHS ?? '390,360').split(',').map(Number);
    const sweep = async (ctx, pages, label, width, lang) => {
      const m = await ctx.newPage();
      for (const path of pages) {
        try {
          await m.goto(`${base}${path}`, { waitUntil: 'networkidle', timeout: 30000 }).catch(() => m.waitForTimeout(1500));
          await m.waitForSelector('html[data-hydrated]', { state: 'attached', timeout: 15000 }).catch(() => {});
          await m.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'), null, { timeout: 5000 }).catch(() => {});
          const f = [...await m.evaluate(probe), ...await m.evaluate(findSqueezed)];
          // ⑥ 누르는 곳 44px: 단추 · 링크 · 탭 · 칩 · 입력 칸 모두 44 × 44 이상 (글 속 인라인 링크는 WCAG 예외라 뺀다). 한 화면에서 같은 모양은 한 줄로
          const small = (await m.evaluate(findSmallTargets)).filter((s) => !s.inline); const seenSel = new Set();
          for (const s of small) { const k = `${s.sel}|${s.w}x${s.h}`; if (seenSel.has(k)) continue; seenSel.add(k); f.push(`target-under-44 ${s.sel} "${s.name}" ${s.w}×${s.h}`); }
          if (f.length) { bad.push(`[${label} · ${width}px · ${lang}] ${path}\n    ${f.join('\n    ')}`); console.log(`[${label} · ${width} · ${lang}] ${path}: ${f.join(' | ')}`); }
        } catch (e) { bad.push(`[${label} · ${width}px · ${lang}] ${path}: ${e.message.split('\n')[0]}`); }
      }
      await m.close();
    };
    // 둘러볼 데이터가 있는 시드 계정(alex)으로 한 번 로그인해 둔다 — 작품 · 게시물 · 피드백 · 알림이 있는 화면
    const loginCtx = await b.newContext({ viewport: { width: 1280, height: 900 } }); const lp = await loginCtx.newPage();
    await lp.goto(`${base}/login`); await lp.fill('input[name=email]', 'alex@lefa.local'); await lp.fill('input[name=password]', 'lefa-demo-1');
    await Promise.all([lp.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 }), lp.click('button[type=submit]')]);
    const demoState = await loginCtx.storageState(); await loginCtx.close();
    // 시드 작품 · 게시물 · 창작자 주소는 둘러보기 화면에서 하나씩
    const dctx0 = await b.newContext({ storageState: demoState, viewport: { width: 1280, height: 900 } }); const dp = await dctx0.newPage();
    await dp.goto(`${base}/explore`, { waitUntil: 'networkidle' });
    const pick = async (prefix) => (await dp.locator(`a[href^="${prefix}"]`).first().getAttribute('href').catch(() => null));
    const dataPages = [await pick('/projects/'), await pick('/u/'), '/u/alex'].filter(Boolean);
    await dp.goto(`${base}/studio/posts`, { waitUntil: 'networkidle' }); const post = await dp.locator('a[href^="/studio/posts/"]').first().getAttribute('href').catch(() => null); if (post) dataPages.push(post);
    await dctx0.close();
    for (const width of WIDTHS) {
      const phone = { viewport: { width, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
      const ck = [{ name: 'lefa_lang', value: lang, domain: host, path: '/' }];
      const c1 = await b.newContext({ storageState, ...phone }); await c1.addCookies(ck); await sweep(c1, [...site, ...account, ...mine], 'new account', width, lang); await c1.close();
      const c2 = await b.newContext({ storageState: demoState, ...phone }); await c2.addCookies(ck); await sweep(c2, [...account, ...dataPages], 'demo account', width, lang); await c2.close();
    }
    expect(!bad.length, `broken on a phone:\n${bad.join('\n')}`);
  },
});
