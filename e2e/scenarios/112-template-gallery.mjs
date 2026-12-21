// Media Lab v2 편집기 D5 템플릿 갤러리 (ED01 · ED04 · ED11b · EDM01, MEDIA_LAB_V2): 내 작품(E2E Car)으로 프로젝트 →
// 카드 8장은 사람의 모델로 그린 그림(템플릿마다 다르다) · 이름 · 새 한 줄 · "20 s · 3 scenes", 고른 카드는 체크와 링, 라디오 그룹(←/→, Enter) →
// 카드를 누르면 확인창 없이 바로 적용하고 "무엇이 남고 무엇이 바뀌었는지" 토스트의 Undo → 단계 없는 파일(올린 모델)은 Assembly Preview가
// 이유 한 줄로 잠기고 눌러도 조용히 바뀌지 않는다 · 변환 중(상태를 되돌려 본다)에는 갤러리가 그대로 열리고 카드는 자리 표시 · 안내 글이 바뀐다 →
// 변환 중에 만든 프로젝트는 모델이 준비되면 "다시 적용" 토스트가 한 번만 물어보고 Apply template again이 적용한다 → 폰 390px: 미리보기 아래 가로 띠(스냅 스크롤 · 44px).
// axe(어둡게, 심각 · 치명 0). 끝나면 프로젝트를 지운다
import { AxeBuilder } from '@axe-core/playwright';
import { execFileSync } from 'node:child_process';
import { copyFile } from 'node:fs/promises';
import { toSource, sourceContinue } from '../lib.mjs';

const RUN = Date.now().toString(36);
export default {
  name: 'Media Lab D5 template gallery: cards drawn from the user’s model, radio keys, instant switch with an Undo toast, locked Assembly with a reason, converting placeholders, re-apply prompt, phone list',
  tags: ['media', 'studio', 'a11y', 'mobile', 'tplmerge'],
  async run({ p, b, base, model, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/112-${n}.png` }); };
    const a11y = [];
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => undefined))));
    const axe = async (page, label, scope) => {
      await settle(page);
      const ab = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']); if (scope) ab.include(scope);
      const r = await ab.analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const preview = (page) => page.getByTestId('quick-preview');
    const saved = (page) => page.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 15000 });
    const sql = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const card = (page, slug) => page.getByTestId(`tpl-card-${slug}`);
    const slugOf = (page) => page.getByTestId('tpl-card-cinematic-reveal').getAttribute('aria-checked');

    // 1. 새 프로젝트 (E2E Car · Showcase → Cinematic Reveal · 9:16 · 20 s) → 편집기 Template 모드. 템플릿을 고르지 않은 3D 모델 프로젝트의 기본은 Cinematic Assembly(65가 본다)라서,
    //    이 시나리오의 "지금 템플릿 = Cinematic Showcase" 전제(되돌리기 · 메모 · 다시 적용)가 그대로 맞게 ?template=으로 쇼케이스를 고른다
    await p.goto(`${base}/studio/media/new?template=cinematic-reveal`);
    await toSource(h1(p));
    await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
    await sourceContinue(p);
    await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
    await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
    await p.getByRole('radio', { name: '20 s', exact: true }).check({ force: true });
    const title = `E2E Car · Gallery ${RUN}`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/, { timeout: 30000 });
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const project = `${base}/studio/media/projects/${id}`;
    // WebGL 컨텍스트 · 모델 불러오기를 센다 (조립 미리보기 끊김 — 썸네일은 화면 밖 뷰어 하나를 같이 쓰고, 템플릿을 바꿔도 모델을 다시 불러오지 않는다)
    await p.addInitScript(() => {
      const W = (window.__gl = { created: 0, lost: 0, parts: 0 }); const seen = new WeakSet();
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
        const c = get.call(this, type, ...rest);
        if (c && /webgl/.test(String(type)) && !seen.has(c)) { seen.add(c); W.created++; this.addEventListener('webglcontextlost', () => { W.lost++; }); }
        return c;
      };
      const f0 = window.fetch;
      window.fetch = function (u, ...r) { if (/\/parts\.json/.test(String(u?.url ?? u))) W.parts++; return f0.call(this, u, ...r); };
    });
    const gl = (page) => page.evaluate(() => ({ ...window.__gl }));
    // 장면 띠 그림이 다 그려질 때까지 (before = 지난 그림들 — 주면 그것과 달라질 때까지)
    const stripDrawn = (page, before = null) => page.waitForFunction((was) => {
      const items = [...document.querySelectorAll('[data-testid="strip-scene"] .lf-ed5-strip__thumb')];
      const imgs = items.map((x) => x.querySelector('img'));
      return items.length > 0 && imgs.every((i) => i?.complete) && (was === null || imgs.map((i) => i.src).join(' ') !== was);
    }, before, { timeout: 60000 });
    const stripSrcs = (page) => page.evaluate(() => [...document.querySelectorAll('[data-testid="strip-scene"] img')].map((i) => i.src).join(' '));
    await p.goto(`${project}/edit`);

    // 2. 갤러리 (ED01): 8장은 라디오 하나(한 Tab), 고른 카드는 체크 · 링, 사람의 모델로 그린 그림이 템플릿마다 다르게 그려진다
    const gal = p.getByRole('radiogroup', { name: 'Templates' });
    await gal.getByRole('radio', { name: /Cinematic Showcase/ }).waitFor();
    expect(await card(p, 'cinematic-reveal').getAttribute('aria-checked') === 'true', 'the current template card is not marked');
    // Cinematic Assembly: 목록 맨 앞 카드 (3D 모델 프로젝트의 기본 템플릿), 갤러리 한 줄 · 이름 · 길이/장면 줄이 있다. 지금 템플릿이 아니니 체크는 없다
    expect(await gal.getByRole('radio').first().getAttribute('data-slug') === 'cinematic-assembly', 'Cinematic Assembly is not the first card in the gallery');
    const casText = await card(p, 'cinematic-assembly').innerText();
    expect(casText.includes('Cinematic Assembly') && casText.includes('Parts appear, light up and snap together.') && (process.env.E2E_TPL_V3 === '0' ? /\d+ s · 3 scenes/ : /\d+ s/).test(casText), `the Cinematic Assembly card reads: ${casText}`);
    expect(await card(p, 'cinematic-assembly').getAttribute('aria-checked') === 'false', 'the Cinematic Assembly card is marked while Cinematic Showcase is the template');
    // 템플릿 통합 A: 지운 두 템플릿은 목록에 없다 (6장 + Blank). 설명서 홍보 둘(Instructions Promo · Instructions Teaser)도 Cinematic Assembly로 대체되어 카드가 없다
    expect(await card(p, 'instructions-promo-light').count() === 0 && await card(p, 'instructions-promo').count() === 0, 'a retired Instructions template still has a card');
    expect(await card(p, 'satisfying-build').count() === 0 && await card(p, 'technical-showcase-light').count() === 0, 'a retired template still has a card');
    expect(await p.locator('h2').filter({ hasText: 'Templates' }).count() >= 1, 'no Templates heading');
    expect((await gal.getByRole('radio').filter({ hasText: /.+/ }).allInnerTexts()).some((x) => (process.env.E2E_TPL_V3 === '0' ? /20 s · 3 scenes/ : /20 s/).test(x)), 'the card meta line (seconds · scenes) is missing');
    await p.locator('.lf-mq-preview__cover').waitFor({ state: 'detached', timeout: 60000 }); // 모델을 다 불러왔다 → 그림을 그린다
    await p.waitForFunction(() => {
      const shots = [...document.querySelectorAll('.lf-c5-card__shot img')];
      return shots.length >= 4 && shots.every((i) => i.complete && i.naturalWidth > 40);
    }, null, { timeout: 60000 });
    const srcs = await p.evaluate(() => [...document.querySelectorAll('.lf-c5-card__shot img')].slice(0, 4).map((i) => i.currentSrc));
    expect(new Set(srcs).size >= 3, `the card pictures repeat one drawing: ${srcs.join(' ')}`);
    expect(await p.evaluate(() => [...document.querySelectorAll('.lf-c5-card')].every((b) => b.getBoundingClientRect().height >= 44)), 'a card is smaller than 44px');
    await shot(p, 'gallery');
    await axe(p, 'dark gallery', '.lf-ed5-col--left');
    // 미리보기 하나 + 썸네일(카드 · 장면 띠가 같이 쓰는) 하나 — 장면 띠가 그림마다 뷰어를 새로 만들지 않는다
    await stripDrawn(p);
    const gl0 = await gl(p); const strip0 = await stripSrcs(p);
    expect(gl0.created - gl0.lost <= 2 && gl0.parts <= 2, `the editor keeps ${gl0.created - gl0.lost} WebGL contexts and loaded the model ${gl0.parts} times: ${JSON.stringify(gl0)}`);

    // 3. 라디오 키: ←/→로 카드를 옮기고 Enter로 적용 (확인창은 없다 — 결정 1), 토스트의 Undo가 정확히 되돌린다
    await card(p, 'cinematic-reveal').focus();
    await p.keyboard.press('ArrowRight');
    expect(await p.evaluate(() => document.activeElement?.getAttribute('data-slug')) === 'hero-reveal', 'the arrow key did not move to the next card');
    await p.keyboard.press('Enter');
    const toast = p.locator('.ult-toast').filter({ hasText: 'Template changed to Model Tour' });
    await toast.waitFor();
    const said = await toast.innerText();
    // 토스트는 템플릿 이름만 (템플릿 통합 S0 · 설계 TPL01 — 남은 것 · 바뀐 것 요약은 뺐다), Undo는 남는다
    expect(!/Kept:|Changed:/.test(said) && /Undo/.test(said), `the switch toast says more than the template name: ${said}`);
    expect(await p.evaluate(() => document.activeElement?.closest('[role="dialog"]') === null), 'changing a template opened a dialog');
    await preview(p).and(p.locator('[data-template="hero-reveal"]')).waitFor();
    await saved(p);
    // 바꾼 뒤 장면 띠가 다시 그려져도 모델을 다시 불러오지 않는다 (같은 화면 밖 뷰어)
    await stripDrawn(p, strip0);
    const gl1 = await gl(p);
    expect(gl1.parts === gl0.parts && gl1.created - gl1.lost <= 2, `switching the template loaded the model again or opened a WebGL context: ${JSON.stringify({ gl0, gl1 })}`);
    await toast.getByRole('button', { name: 'Undo' }).click();
    await preview(p).and(p.locator('[data-template="cinematic-reveal"]')).waitFor();
    expect(await slugOf(p) === 'true', 'undo did not bring the template back');
    await saved(p);

    // 4. 다시 한 번 바로 적용 → Undo (Cinematic Assembly — 예전 Instructions Promo 자리)
    await card(p, 'cinematic-assembly').scrollIntoViewIfNeeded();
    await card(p, 'cinematic-assembly').click({ timeout: 10000 });
    await p.locator('.ult-toast').filter({ hasText: 'Template changed to Cinematic Assembly' }).waitFor();
    await p.locator('.ult-toast').filter({ hasText: 'Template changed to Cinematic Assembly' }).getByRole('button', { name: 'Undo' }).click();
    await preview(p).and(p.locator('[data-template="cinematic-reveal"]')).waitFor();

    // 4b. 새 프로젝트는 템플릿을 묻지 않는다 — 빈 프로젝트로 가는 길은 갤러리의 Blank 카드: 바로 적용되고 Undo가 되돌린다
    await card(p, 'blank').scrollIntoViewIfNeeded();
    expect(await card(p, 'blank').getAttribute('aria-checked') === 'false', 'the Blank card is marked while a template is chosen');
    await card(p, 'blank').click({ timeout: 10000 });
    const blankToast = p.locator('.ult-toast').filter({ hasText: 'Started again from one plain scene' });
    await blankToast.waitFor();
    expect(await card(p, 'blank').getAttribute('aria-checked') === 'true' && await slugOf(p) === 'false', 'the Blank card is not the chosen one after applying it');
    await blankToast.getByRole('button', { name: 'Undo' }).click();
    await preview(p).and(p.locator('[data-template="cinematic-reveal"]')).waitFor();
    expect(await slugOf(p) === 'true' && await card(p, 'blank').getAttribute('aria-checked') === 'false', 'undo did not bring Cinematic Showcase back from Blank');
    await saved(p);

    // 4b. 모델 정보가 오기 전에 Assembly Preview를 누르면 (편집기를 연 직후): 카드가 기다림을 알리고, 모델이 준비되면 그 템플릿 그대로 —
    //     모델 없이 만들어 Model Tour로 조용히 바뀌지 않는다. 모델을 끝내 불러오지 못하면 이유를 알리고 템플릿은 그대로
    //     (못 불러오는 경우는 parts.json 404로 흉내 낸다 — 실행기는 404를 페이지 오류로 세지 않는다)
    await saved(p);
    const gated = async (fail) => {
      let open; const gate = new Promise((r) => { open = r; });
      const parts = '**/api/revisions/*/parts.json';
      const hold = async (r) => { await gate; await (fail ? r.fulfill({ status: 404, body: 'x' }) : r.continue()).catch(() => {}); };
      await p.route(parts, hold);
      await p.goto(`${project}/edit`); await h1(p).filter({ hasText: title }).waitFor({ timeout: 15000 });
      await card(p, 'assembly-preview').scrollIntoViewIfNeeded();
      await card(p, 'assembly-preview').click({ timeout: 10000 });
      await p.getByTestId('tpl-pending').waitFor();
      expect(await card(p, 'assembly-preview').getAttribute('aria-busy') === 'true', 'the waiting card is not marked busy');
      expect(await slugOf(p) === 'true', 'the template changed before the model was ready');
      open(); // 결과를 본 뒤 길을 푼다 (먼저 풀면 막아 둔 요청이 그냥 통과한다)
      return () => p.unroute(parts, hold);
    };
    const free1 = await gated(false);
    await p.locator('.ult-toast').filter({ hasText: 'Template changed to Assembly Preview' }).waitFor({ timeout: 30000 });
    await preview(p).and(p.locator('[data-template="assembly-preview"]')).waitFor();
    expect(await p.getByText('Template changed to Model Tour').count() === 0, 'Assembly Preview turned into Model Tour');
    expect(await p.getByTestId('tpl-pending').count() === 0, 'the card still says it is waiting');
    await free1();
    await p.locator('.ult-toast').filter({ hasText: 'Template changed to Assembly Preview' }).getByRole('button', { name: 'Undo' }).click();
    await preview(p).and(p.locator('[data-template="cinematic-reveal"]')).waitFor();
    await saved(p);
    const free2 = await gated(true);
    await p.locator('.ult-toast').filter({ hasText: 'Couldn’t read your 3D model, so the template stayed the same.' }).waitFor({ timeout: 30000 });
    expect(await slugOf(p) === 'true' && await p.getByTestId('tpl-pending').count() === 0, 'a failed model load still changed the template or left the card waiting');
    expect(await p.getByText(/Template changed to/).count() === 0, 'a failed model load changed the template');
    await free2();

    // 4d. 기다리는 템플릿이 있을 때 Blank 카드를 누르면 Blank가 이기고 기다림은 취소된다 (모델이 나중에 와도 Assembly Preview로 바뀌지 않는다)
    { let open; const gate = new Promise((r) => { open = r; });
      const parts = '**/api/revisions/*/parts.json';
      const hold = async (r) => { await gate; await r.continue().catch(() => {}); };
      await p.route(parts, hold);
      await p.goto(`${project}/edit`); await h1(p).filter({ hasText: title }).waitFor({ timeout: 15000 });
      await card(p, 'assembly-preview').scrollIntoViewIfNeeded();
      await card(p, 'assembly-preview').click({ timeout: 10000 });
      await p.getByTestId('tpl-pending').waitFor();
      await card(p, 'blank').scrollIntoViewIfNeeded();
      await card(p, 'blank').click({ timeout: 10000 });
      await p.locator('.ult-toast').filter({ hasText: 'Started again from one plain scene' }).waitFor();
      expect(await p.getByTestId('tpl-pending').count() === 0 && await card(p, 'assembly-preview').getAttribute('aria-busy') === null, 'Blank did not cancel the waiting template');
      open(); await p.waitForTimeout(3000); // 모델이 온 뒤에도
      expect(await p.getByText('Template changed to Assembly Preview').count() === 0 && await card(p, 'blank').getAttribute('aria-checked') === 'true', 'the waiting template still applied after Blank');
      await p.unroute(parts, hold);
      await p.locator('.lf-ed5-top').getByRole('button', { name: 'Undo' }).click(); // 토스트(8초)는 모델을 기다리는 사이 닫힐 수 있다 — 위 막대의 Undo가 같은 한 단계
      await preview(p).and(p.locator('[data-template="cinematic-reveal"]')).waitFor();
      await saved(p);
    }

    // 4c. 모델 장면이 없는 프로젝트 (사진 장면만 + 모델 자산 — 개요의 "Add a 3D model" · Fine-tune에서 장면을 모두 사진으로 바꾼 것): 미리보기는 모델을 불러오지 않는다.
    //     템플릿을 누르면 기다림이 끝없이 남지 않고 적용된다 (모델 정보는 따로 읽는다 — Assembly Preview도 실제 단계로)
    const photoScenes = async () => {
      sql(`update media_projects set snapshot = jsonb_set(snapshot, '{scenes}', (select jsonb_agg(sc || '{"kind":"media","assetRefs":[],"animationTracks":[],"mediaMotion":null}'::jsonb) from jsonb_array_elements(snapshot->'scenes') sc)) where id = '${id}'`);
      await p.goto(`${project}/edit`); await h1(p).filter({ hasText: title }).waitFor({ timeout: 15000 });
      await p.getByTestId('strip-scene').first().waitFor();
      expect(await p.evaluate(() => !document.querySelector('[data-testid="strip-scene"] img')), 'the project still has model scenes');
    };
    for (const [slug, name] of [['hero-reveal', 'Model Tour'], ['assembly-preview', 'Assembly Preview']]) {
      await photoScenes();
      await card(p, slug).scrollIntoViewIfNeeded();
      await card(p, slug).click({ timeout: 10000 });
      await p.locator('.ult-toast').filter({ hasText: `Template changed to ${name}` }).waitFor({ timeout: 20000 });
      await preview(p).and(p.locator(`[data-template="${slug}"]`)).waitFor();
      expect(await p.getByTestId('tpl-pending').count() === 0 && (await p.getByTestId('tpl-pending-status').innerText()) === '', `${name} left the card waiting`);
      expect(await p.getByText(/Couldn’t read|taking too long|Template changed to Model Tour/).count() === (slug === 'hero-reveal' ? 1 : 0), `${name}: a no-model-scene project showed a model error or another template`);
      await saved(p);
    }
    await card(p, 'cinematic-reveal').scrollIntoViewIfNeeded(); await card(p, 'cinematic-reveal').click({ timeout: 10000 });
    await preview(p).and(p.locator('[data-template="cinematic-reveal"]')).waitFor();
    await saved(p);

    // 5. 단계 없는 파일 (올린 모델): Assembly Preview는 잠기고 이유 한 줄("This file has 0 steps."까지)이 읽힌다. 눌러도 조용히 다른 템플릿이 되지 않는다
    const noSteps = `${artifacts}/112-nosteps.ldr`;
    const raw = await import('node:fs/promises').then((fs) => fs.readFile(model, 'utf8'));
    await import('node:fs/promises').then((fs) => fs.writeFile(noSteps, raw.split('\n').filter((l) => !/\bSTEP\b/.test(l)).join('\n')));
    const upFile = `${artifacts}/112-nosteps-${RUN}.ldr`; await copyFile(noSteps, upFile);
    await p.goto(`${base}/studio/media/new?template=cinematic-reveal`); // 올린 모델의 기본도 Cinematic Assembly — 아래 "조용히 바뀌지 않는다 · 메모"가 쇼케이스 기준이라 쇼케이스를 고른다
    await toSource(h1(p));
    await p.getByRole('radio', { name: /Upload a model/ }).check({ force: true });
    await p.getByTestId('mv2-model-input').setInputFiles(upFile);
    await sourceContinue(p);
    await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
    await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
    await p.getByRole('radio', { name: '20 s', exact: true }).check({ force: true });
    const title2 = `E2E NoSteps ${RUN} · Reel`;
    await p.getByLabel('Project name').fill(title2);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/check\?auto=1$/, { timeout: 30000 });
    const id2 = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    await p.goto(`${base}/studio/media/projects/${id2}/edit`);
    await p.getByTestId('tpl-card-assembly-preview').waitFor();
    const asm = card(p, 'assembly-preview');
    expect(await asm.getAttribute('data-locked') !== undefined, 'Assembly Preview is not locked for a file without build steps');
    expect(await asm.getAttribute('aria-disabled') === 'true', 'the locked card reads as disabled');
    const why = await asm.evaluate((e) => e.getAttribute('aria-describedby') && document.getElementById(e.getAttribute('aria-describedby'))?.innerText);
    expect(why && /Needs build steps/.test(why), `the locked card has no reason line: ${why}`);
    // Build Story (S14)도 같은 이유로 잠긴다 — 단계를 지어내지 않는다 (카드가 있을 때: MEDIA_TEMPLATES_V3)
    const story = card(p, 'build-story');
    if (await story.count()) {
      expect(await story.getAttribute('aria-disabled') === 'true', 'Build Story is not locked for a file without build steps');
      const whyStory = await story.evaluate((e) => e.getAttribute('aria-describedby') && document.getElementById(e.getAttribute('aria-describedby'))?.innerText);
      expect(whyStory && /Needs build steps/.test(whyStory), `the locked Build Story card has no reason line: ${whyStory}`);
    }
    // 눌러도 조용히 바뀌지 않는다 (화면 아래라 스크롤 없이 보낸다)
    await asm.dispatchEvent('click');
    await p.waitForTimeout(400);
    expect(await p.evaluate(() => document.activeElement?.closest('[role="dialog"]') === null), 'clicking a locked card opened a dialog');
    expect(await card(p, 'cinematic-reveal').getAttribute('aria-checked') === 'true', 'the template changed quietly');
    // 메모 한 줄 (할 일 4): 단계가 없어 디테일이 건너뛰어졌다 — 선택된 카드 아래
    await p.getByTestId('tpl-memo').waitFor();
    expect(/submodels|outside|real order/.test(await p.getByTestId('tpl-memo').innerText()), `the memo line under the chosen card: ${await p.getByTestId('tpl-memo').innerText()}`);

    // 6. 변환 중 (ED04): 버전 상태를 되돌려 본다 — 갤러리는 그대로 쓸 수 있고, 카드는 자리 표시 + "모델이 준비되면 그림이 그려져요"
    { const [rv] = sql(`select model_revision_id from media_projects where id = '${id2}'`).split('\n'); const before = sql(`select status::text from revisions where id = '${rv}'`);
      sql(`update revisions set status = 'converting' where id = '${rv}'`);
      await p.reload(); await h1(p).filter({ hasText: title2 }).waitFor({ timeout: 15000 });
      await gal.getByRole('radio', { name: /Cinematic Showcase/ }).waitFor();
      expect(await p.getByText('Your model is still converting. You can pick a template now.').count() === 1, 'no converting note while the model is converting');
      const st = await p.evaluate(() => [...document.querySelectorAll('.lf-c5-card:not([data-slug="blank"]) .lf-c5-card__shot')].map((s) => s.dataset.state));
      expect(st.every((x) => x === 'empty' || x === 'idle' || x === 'pending'), `the converting gallery renders real pictures: ${st.join(', ')}`);
      expect((await card(p, 'cinematic-assembly').innerText()).includes('Render comes when your model is ready.'), 'no placeholder note on the cards while converting');
      await card(p, 'hero-reveal').scrollIntoViewIfNeeded();
      await card(p, 'hero-reveal').click({ timeout: 10000 });
      await p.waitForTimeout(600);
      expect(await p.getByText('Template changed to Model Tour').count() === 1, 'the gallery is not usable while converting');
      await p.locator('.ult-toast').filter({ hasText: 'Template changed to Model Tour' }).getByRole('button', { name: 'Undo' }).click();
      sql(`update revisions set status = '${before}' where id = '${rv}'`);
      await p.reload(); await h1(p).filter({ hasText: title2 }).waitFor({ timeout: 15000 });
    }
    await axe(p, 'dark converting gallery');

    // 7. 변환이 끝난 뒤 묻기 (결정 9): 변환 중에 만든 표시를 넣고 열면 "Apply the template again?" — Apply template again이 같은 템플릿으로 다시
    { sql(`update media_projects set snapshot = jsonb_set(snapshot, '{direction}', jsonb_set(coalesce(snapshot->'direction', '{"frontYawDeg":null}'::jsonb), '{builtWhileConverting}', 'true'::jsonb), true) where id = '${id}'`);
      await p.goto(`${project}/edit`); await h1(p).filter({ hasText: title }).waitFor({ timeout: 15000 });
      const ask = p.locator('.ult-toast').filter({ hasText: 'The model is ready. Apply the template again?' });
      await ask.waitFor(); await axe(p, 'dark re-apply toast');
      await ask.getByRole('button', { name: 'Apply template again' }).click();
      await p.locator('.ult-toast').filter({ hasText: 'Template changed to Cinematic Showcase' }).waitFor();
      await saved(p);
      await p.reload(); await h1(p).filter({ hasText: title }).waitFor({ timeout: 15000 });
      expect(await p.getByText('The model is ready. Apply the template again?').count() === 0, 'the re-apply prompt asks again after it was applied');
      // 닫기로 닫으면 이번 열기에서는 묻지 않는다
      sql(`update media_projects set snapshot = jsonb_set(snapshot, '{direction}', jsonb_set(coalesce(snapshot->'direction', '{"frontYawDeg":null}'::jsonb), '{builtWhileConverting}', 'true'::jsonb), true) where id = '${id}'`);
      await p.reload(); await h1(p).filter({ hasText: title }).waitFor({ timeout: 15000 });
      await p.locator('.ult-toast').filter({ hasText: 'The model is ready. Apply the template again?' }).getByRole('button').last().click(); // 닫기
      await p.waitForTimeout(100);
      expect(await p.getByText('Apply template again').count() === 0, 'the prompt stays after closing');
    }

    // 8. 폰 390px (EDM01): 미리보기 아래 세로 리스트 — 한 줄에 썸네일 · 이름 · 길이, 44px, 화면은 가로로 넘치지 않는다
    const storageState = await p.context().storageState();
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(`${project}/edit`); await h1(m).first().waitFor();
    await preview(m).waitFor();
    // 다시 적용 토스트(닫히지 않는다)가 폰의 아래 탭 줄을 가린다 — 먼저 닫는다
    const ask = m.locator('.ult-toast').filter({ hasText: 'The model is ready. Apply the template again?' });
    if (await ask.count()) { await ask.first().getByRole('button').last().click(); await ask.first().waitFor({ state: 'detached' }).catch(() => {}); }
    const V3 = process.env.E2E_TPL_V3 !== '0';
    if (!V3) {
      await m.getByTestId('tpl-card-cinematic-reveal').first().waitFor();
      const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(over <= 1, `the phone editor is ${over}px wider than the phone`);
      const tplList = m.locator('.lf-c5-gal');
      await tplList.waitFor();
      const wide = await m.evaluate(() => [...document.querySelectorAll('.lf-c5-gal')].filter((el) => el.scrollWidth > el.clientWidth).length);
      expect(wide === 0, 'a template list scrolls sideways');
      const small = await m.evaluate(() => [...document.querySelectorAll('.lf-c5-gal button')].filter((e) => { const r = e.getBoundingClientRect(); return r.height < 44 || r.width < 44; }).length);
      expect(small === 0, `${small} list cards are smaller than 44px`);
      await settle(m);
      const over2 = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(over2 <= 1, 'a list row made the phone page wider');
      await axe(m, 'phone gallery');
      await shot(m, 'phone-list');
    } else {
      // 새 화면(MEDIA_TEMPLATES_V3): 폰은 미리보기 + 아래 탭이라 목록은 Template 시트 하나다 (칩 · 구역 · 카드 — 자세한 건 174)
      const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(over <= 1, `the phone editor is ${over}px wider than the phone`);
    }
    // "Template" 탭의 시트도 같은 카드를 쓴다
    await m.getByRole('button', { name: 'Template', exact: true }).click();
    const sheet = m.getByRole('dialog', { name: V3 ? 'Templates' : 'Template' });
    await sheet.getByTestId('tpl-card-cinematic-assembly').waitFor();
    if (V3) {
      await settle(m);
      const small = await sheet.evaluate((el) => [...el.querySelectorAll('.lf-c5-card')].filter((e) => { const r = e.getBoundingClientRect(); return r.height < 44 || r.width < 44; }).length);
      expect(small === 0, `${small} sheet cards are smaller than 44px`);
      await axe(m, 'phone gallery sheet'); await shot(m, 'phone-list');
    }
    await sheet.getByTestId('tpl-card-cinematic-assembly').click({ timeout: 10000 });
    // 바뀌었다는 알림이 아래쪽에서 올라와 Done 버튼을 덮는다 (마우스가 위에 있으면 알림이 안 닫혀 영영 못 누른다) — 알림이 뜬 뒤 닫고 Done을 누른다
    const changed = m.locator('.ult-toast').filter({ hasText: 'Template changed to Cinematic Assembly' });
    await changed.waitFor({ timeout: 30000 }); await changed.getByRole('button', { name: 'Dismiss notification' }).click(); await changed.waitFor({ state: 'detached' });
    await sheet.getByRole('button', { name: 'Done' }).click();
    await preview(m).and(m.locator('[data-template="cinematic-assembly"]')).waitFor();
    await saved(m);
    await phone.close();

    // 9. 정리: 두 프로젝트를 지운다 (개요의 Delete — 업로드한 숨은 작품을 남기지 않게)
    for (const pid of [id2, id]) {
      await p.goto(`${base}/studio/media/projects/${pid}`); await h1(p).filter({ hasText: /E2E/ }).waitFor();
      await p.getByRole('button', { name: 'Delete' }).click();
      await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
      await p.waitForURL((u) => !u.pathname.includes(pid), { timeout: 15000 });
    }

    expect(!a11y.length, `accessibility problems: ${a11y.join(' · ')}`);
  },
};
