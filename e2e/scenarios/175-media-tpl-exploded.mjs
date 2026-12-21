// Media Lab 템플릿 개편 S3 — Exploded View (MEDIA_TEMPLATES_V3 켬, MEDIA_LAB_V2): 공개 템플릿 화면(목록 · 상세)에 새 템플릿이 있고 "Use this template"으로 E2E Car 9:16 · 10 s 프로젝트 →
// 편집기: 카드 "Exploded View"가 골라져 있고 장면은 Whole · Pull apart · Ending 셋, 길이 10초(프레임 0~299) → 장면 이름이 프레임을 따라 바뀌고 가운데 프레임은 처음과 다른 그림(부품이 벌어짐) →
// 내보내기를 시작해 끝까지(미리보기와 같은 장면으로 그린다) → axe(다크 · 라이트) · 휴대폰 390px(가로 넘침 없음). 끝나면 프로젝트를 지운다. (E2E_TPL_V3=0이면 건너뛴다 — 꺼진 모습은 112 · 143 · 144)
import { AxeBuilder } from '@axe-core/playwright';
import { exportReady, openExport, startExport } from '../export-panel.mjs';
import { setLengthSeconds, toSource } from '../lib.mjs';

const RUN = Date.now().toString(36);
export default {
  name: 'Media Lab template overhaul S3: Exploded View — public pages, 10 s project of three scenes, frames move apart and back, export starts and finishes, phone 390px',
  tags: ['media', 'studio', 'a11y', 'mobile', 'tpl-exploded'],
  async run({ p, b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0' || process.env.E2E_TPL_V3 === '0') return;
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/175-${n}.png` }); };
    const a11y = [];
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().filter((x) => x.effect?.getComputedTiming().iterations !== Infinity).map((x) => x.finished.catch(() => undefined))));
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const preview = (page) => page.getByTestId('quick-preview');
    const card = (page, slug) => page.getByTestId(`tpl-card-${slug}`);
    const modelReady = (page) => page.locator('.lf-mq-preview__cover').waitFor({ state: 'detached', timeout: 90000 });
    const skipTour = async (page) => { const s = page.getByRole('button', { name: 'Skip tour' }); if (await s.isVisible().catch(() => false)) await s.click(); };
    const seek = async (page, f) => {
      await page.locator('.lf-mq-transport__scrub').first().evaluate((el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, f);
      await page.waitForFunction((n) => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-frame') === String(n), f, { timeout: 15000 });
      await page.waitForTimeout(900);
      return { scene: await preview(page).getAttribute('data-scene'), png: (await preview(page).screenshot()).toString('base64') };
    };

    // 1. 공개 템플릿 화면: 목록에 카드, 상세에 이름 · 10 s · 다섯 구간
    await p.goto(`${base}/tools/media/templates`);
    await h1(p).waitFor();
    expect(await p.getByRole('link', { name: /Exploded View/ }).count() >= 1, 'the public template list has no Exploded View');
    await p.goto(`${base}/tools/media/templates/exploded-view`);
    await h1(p).filter({ hasText: 'Exploded View' }).waitFor();
    const detail = await p.locator('main').innerText();
    expect(detail.includes('10 s') && detail.includes('Pull apart') && detail.includes('Inspect'), `the detail page: ${detail.slice(0, 300)}`);
    await axe(p, 'dark public detail');

    // 2. Use this template → E2E Car · 9:16 (길이는 만든 뒤 편집기에서 10초로)
    await p.getByRole('link', { name: 'Use this template' }).click();
    await p.waitForURL(/\/studio\/media\/new\?template=exploded-view/);
    await toSource(h1(p));
    await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
    const title = `E2E Car · Exploded ${RUN}`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/, { timeout: 30000 });
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const project = `${base}/studio/media/projects/${id}`;
    await h1(p).filter({ hasText: title }).waitFor({ timeout: 15000 });
    await preview(p).and(p.locator('[data-template="exploded-view"]')).waitFor({ timeout: 30000 });
    await modelReady(p); await skipTour(p);
    await setLengthSeconds(p, 10); // 마법사에는 길이 칩이 없다 (길이는 템플릿에 맞춰 Auto) — 10초 프로젝트는 편집기의 직접 입력으로

    // 3. 편집기: 카드 · 장면 셋 · 10초 · 가운데 프레임은 부품이 벌어진 그림, 끝은 이름 줄이 있는 엔딩
    expect(await card(p, 'exploded-view').getAttribute('aria-checked') === 'true', 'Exploded View is not the chosen card');
    expect((await card(p, 'exploded-view').textContent()).includes('Exploded View'), `the card: ${await card(p, 'exploded-view').textContent()}`);
    const slugs = await p.getByRole('radiogroup', { name: 'Templates' }).locator('[data-slug]').evaluateAll((els) => els.map((e) => e.getAttribute('data-slug')));
    expect(slugs.includes('exploded-view') && slugs[slugs.length - 1] === 'blank', `the template list: ${slugs.join(', ')}`);
    const names = await p.getByTestId('strip-scene').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? e.textContent ?? ''));
    expect(names.length === 3 && /Whole/.test(names[0]) && /Pull apart/.test(names[1]) && /Ending/.test(names[2]), `scenes: ${names.join(' | ')}`);
    const max = Number(await p.locator('.lf-mq-transport__scrub').first().getAttribute('max'));
    expect(max === 299, `the video is ${max + 1} frames, not 300 (10 s)`);
    const f0 = await seek(p, 0); const fMid = await seek(p, 135); const fHold = await seek(p, 150); const fEnd = await seek(p, 299);
    expect(f0.scene === 'Whole' && fMid.scene === 'Pull apart' && fEnd.scene === 'Ending', `scene names: ${f0.scene} · ${fMid.scene} · ${fEnd.scene}`);
    expect(f0.png !== fMid.png && f0.png !== fHold.png, 'the middle frames look like the first frame — the parts did not move');
    expect(fMid.png !== fEnd.png, 'the end frame equals the middle one');
    await shot(p, 'mid');
    await axe(p, 'dark editor');

    // 4. 내보내기: 시작하고 끝까지 (같은 장면 · 같은 카메라로 그린다)
    await openExport(p, base, project); await skipTour(p);
    const job = await startExport(p); expect(!!job, 'no export job');
    await exportReady(p, 300000);

    // 5. 라이트 · 휴대폰 390px
    const storageState = await p.context().storageState();
    const light = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    await l.goto(`${project}/edit`); await h1(l).filter({ hasText: title }).waitFor({ timeout: 15000 }); await preview(l).waitFor(); await skipTour(l);
    await axe(l, 'light editor'); await shot(l, 'light');
    await light.close();
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(`${project}/edit`); await h1(m).filter({ hasText: title }).waitFor({ timeout: 15000 }); await preview(m).waitFor(); await skipTour(m); await settle(m);
    expect((await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 1, 'the phone editor scrolls sideways');
    expect((await preview(m).getAttribute('data-template')) === 'exploded-view', 'the phone editor did not open Exploded View');
    await shot(m, 'phone'); await axe(m, 'phone editor');
    await phone.close();

    // 6. 정리
    await p.goto(project); await h1(p).filter({ hasText: title }).waitFor();
    await p.getByRole('button', { name: 'Delete' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
    await p.waitForURL(/\/studio\/media$/);
    expect(a11y.length === 0, `accessibility problems:\n${a11y.join('\n')}`);
  },
};
