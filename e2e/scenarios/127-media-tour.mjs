// Media Lab 만들기 둘러보기 (D9 EDT03~13 · EDTM01~05, SpotlightTour): 편집기 위 막대의 ?가 9단계(휴대폰 5단계)를 다시 보여 준다 →
// 비추는 곳이 그 칸 위에 있고 카드는 오른쪽 패널 칸이면 왼쪽 · Export면 아래 오른쪽 끝 → Next · Back · ← → · Tab은 카드 안 · Esc · Done · 닫으면 ?로 포커스가 돌아온다 → Fine-tune 모드에서 열어도 Template에서 시작 →
// axe(어두운 편집기 · 밝은 사이트 설정) → 휴대폰 390px: 5단계 시트 카드, 카드 단추 48px, 가로 스크롤 없음, 대상이 아래쪽이면 카드가 위로.
// E2E_TOUR_AUTO=1이면 처음 편집기를 열 때 저절로 열리고 건너뛰면 다시 안 열린다 (꺼져 있으면 저절로는 안 열린다)
import { AxeBuilder } from '@axe-core/playwright';

const RUN = Date.now().toString(36);
export default {
  name: 'Media Lab create tour: ? replays the editor steps, spotlights the right place, keyboard, focus return, axe, phone sheet',
  tags: ['media', 'studio', 'a11y', 'mobile'],
  async run({ b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return; // 꺼진 모습은 110이 본다
    const auto = process.env.E2E_TOUR_AUTO === '1';
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/127-${n}.png` }); };
    const a11y = [];
    const axe = async (page, label) => {
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).include('.lf-spot').analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const tour = (page) => page.getByRole('dialog', { name: 'Create tour' });
    const replay = (page) => page.getByTestId('tour-replay');
    const step = async (page, n, total, title) => {
      const c = tour(page);
      await c.getByRole('heading', { name: title, exact: true }).waitFor({ timeout: 20000 }).catch(async () => { throw new Error(`step ${n} “${title}” did not show — the card says: ${(await c.innerText().catch(() => '(no card)')).replace(/\n+/g, ' | ')} — hidden by: ${await c.evaluate((el) => { const o = []; for (let q = el; q; q = q.parentElement) if (q.getAttribute('aria-hidden') === 'true' || q.inert) o.push(q.tagName + '.' + q.className); return o.join(' ; ') || 'nothing'; }).catch(() => '?')} at ${page.url()}`); });
      expect((await c.innerText()).includes(`${n} of ${total}`), `step ${n} does not say “${n} of ${total}” (${title})`);
      await page.waitForTimeout(350); // 링이 옮겨 가는 동안은 재지 않는다
    };
    const box = (page, sel) => page.locator(sel).first().boundingBox();
    /** 링이 그 칸을 감싼다 (PAD 6, 화면 끝에 붙은 칸은 2px 안쪽에서 멈춘다) */
    const ringOn = async (page, sel, label) => {
      const hole = await page.locator('.lf-spot__hole').boundingBox(); const t = await box(page, sel);
      expect(hole && t && hole.x <= t.x + 1 && hole.y <= t.y + 1 && hole.x + hole.width >= t.x + t.width - 3 && hole.y + hole.height >= t.y + t.height - 3 && hole.width <= t.width + 16, `the ring is not on ${label} (${JSON.stringify(hole)} vs ${JSON.stringify(t)})`);
    };
    const cardBox = (page) => tour(page).boundingBox();
    const hydrated = (page) => page.waitForSelector('html[data-hydrated]', { state: 'attached', timeout: 20000 });

    // 1. 새 프로젝트 → 편집기. 공식 샘플 계정(samples, 시드)으로: 앞 시나리오가 쓴 계정이 아니라 둘러보기를 아직 한 번도 안 본 계정이고, 3D 샘플(Gingerbread)이 있다.
    // (E2E_TOUR_AUTO=1로 돌 때 앞 시나리오를 거치면 Studio 둘러보기가 화면을 가려서, 앞 시나리오 없이 혼자 돈다)
    const ctx = await b.newContext({ viewport: { width: 1440, height: 982 } }); const p = ready(await ctx.newPage());
    await p.goto(`${base}/login`); await p.fill('input[name=email]', 'samples@lefa.local'); await p.fill('input[name=password]', 'lefa-demo-1');
    await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/login')), p.click('button[type=submit]')]);
    await p.goto(`${base}/studio/media/new`);
    await h1(p).filter({ hasText: 'What do you want to start from?' }).waitFor();
    await p.getByRole('radio', { name: /Gingerbread/ }).first().check({ force: true });
    await p.getByRole('button', { name: 'Continue' }).click();
    await h1(p).filter({ hasText: 'What is the video for?' }).waitFor();
    await p.getByRole('radio', { name: /^Showcase/ }).check({ force: true });
    await p.getByRole('button', { name: 'Continue' }).click();
    await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
    await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
    const title = `Gingerbread · Tour ${RUN}`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/check$/);
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const project = `${base}/studio/media/projects/${id}`;

    // 2. 편집기를 처음 연다: 켜 두고 돌 때만 저절로 열린다 · 건너뛰면 다시 안 열린다
    await p.goto(`${project}/edit`); await h1(p).filter({ hasText: title }).waitFor(); await hydrated(p); await p.locator('.lf-mq-preview__cover').waitFor({ state: 'detached', timeout: 60000 });
    if (auto) {
      await tour(p).waitFor({ timeout: 8000 });
      expect(await tour(p).getByRole('button', { name: 'Next' }).evaluate((el) => el === document.activeElement), 'the focus did not move into the tour card');
      await tour(p).getByRole('button', { name: 'Skip tour' }).click(); await tour(p).waitFor({ state: 'detached' });
      await p.goto(`${project}/edit`); await h1(p).filter({ hasText: title }).waitFor(); await p.waitForTimeout(2500);
      expect(!(await tour(p).count()), 'the tour opened again after it was skipped');
    } else {
      await p.waitForTimeout(1500);
      expect(!(await tour(p).count()), 'the tour opened on its own although automatic opening is off');
    }

    // 3. ? : 말풍선 "Replay the tour · 9 steps", 위 막대에 늘 있다
    await replay(p).hover();
    await p.getByRole('tooltip').filter({ hasText: 'Replay the tour · 9 steps' }).waitFor({ timeout: 3000 });
    await p.mouse.move(700, 400);
    await replay(p).click(); await tour(p).waitFor({ timeout: 20000 });
    await step(p, 1, 9, 'Pick a template'); await ringOn(p, '.lf-ed5-col--left', 'the templates column');
    let c = await cardBox(p); let hole = await p.locator('.lf-spot__hole').boundingBox();
    expect(c.x >= hole.x + hole.width, 'the Templates card is not to the right of the column');
    expect(await tour(p).getByRole('button', { name: 'Back' }).count() === 0, 'Back shows on the first step');
    await shot(p, 'desk-1');
    await tour(p).getByRole('button', { name: 'Next' }).click();
    await step(p, 2, 9, 'Your video, live'); await ringOn(p, '.lf-ed5-preview .lf-mq-preview__wrap', 'the preview');
    await tour(p).getByRole('button', { name: 'Next' }).click();
    // 오른쪽 패널 다섯 묶음: 링은 머리글, 카드는 왼쪽
    for (const [i, [name, tid]] of [['Words', 'mi-words'], ['Look', 'mi-look'], ['Sound', 'mi-sound'], ['Format', 'mi-format'], ['Details', 'mi-details']].entries()) {
      await step(p, 3 + i, 9, name); await ringOn(p, `[data-testid="${tid}-toggle"]`, `the ${name} header`);
      c = await cardBox(p); hole = await p.locator('.lf-spot__hole').boundingBox();
      expect(c.x + c.width <= hole.x + 1, `the ${name} card is not to the left of its header`);
      if (name === 'Words') await shot(p, 'desk-words');
      await tour(p).getByRole('button', { name: 'Next' }).click();
    }
    await step(p, 8, 9, 'Need more control?'); await ringOn(p, '[data-testid="to-fine-tune"]', 'the Fine-tune button');
    c = await cardBox(p); expect(c.y + c.height <= 982 && c.y >= 0, 'the Fine-tune card is off the screen');
    await tour(p).getByRole('button', { name: 'Next' }).click();
    await step(p, 9, 9, 'Export'); await ringOn(p, '.lf-mle-scn-export', 'Export');
    c = await cardBox(p); hole = await p.locator('.lf-spot__hole').boundingBox(); const ex = await box(p, '.lf-mle-scn-export');
    expect(c.y >= hole.y + hole.height && Math.abs(c.x + c.width - (ex.x + ex.width)) <= 8, `the Export card is not below, on the right edge (${JSON.stringify(c)} vs ${JSON.stringify(ex)})`);
    expect(await tour(p).getByRole('button', { name: 'Done' }).count() === 1 && await tour(p).getByRole('button', { name: 'Next' }).count() === 0, 'the last button is not Done');
    await shot(p, 'desk-export');
    await axe(p, 'tour card on the dark editor');
    // 4. 키보드: ← 이전 · → 다음 · Tab은 카드 안 · Esc로 닫고 ?로 포커스가 돌아온다
    await p.keyboard.press('ArrowLeft'); await step(p, 8, 9, 'Need more control?');
    await p.keyboard.press('ArrowRight'); await step(p, 9, 9, 'Export');
    for (let i = 0; i < 6; i++) await p.keyboard.press('Tab');
    expect(await tour(p).evaluate((el) => el.contains(document.activeElement)), 'Tab moved the focus out of the tour card');
    await tour(p).getByRole('button', { name: 'Back' }).click(); await step(p, 8, 9, 'Need more control?');
    await p.keyboard.press('Escape'); await tour(p).waitFor({ state: 'detached' });
    expect(await replay(p).evaluate((el) => el === document.activeElement), 'the focus did not return to the ? button');
    // 끝까지 가서 Done
    await replay(p).click(); await tour(p).waitFor({ timeout: 20000 });
    for (let i = 0; i < 8; i++) await tour(p).getByRole('button', { name: 'Next' }).click();
    await tour(p).getByRole('button', { name: 'Done' }).click(); await tour(p).waitFor({ state: 'detached' });
    // 5. Fine-tune 모드에서 열어도 Template에서 시작한다 (갤러리와 Make it yours가 거기 있다)
    await p.getByRole('radiogroup', { name: 'Editor mode' }).getByRole('radio', { name: 'Fine-tune' }).click();
    await p.getByTestId('editor-preview').waitFor();
    await replay(p).click(); await tour(p).waitFor({ timeout: 20000 });
    await step(p, 1, 9, 'Pick a template');
    expect(await p.getByRole('radiogroup', { name: 'Editor mode' }).getByRole('radio', { name: 'Template' }).getAttribute('aria-checked') === 'true', 'the tour did not move the editor to Template');
    await p.keyboard.press('Escape'); await tour(p).waitFor({ state: 'detached' });

    // 6. 밝은 사이트 설정에서도 카드가 읽힌다 (편집기는 늘 어둡다)
    const storageState = await ctx.storageState();
    const light = await b.newContext({ storageState, viewport: { width: 1440, height: 982 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    await l.goto(`${project}/edit`); await h1(l).filter({ hasText: title }).waitFor(); await hydrated(l);
    await replay(l).click(); await tour(l).waitFor({ timeout: 20000 });
    await step(l, 1, 9, 'Pick a template'); await axe(l, 'tour card with the light site theme');
    const ring = await l.locator('.lf-spot__hole').evaluate((el) => getComputedStyle(el).outlineColor);
    expect(ring === 'rgb(245, 148, 92)', `the ring is ${ring}, not #F5945C`);
    await light.close();

    // 7. 휴대폰 390px: 5단계 시트 카드 · 카드 단추 48px · 가로 스크롤 없음 · 대상이 아래쪽이면 카드는 위로
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(`${project}/edit`); await h1(m).filter({ hasText: title }).waitFor(); await m.getByTestId('quick-preview').waitFor(); await hydrated(m);
    expect(await replay(m).evaluate((el) => Math.min(el.offsetHeight, el.offsetWidth)) >= 44, 'the ? button is under 44px on a phone');
    await replay(m).click(); await tour(m).waitFor({ timeout: 20000 }); // 무거운 3D 화면이 그려지는 동안 눌림이 늦게 먹을 수 있다
    const phoneSteps = [['Pick a template', 'top'], ['Your video, live', 'bottom'], ['Words, Look, Sound, Format', 'top'], ['Need more control?', 'bottom'], ['Export', 'bottom']];
    for (const [i, [name, at]] of phoneSteps.entries()) {
      await step(m, i + 1, 5, name);
      const cb = await cardBox(m);
      expect(at === 'top' ? cb.y < 422 : cb.y + cb.height > 422, `the phone card for “${name}” is on the ${at === 'top' ? 'bottom' : 'top'}, not the ${at}`);
      const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(over <= 1, `the phone is ${over}px wider than the screen during “${name}”`);
      for (const bn of await tour(m).locator('button').all()) { const bb = await bn.boundingBox(); expect(bb.height >= 47.5 && bb.width >= 47.5, `a phone tour button is ${bb.width} × ${bb.height}px, not 48 or more`); }
      if (i === 0) await axe(m, 'phone tour card');
      if (i < phoneSteps.length - 1) await tour(m).getByRole('button', { name: 'Next' }).click();
    }
    await shot(m, 'phone-export');
    await tour(m).getByRole('button', { name: 'Done' }).click(); await tour(m).waitFor({ state: 'detached' });
    await phone.close();

    // 8. 정리: 지우기
    await p.goto(project); await h1(p).filter({ hasText: title }).waitFor();
    await p.getByRole('button', { name: 'Delete' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
    await p.waitForURL(/\/studio\/media$/);
    await ctx.close();
    expect(a11y.length === 0, `accessibility:\n${a11y.join('\n')}`);
  },
};
