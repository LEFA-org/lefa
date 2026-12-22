// Studio 전체의 남은 영어 점검 (한국어 · 일본어 쿠키로 띄워 본다): 대시보드 · 작품 · 게시물 · 피드백 · 설명서 신고 · 통계 · 포트폴리오 · 새 작품 · 새 게시물 · 가져오기 ·
// 작품 편집기의 다섯 탭과 둘러보기 · Studio 둘러보기(환영 → 메뉴 단계 → 마무리). 화면에 보이는 글과 aria-label · placeholder · title · alt에서
// 그 언어 글자가 하나도 없는 영어 문구를 뽑는다 (데이터 · 고유명사 · 기술 표기는 뺀다)
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { editorTab } from '../lib.mjs';

const LDR = ['0 Studio words', '0 Name: studio-words.ldr', '0 Author: e2e', '', '1 4 0 0 0 1 0 0 0 1 0 0 0 1 3004.dat', '1 1 40 0 0 1 0 0 0 1 0 0 0 1 3022.dat', ''].join('\n');
const SCRIPT = { ko: /[가-힣]/, ja: /[぀-ヿ一-鿿]/ };
// 남아 있어도 되는 것: 데이터(E2E …) · 고유명사 · 기술 표기 · 숫자가 든 것
const KEEP = /E2E|LEFA|Lefa|BrickLink|Rebrickable|LDraw|Litor|Instagram|Flickr|Gmail|PDF|CSV|XML|MPD|LDR|\.io|\.ldr|\.mpd|\.zip|^Studio$|^yourname$|@|https?:|\d|Wanted|Clockwork Dragon|Long-Nose Truck|Kraken|Gamma ship|Beta tower|Alpha castle|A post that stays in Studio|Gatehouse walls|the keep is up|^3D$|^(moc|original|diorama|minifig-scale|microscale|technic|brickheadz|steampunk|car|truck|supercar|motorcycle|aircraft|ship|tractor|Red|Blue)$/;
// (태그 제안 · LDraw 색 이름은 데이터라 그대로 둔다 — 번역은 따로 정할 일)

export default {
  name: 'Studio shows Korean and Japanese everywhere — the pages, the editor, both tours — and no English is left behind',
  tags: ['studio', 'i18n'],
  async run({ p, base, expect }) {
    const host = new URL(base).hostname; const left = [];
    const file = join(mkdtempSync(join(tmpdir(), 'lefa-e2e-words-')), 'studio-words.ldr'); writeFileSync(file, LDR);
    const settle = (q) => q.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
    const dump = async (q, lang, label) => {
      await settle(q);
      const words = await q.evaluate(() => {
        const w = new Set(); const add = (s) => { const t = (s || '').trim(); if (/\p{Script=Latin}{3}/u.test(t)) w.add(t.slice(0, 90)); };
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
        while ((n = walker.nextNode())) { const el = n.parentElement; if (!el || el.closest('script,style,noscript,option,[hidden]')) continue; add(n.textContent); }
        for (const el of document.querySelectorAll('[aria-label],[placeholder],[title],img[alt]')) for (const a of ['aria-label', 'placeholder', 'title', 'alt']) add(el.getAttribute(a));
        return [...w];
      });
      const bad = words.filter((x) => !SCRIPT[lang].test(x) && !KEEP.test(x));
      if (bad.length) { left.push(`[${lang} · ${label}] ${bad.join(' | ')}`); console.log(`[${lang} · ${label}] ${bad.length}: ${bad.join(' | ')}`); }
    };
    const go = async (q, path) => { await q.goto(`${base}${path}`, { waitUntil: 'networkidle' }).catch(async () => { await q.waitForTimeout(1500); await q.goto(`${base}${path}`, { waitUntil: 'networkidle' }); }); await q.waitForSelector('html[data-hydrated]', { state: 'attached', timeout: 20000 }); };

    // 한 작품 (편집기 탭 · 부품 목록용): 영어로 만든다
    await go(p, '/studio/projects/new');
    await p.fill('input[name=title]', 'E2E Words'); await p.selectOption('select[name=category]', 'Vehicles');
    await Promise.all([p.waitForURL(/\/studio\/projects\/[0-9a-f-]{36}/), p.getByRole('button', { name: 'Create work' }).click()]);
    const editor = p.url().split('?')[0];
    await editorTab(p, 'Showcase'); await p.setInputFiles('input[name=model]', file); await p.getByRole('button', { name: 'Upload' }).click();
    await p.getByText('Ready', { exact: true }).waitFor({ timeout: 30000 });

    for (const lang of ['ko', 'ja']) {
      await p.context().addCookies([{ name: 'lefa_lang', value: lang, domain: host, path: '/' }]);
      for (const [path, label] of [['/studio', 'dashboard'], ['/studio/projects', 'works'], ['/studio/posts', 'posts'], ['/studio/feedback', 'feedback'], ['/studio/instruction-reports', 'instruction reports'], ['/studio/stats', 'analytics'], ['/studio/portfolio', 'portfolio'],
        ['/studio/projects/new', 'new work'], ['/studio/posts/new', 'new post'], ['/studio/import/new', 'import']]) { await go(p, path); await dump(p, lang, label); }
      // 작품 편집기: 일곱 탭 (Feed = 기록·게시물)
      await go(p, editor.replace(base, ''));
      for (const [tab, panelOf] of [['Overview', 'overview'], ['Photos', 'showcase'], ['Model', 'showcase'], ['Feed', 'feed'], ['Parts', 'parts'], ['Links', 'links'], ['Publish', 'publish']]) {
        await p.locator(`#se-tab-${tab.toLowerCase()}`).click(); await p.locator(`#se-panel-${panelOf}`).waitFor({ state: 'visible', timeout: 8000 }); await dump(p, lang, `editor · ${tab}`);
      }
      // 작품 편집기 둘러보기 (? 단추)
      await p.getByRole('button', { name: /Tour this page|이 화면 둘러보기|このページ|画面/ }).click();
      await p.locator('.lf-spot__card').waitFor({ timeout: 8000 });
      for (let i = 0; i < 8; i++) { await dump(p, lang, `work editor tour ${i + 1}`); const next = p.locator('.lf-spot__card [data-tour-next]'); const last = await next.innerText(); await next.click(); if (!(await p.locator('.lf-spot__card').count())) break; if (i === 7 || !last) break; }
      // 게시물 올리기 · 가져오기 도우미 같은 곳은 위 페이지가 이미 덮는다 — Studio 둘러보기: 환영 → 메뉴 단계 → 마무리
      await go(p, '/studio');
      await p.locator('.lf-studio__foot button.lf-studio__footlink').last().click();
      await p.locator('[role=dialog]').first().waitFor({ timeout: 8000 }); await dump(p, lang, 'studio tour · welcome');
      await p.locator('[role=dialog] button').last().click(); // 시작
      await p.locator('.lf-spot__card').waitFor({ timeout: 8000 });
      for (let i = 0; i < 14; i++) {
        if (!(await p.locator('.lf-spot__card').count())) break;
        await dump(p, lang, `studio tour · step ${i + 1}`); await p.locator('.lf-spot__card [data-tour-next]').click(); await p.waitForTimeout(250);
      }
      await p.locator('[role=dialog]').first().waitFor({ timeout: 8000 }); await dump(p, lang, 'studio tour · finish');
      await p.keyboard.press('Escape');
      // 작품 만들기 메뉴
      await p.locator('.lf-studio__create').click(); await p.locator('[role=menu]').waitFor({ timeout: 5000 }); await dump(p, lang, 'create menu'); await p.keyboard.press('Escape');
    }
    expect(!left.length, `English is left in Studio:\n${left.join('\n')}`);
  },
};
