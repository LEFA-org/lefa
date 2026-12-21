// Media Lab v2 접근성 · 품질 게이트 (PRD 5 접근성 · 7 DoD, IA 1 원칙, W1-E) — 지금 main에서 도는 것만:
// 1. 새 프로젝트 2단계를 키보드만으로 (Tab · 화살표 · Space · Enter): 단계가 바뀌면 제목으로 초점, 초점 순서는 문서 순서, 초점이 늘 보인다
// 2. 편집기를 키보드만으로: 레일 · Inspector 탭(화살표로 옮기고 고른다) · 이름 바꾸기 대화상자와 Export 메뉴를 닫으면 초점이 연 단추로 돌아온다
// 3. axe 훑기 (wcag2a · wcag2aa, 심각 · 치명 0): E2E 계정이 갈 수 있는 모든 Media 화면 × 다크 · 라이트 × 데스크톱 1440 · 휴대폰 390 (+ 로그인 전 공개 화면).
//    휴대폰에서는 가로로 넘치지 않는다. 애니메이션이 끝난 뒤에 잰다
// 4. 움직임 줄이기(prefers-reduced-motion: reduce)를 켜면 Media 화면에서 끝없이 도는 애니메이션이 없다 (불러오는 동안의 표시도 멈춘다)
// 5. html lang이 고른 언어 (en · ko · ja) — 모든 Media 화면
// 6. ko · ja로 그린 Media 화면에 번역 카탈로그의 영어 문장이 그대로 남아 있지 않다 (카탈로그에 있는데 그 언어로 안 바뀐 것 = 실패).
//    카탈로그에 없는 영어 문장(사람 이름 · 파일 이름 · 단위 빼고)은 실패가 아니라 목록으로 남긴다 → E2E_ARTIFACTS/85-i18n-leftovers.json
// 모델 올리기 · 음원 · 동영상 장면 화면처럼 아직 main에 없는 것은 84-w1e-acceptance(E2E_ACCEPTANCE_FULL=1)가 본다
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { AxeBuilder } from '@axe-core/playwright';
import { build } from 'esbuild';
import { openExport, startExport } from '../export-panel.mjs';
import { toSource } from '../lib.mjs';

const RUN = Date.now().toString(36);
const root = new URL('../..', import.meta.url).pathname;

/** 웹의 번역 카탈로그(영어 문장 → ko · ja)를 묶어서 읽는다 (TS 모듈이라 esbuild로) */
async function catalogs(dir) {
  const out = join(dir, `85-catalogs-${RUN}.mjs`);
  await build({ entryPoints: [join(root, 'apps/web/src/i18n/index.ts')], bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'error' });
  return (await import(pathToFileURL(out).href)).CATALOGS;
}

export default {
  name: 'Media Lab a11y sweep: keyboard-only wizard and editor, axe on every Media screen (dark/light, desktop/phone), reduced motion, lang, no English left in ko/ja',
  tags: ['media', 'a11y', 'mobile', 'i18n', 'w1e', 'tplmerge'],
  async run({ p, b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return; // 꺼진 모습은 65가 본다
    const problems = [];
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    // 애니메이션 · 전환이 끝날 때까지 (끝없이 도는 것은 빼고 — 4에서 따로 본다)
    const settle = async (page) => {
      await page.waitForLoadState('networkidle').catch(() => {});
      await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity), null, { timeout: 8000 }).catch(() => {});
    };
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) problems.push(`axe ${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    // 지금 초점: 이름 · 문서 안 위치 · 보이는 초점 표시(요소나 그것을 감싼 label의 outline · box-shadow)
    const focused = (page) => page.evaluate(() => {
      const el = document.activeElement; if (!el || el === document.body) return null;
      const name = (el.getAttribute('aria-label') || el.closest('label')?.innerText || el.innerText || el.value || el.tagName).replace(/\s+/g, ' ').trim().slice(0, 60);
      const ring = (e) => { if (!e) return false; const s = getComputedStyle(e); return (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || (s.boxShadow && s.boxShadow !== 'none'); };
      const all = [...document.querySelectorAll('*')];
      // 글 칸(Ultima Input)은 감싼 상자의 테두리 색이 초점 색으로 바뀐다 (.ult-input:focus-within)
      const field = el.closest('.ult-input, .ult-select, .ult-textarea'); const fs = field && getComputedStyle(field);
      const fieldRing = !!fs && parseFloat(fs.borderTopWidth) >= 1 && fs.borderTopStyle !== 'none' && !!fs.getPropertyValue('--_border').trim() && fs.getPropertyValue('--_border').trim() === fs.getPropertyValue('--color-border-focus').trim();
      return { name, input: el.getAttribute('name'), tag: el.tagName.toLowerCase(), role: el.getAttribute('role') ?? el.getAttribute('type'), index: all.indexOf(el), visible: ring(el) || ring(el.closest('label')) || ring(el.closest('[data-on], .lf-mwiz__card, .lf-mwiz__row')) || ring(field) || fieldRing };
    });
    // Tab을 눌러 이름이 맞는 곳까지 (지나온 초점을 모아 순서를 본다)
    const tabTo = async (page, match, trail, max = 60) => {
      for (let i = 0; i < max; i++) {
        await page.keyboard.press('Tab');
        const f = await focused(page);
        if (f) trail.push(f);
        if (f && match(f)) return f;
      }
      throw new Error(`keyboard: never reached ${match}; radios that took focus: ${[...new Set(trail.filter((f) => f.role === 'radio').map((f) => f.name))].join(' | ') || 'none'}`);
    };
    const checkTrail = (label, trail) => {
      const hidden = trail.filter((f) => !f.visible);
      if (hidden.length) problems.push(`focus not visible (${label}): ${[...new Set(hidden.map((f) => `${f.tag}[${f.role ?? ''}] “${f.name}”`))].slice(0, 5).join(', ')}`);
      for (let i = 1; i < trail.length; i++) if (trail[i].index < trail[i - 1].index && trail[i].index >= 0) { problems.push(`focus order goes backwards (${label}): “${trail[i - 1].name}” → “${trail[i].name}”`); break; }
    };

    // ── 1. 새 프로젝트를 키보드만으로 (E2E Car · 1:1 · 10 s, Source → Type → Setup → 바로 편집기)
    await p.goto(`${base}/studio/media/new`);
    await toSource(h1(p));
    expect(await p.evaluate(() => document.activeElement?.tagName) === 'H1', 'step 1 does not start with focus on its heading');
    const trail1 = [];
    // 시작점 고르기는 라디오 묶음 — "One of my works"가 기본. 작품 목록으로
    // 작품 목록도 라디오 묶음이라 Tab은 처음 고른 작품(가장 최근에 고친 것)에 닿는다 — 계정에 E2E Car보다 최근 작품이 있을 수 있다 (120 · 122가 만든 작품).
    // 그래서 Tab은 묶음에 들어가는 데까지, E2E Car까지는 화살표로 간다
    await tabTo(p, (f) => f.input === 'mv2-work', trail1);
    for (let i = 0; i < 30 && !(await p.getByRole('radio', { name: /E2E Car/ }).first().isChecked()); i++) await p.keyboard.press('ArrowDown');
    expect(await p.getByRole('radio', { name: /E2E Car/ }).first().isChecked(), 'the arrow keys did not reach E2E Car');
    await tabTo(p, (f) => f.name === 'Continue', trail1);
    checkTrail('wizard step 1', trail1);
    await p.keyboard.press('Enter');
    // Type 단계 (Source 다음): 영상(기본)을 그대로 두고 키보드로 Continue
    await p.locator('.lf-mkind__card').first().waitFor();
    expect(await p.evaluate(() => document.activeElement?.tagName) === 'H1', 'the Type step does not move focus to its heading');
    const trailKind = [];
    await tabTo(p, (f) => f.name === 'Continue', trailKind);
    checkTrail('wizard Type step', trailKind);
    await p.keyboard.press('Enter');
    await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
    expect(await p.evaluate(() => document.activeElement?.tagName) === 'H1', 'step 3 does not move focus to its heading');
    const trail3 = [];
    await tabTo(p, (f) => f.tag === 'input' && f.role !== 'radio', trail3);
    const title = `E2E Car · A11y ${RUN}`;
    await p.keyboard.press('ControlOrMeta+a'); await p.keyboard.type(title);
    await tabTo(p, (f) => f.role === 'radio', trail3); // 비율
    for (let i = 0; i < 4 && !(await p.getByRole('radio', { name: /^1:1/ }).isChecked()); i++) await p.keyboard.press('ArrowRight');
    expect(await p.getByRole('radio', { name: /^1:1/ }).isChecked(), 'arrow keys did not reach 1:1');
    await tabTo(p, (f) => f.role === 'radio' && /\d+ s/.test(f.name), trail3); // 길이 (10 s가 처음)
    for (let i = 0; i < 3 && !(await p.getByRole('radio', { name: '10 s', exact: true }).isChecked()); i++) await p.keyboard.press('ArrowLeft');
    await tabTo(p, (f) => f.name === 'Create project', trail3);
    checkTrail('wizard step 2', trail3);
    // Back으로 가도 고른 것이 남는다 (키보드로 Shift+Tab → Back)
    await p.keyboard.press('Enter');
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/, { timeout: 20000 });
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const project = `/studio/media/projects/${id}`;

    // ── 2. 편집기를 키보드만으로
    await p.goto(`${base}${project}/edit?mode=fine`);
    await h1(p).filter({ hasText: title }).waitFor({ timeout: 15000 });
    const trail4 = [];
    // 이름 바꾸기 → 대화상자 → Escape → 초점이 연필 단추로
    await tabTo(p, (f) => f.name === 'Rename', trail4);
    await p.keyboard.press('Enter');
    await p.getByRole('dialog').waitFor();
    expect(await p.evaluate(() => !!document.activeElement?.closest('[role=dialog]')), 'Rename dialog did not take focus');
    await p.keyboard.press('Escape');
    await p.getByRole('dialog').waitFor({ state: 'detached' });
    if ((await focused(p))?.name !== 'Rename') problems.push(`editor: focus did not return to Rename after the dialog (now “${(await focused(p))?.name}”)`);
    if ((await focused(p))?.name !== 'Rename') await tabTo(p, (f) => f.name === 'Rename', trail4);
    // Export 메뉴 → Escape → 초점이 메뉴 단추로
    await tabTo(p, (f) => f.name === 'More ways to export', trail4);
    await p.keyboard.press('Enter');
    await p.getByRole('menu').waitFor();
    await p.keyboard.press('Escape');
    await p.getByRole('menu').waitFor({ state: 'detached' });
    if ((await focused(p))?.name !== 'More ways to export') problems.push(`editor: focus did not return to the export menu button (now “${(await focused(p))?.name}”)`);
    // 레일: Templates 서랍 → 다른 템플릿 → 바로 적용 + Undo 토스트 → Ctrl+Z
    await tabTo(p, (f) => /Templates/.test(f.name) && f.tag === 'button', trail4);
    await p.keyboard.press('Enter');
    await p.getByTestId('rail-template').first().waitFor();
    // 이 프로젝트의 템플릿은 Cinematic Assembly(3D 모델 프로젝트의 기본)라서, 지금 것이 아닌 다른 템플릿 단추를 고른다 (Cinematic Assembly를 누르면 바뀌는 게 없다)
    const other = await tabTo(p, (f) => f.tag === 'button' && /Model Tour|Cinematic Showcase/.test(f.name), trail4);
    await p.keyboard.press('Enter');
    // 템플릿은 확인창 없이 바로 바뀌고(결정 1) 토스트의 Undo가 되돌린다
    const switched = p.locator('.ult-toast').filter({ hasText: 'Template changed to' }); await switched.waitFor();
    expect(await p.getByRole('dialog').count() === 0, `changing the template “${other.name}” opened a dialog`);
    await p.keyboard.press('ControlOrMeta+z'); // 키보드로 되돌린다 (토스트를 누르면 초점이 문서 처음으로 간다)
    // Inspector 탭: 탭 목록에서 오른쪽 화살표로 옮기면 다음 탭이 골라진다 (Enter로 골라도 된다)
    const tabs = p.getByRole('tablist', { name: 'Settings' }).getByRole('tab');
    const names = await tabs.allInnerTexts();
    await tabTo(p, (f) => f.role === 'tab', trail4);
    for (let i = 1; i < names.length; i++) {
      await p.keyboard.press('ArrowRight');
      const f = await focused(p);
      if (f?.role === 'tab' && f.name !== names[i]) { problems.push(`Inspector tabs: ArrowRight went to “${f.name}”, expected “${names[i]}”`); break; }
      const sel = await tabs.nth(i).getAttribute('aria-selected');
      if (sel !== 'true') { await p.keyboard.press('Enter'); }
      if ((await tabs.nth(i).getAttribute('aria-selected')) !== 'true') { problems.push(`Inspector tab “${names[i]}” can’t be chosen from the keyboard`); break; }
    }
    checkTrail('editor', trail4);
    // 탭을 바꿔도 장면 · 저장은 그대로 — 템플릿 바꾸기를 되돌렸으니 아무것도 바뀌지 않았다
    expect(await p.locator('button[aria-keyshortcuts="Control+Z Meta+Z"]').isDisabled(), 'keyboard walkthrough changed the project'); // 위 줄의 Undo (토스트의 Undo와 구별)

    // 개요의 이름 바꾸기 · 지우기 대화상자도 닫으면 연 단추로
    await p.goto(`${base}${project}`); await h1(p).filter({ hasText: title }).waitFor();
    const trail5 = [];
    for (const [button, dialogName] of [['Rename', 'Rename project'], ['Delete', /^Delete “/]]) {
      await tabTo(p, (f) => f.name === button && f.tag === 'button', trail5);
      await p.keyboard.press('Enter');
      await p.getByRole('dialog', { name: dialogName }).waitFor();
      await p.keyboard.press('Escape');
      await p.getByRole('dialog').waitFor({ state: 'detached' });
      const now = await focused(p);
      if (now?.name !== button) problems.push(`overview: focus did not return to ${button} after its dialog (now “${now?.name}”)`);
    }
    checkTrail('overview', trail5);

    // 결과 화면이 있게: 스틸 PNG 하나 (68과 같은 길)
    await openExport(p, base, project); // D5: 편집기 위 내보내기 패널
    await p.getByRole('radio', { name: 'Still image' }).click();
    const jobId = await startExport(p);
    await p.getByTestId('export-status').getByText('Ready').waitFor({ timeout: 120000 });

    // ── 3. axe 훑기
    const slugs = ['cinematic-reveal', 'cinematic-assembly']; // 공개 템플릿 상세: 쇼케이스 · Cinematic Assembly (설명서 홍보는 Cinematic Assembly로 대체했다)
    const PUBLIC = ['/tools/media', '/tools/media/templates', ...slugs.map((s) => `/tools/media/templates/${s}`), '/tools/media/try'];
    const STUDIO = ['/studio/media', '/studio/media?tab=exports', '/studio/media/new', project, `${project}/check`, `${project}/edit`, `${project}/quick`, `${project}/export`, `${project}/exports`, `${project}/exports/${jobId}`];
    const ROUTES = [...PUBLIC, ...STUDIO];
    writeFileSync(join(artifacts, '85-routes.json'), JSON.stringify({ public: PUBLIC, studio: STUDIO.map((r) => r.replace(id, ':id').replace(jobId, ':jobId')) }, null, 2));
    const storageState = await p.context().storageState();
    const open = async (opts) => { const c = await b.newContext(opts); if (opts.theme) await c.addCookies([{ name: 'lefa_theme', value: opts.theme, url: base }]); if (opts.lang) await c.addCookies([{ name: 'lefa_lang', value: opts.lang, url: base }]); return c; };
    const visit = async (page, path) => {
      await page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded' }); await page.waitForSelector('html[data-hydrated]', { state: 'attached', timeout: 20000 });
      await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'), null, { timeout: 20000 }).catch(() => {});
      await h1(page).first().waitFor({ timeout: 15000 });
      if (path.endsWith('/export')) await page.waitForFunction(() => { const el = document.querySelector('[data-testid=export-checks]'); return !!el && !el.textContent.includes('Checking this browser'); }, null, { timeout: 60000 });
    };
    for (const theme of ['dark', 'light']) for (const [form, viewport] of [['desktop', { width: 1440, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
      const phone = form === 'phone';
      const signedIn = await open({ storageState, viewport, theme, ...(phone ? { isMobile: true, hasTouch: true } : {}) });
      const signedOut = await open({ viewport, theme, ...(phone ? { isMobile: true, hasTouch: true } : {}) });
      const q = await signedIn.newPage(); const anon = await signedOut.newPage();
      for (const [page, list, who] of [[q, ROUTES, 'signed in'], [anon, PUBLIC, 'signed out']]) for (const path of list) {
        await visit(page, path);
        await axe(page, `${theme} ${form} ${who} ${path.replace(id, ':id').replace(jobId, ':jobId')}`);
        if (phone) {
          const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
          if (over > 1) problems.push(`${theme} phone ${who} ${path.replace(id, ':id')}: ${over}px wider than the phone`);
        }
      }
      await signedIn.close(); await signedOut.close();
    }

    // ── 4. 움직임 줄이기: 화면을 연 뒤 끝없이 도는 CSS 애니메이션이 없다
    const calm = await open({ storageState, viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    const c = await calm.newPage();
    for (const path of ROUTES) {
      await visit(c, path); await settle(c);
      const running = await c.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations === Infinity)
        .map((a) => { const t = a.effect?.target; return `${a.animationName ?? a.constructor.name} on ${t?.className?.toString().split(' ')[0] || t?.tagName}`; }));
      if (running.length) problems.push(`reduced motion ${path.replace(id, ':id').replace(jobId, ':jobId')}: still animating — ${[...new Set(running)].slice(0, 3).join(', ')}`);
    }
    await calm.close();

    // ── 5 · 6. 언어: html lang · ko · ja에 남은 영어
    const CAT = await catalogs(artifacts);
    const ownWords = [title, 'E2E Car', 'Lefa', 'LEFA', 'Media Lab', 'BrickLink', 'Studio', 'LDraw', 'MP4', 'WebM', 'PNG', 'JPG', 'JPEG', 'WebP', 'GIF', 'GPU', 'fps', 'MB', 'Sample Car', 'Voltron', 'Gingerbread House', 'Lefa Samples', 'Samples', 'Instagram', 'TikTok', 'YouTube', 'Reels', 'Shorts'];
    const leftovers = {}; const suspects = {};
    for (const lang of ['en', 'ko', 'ja']) {
      const ctx = await open({ storageState, viewport: { width: 1440, height: 900 }, lang });
      const page = await ctx.newPage();
      const cat = CAT[lang] ?? {};
      const keys = Object.keys(CAT.ko);
      // {n} 같은 자리가 있는 문장: 영어 틀에는 맞는데 그 언어의 틀에는 맞지 않을 때만 남은 영어
      const toRe = (k) => new RegExp(`^${k.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\\?\{\w+\\?\}/g, '.+?')}$`);
      const patterns = keys.filter((k) => k.includes('{') && cat[k] && cat[k] !== k && /[A-Za-z]{3,}/.test(k.replace(/\{\w+\}/g, ''))).map((k) => [k, toRe(k), toRe(cat[k])]);
      for (const path of ROUTES) {
        await visit(page, path);
        const got = await page.getAttribute('html', 'lang');
        if (got !== lang) problems.push(`html lang on ${path.replace(id, ':id')} is “${got}”, expected “${lang}”`);
        if (lang === 'en') continue;
        // 보이는 글자 · 읽어 주는 이름(aria-label · title · placeholder · alt)
        const strings = await page.evaluate(() => {
          const out = new Set(); const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
          const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          for (let n = walk.nextNode(); n; n = walk.nextNode()) { const s = n.textContent.replace(/\s+/g, ' ').trim(); if (s && n.parentElement && !n.parentElement.closest('script, style, noscript, [aria-hidden=true]') && (vis(n.parentElement) || n.parentElement.closest('.lf-visually-hidden'))) out.add(s); }
          for (const el of document.querySelectorAll('[aria-label], [title], [placeholder], img[alt]')) for (const a of ['aria-label', 'title', 'placeholder', 'alt']) { const v = el.getAttribute(a)?.trim(); if (v) out.add(v); }
          return [...out];
        });
        const key = `${lang} ${path.replace(id, ':id').replace(jobId, ':jobId')}`;
        for (const s of strings) {
          if (ownWords.some((w) => s === w) || s.includes(title)) continue;
          const exact = keys.includes(s) && cat[s] && cat[s] !== s;
          const pattern = !exact && patterns.find(([, en, local]) => en.test(s) && !local.test(s));
          if (exact || pattern) (leftovers[key] ??= []).push(s);
          else if (/[A-Za-z]{3,}(?:[ ,.'’-]+[A-Za-z]{2,}){2,}/.test(s) && !ownWords.some((w) => s.includes(w) && s.replace(w, '').trim().split(/\s+/).length < 2)) (suspects[key] ??= []).push(s);
        }
      }
      await ctx.close();
    }
    writeFileSync(join(artifacts, '85-i18n-leftovers.json'), JSON.stringify({ leftovers, suspects }, null, 2));
    for (const [k, v] of Object.entries(leftovers)) problems.push(`untranslated in ${k}: ${[...new Set(v)].slice(0, 4).map((s) => `“${s}”`).join(', ')}`);

    writeFileSync(join(artifacts, '85-problems.txt'), problems.join('\n'));
    expect(!problems.length, `Media quality gates: ${problems.length} problems (${artifacts}/85-problems.txt) — ${problems.slice(0, 3).join(' · ')}\n${problems.join('\n')}`);
  },
};
