// Media Lab v2 · slice 1 (D4 MLS01 ~ MLS04, MEDIA_LAB_V2): 빈 내 Media → 새 프로젝트 2단계(Source → Setup, 목적 · 로고 · 템플릿 고르기 없음. 내 작품 E2E Car, Back을 눌러도 고른 것이 남는다) → 바로 편집기 →
// 파일 확인(실제 변환 상태, 직접 열기) → 개요 → 이름 바꾸기 → 복제 → 지우기. 다른 계정(samples)은 그 프로젝트를 열 수 없다(404) · 목록에도 없다.
// axe(라이트 · 다크, 심각 · 치명 0) · 휴대폰 390px에서 가로로 넘치지 않는다.
// 꺼진 모습: E2E_MEDIA_V2=0 pnpm e2e:isolated --only 65-media-projects — /studio/media는 지금의 목록, 새 경로는 404
import { AxeBuilder } from '@axe-core/playwright';
import { toSource, sourceContinue } from '../lib.mjs';

const RUN = Date.now().toString(36);
export default {
  name: 'Media Lab v2 projects: new project from my work, check, overview, rename, duplicate, delete; others get 404',
  tags: ['media', 'studio', 'a11y', 'mobile', 'tplmerge'],
  async run({ p, b, base, expect, ready, artifacts }) {
    const on = process.env.E2E_MEDIA_V2 !== '0';
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/65-${n}.png`, fullPage: true }); };
    if (!on) {
      await p.goto(`${base}/studio/media`); await p.getByRole('heading', { name: 'Media', level: 1 }).waitFor();
      expect(await p.getByRole('link', { name: 'New media' }).count() > 0, 'the current Media list is gone while the switch is off');
      expect(await p.getByRole('link', { name: 'New project' }).count() === 0, 'projects show while the switch is off');
      await p.goto(`${base}/studio/media/new`); await p.getByRole('heading', { name: 'Pick a work', level: 1 }).waitFor();
      await p.goto(`${base}/studio/media/projects/00000000-0000-4000-8000-000000000000`);
      await p.getByText('Page not found').first().waitFor({ timeout: 10000 });
      return;
    }
    const a11y = [];
    const axe = async (page, label) => {
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const h1 = (page) => page.getByRole('heading', { level: 1 });

    // 1. 빈 내 Media (MLS01c) — 프로젝트가 없다. 앞 시나리오(52 · 60)가 만든 것이 있으면 빈 화면 대신 탭과 "New project" 카드
    await p.goto(`${base}/studio/media`);
    await p.getByRole('heading', { name: 'Make your first video' }).or(p.locator('.lf-mpnew')).first().waitFor({ timeout: 15000 });
    const before = await p.locator('.lf-mpcard').count(); // 앞 시나리오(60)가 만든 프로젝트가 이미 있을 수 있다 — 아래 개수는 이 값에서 센다
    expect(await p.locator('.lf-studio__nav [aria-current="page"]').innerText() === 'Media Lab', 'the Studio sidebar does not mark Media Lab');
    await axe(p, 'dark /studio/media (empty)');

    // 템플릿 화면의 "Use template"(?template=)은 그 템플릿으로 만든다 (목적을 묻지 않는다) — 만든 뒤 개요에서 확인하고 지운다.
    // 3D 모델이 있는 작품의 기본이 Cinematic Assembly라서, ?template=이 정말 읽히는지는 기본이 아닌 Cinematic Showcase로 확인하고,
    // 지운 옛 주소(instructions-promo-light, 예전 "Use template: Instructions Promo")는 Cinematic Assembly로 열리는지 본다
    for (const [slug, name] of [['cinematic-reveal', 'Cinematic Showcase'], ['instructions-promo-light', 'Cinematic Assembly']]) {
      await p.goto(`${base}/studio/media/new?template=${slug}`);
      await toSource(h1(p));
      await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
      await sourceContinue(p);
      await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
      await p.getByLabel('Project name').fill(`E2E Car · Tpl ${RUN}`);
      await p.getByRole('button', { name: 'Create project' }).click();
      await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/);
      const tplUrl = `${base}/studio/media/projects/${/projects\/([0-9a-f-]{36})/.exec(p.url())[1]}`;
      await p.goto(tplUrl); await h1(p).filter({ hasText: `E2E Car · Tpl ${RUN}` }).waitFor();
      expect((await p.locator('dl.lf-mfacts').innerText()).includes(name), `“Use template: ${slug}” did not make ${name}`);
      await p.getByRole('button', { name: 'Delete' }).click();
      await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
      await p.waitForURL(/\/studio\/media$/);
    }

    // 2. 새 프로젝트: Source → Type → Setup (MLS02) — 목적 · 로고 · 템플릿 카드가 없다
    await p.goto(`${base}/studio/media`);
    await p.getByRole('link', { name: 'New project' }).first().click(); await p.waitForURL(/\/studio\/media\/new$/);
    await toSource(h1(p));
    expect(!(await p.getByRole('radio', { name: /Upload a model/ }).isDisabled()), 'Upload a model is off (76-media-model-upload covers the upload)');
    await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
    await axe(p, 'dark /studio/media/new (source)');
    await sourceContinue(p);
    await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
    const name = p.getByLabel('Project name');
    expect(await name.inputValue() === 'E2E Car', `the name is not filled in: ${await name.inputValue()}`);
    const stepNames = (await p.locator('.lf-mwiz__steps li').allInnerTexts()).map((x) => x.replace(/^\d\s*/, '').trim());
    expect(stepNames.join(',') === 'Source,Type,Setup', `the steps are not Source, Type and Setup: ${stepNames}`);
    expect(await p.getByText('What is the video for?').count() === 0 && await p.getByTestId('wizard-logo').count() === 0 && await p.locator('.lf-mwiz__tpl').count() === 0, 'Purpose, logo or template picking is still on the wizard');
    // Back을 눌러도 고른 것은 남는다
    await p.getByRole('button', { name: 'Back' }).first().click();
    await toSource(h1(p));
    expect(await p.getByRole('radio', { name: /E2E Car/ }).first().isChecked(), 'the work was forgotten after Back');
    await sourceContinue(p);
    await p.getByRole('radio', { name: /^4:5/ }).check({ force: true });
    await p.getByRole('radio', { name: '10 s', exact: true }).check({ force: true });
    const title = `E2E Car · Feed ${RUN}`;
    await name.fill(title);
    await axe(p, 'dark /studio/media/new (setup)');
    await shot(p, 'setup');
    await p.getByRole('button', { name: 'Create project' }).click();
    // 모델이 있으면 파일 확인(/check?auto=1)을 지나지만 경고가 없으면 저절로 편집기로 (replace — 뒤로 가면 새 프로젝트 화면)
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/);
    await p.goBack(); await p.waitForURL(/\/studio\/media\/new$/);
    await p.goForward(); await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/);
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];

    // 3. 파일 확인 (MLS03): 실제 변환 결과 — E2E Car는 변환이 끝난 모델. 주소로 열면 저절로 넘어가지 않는다
    await p.goto(`${base}/studio/media/projects/${id}/check`);
    await h1(p).filter({ hasText: /Your model is ready/ }).waitFor({ timeout: 20000 });
    const found = await p.locator('#mc-found').locator('..').innerText();
    expect(/Model read/.test(found), `no model result: ${found}`);
    await axe(p, 'dark check');
    await shot(p, 'check');
    await p.getByRole('link', { name: 'Continue' }).click(); await p.waitForURL(new RegExp(`/studio/media/projects/${id}/edit$`)); // Continue = 편집기
    await p.goto(`${base}/studio/media/projects/${id}`);

    // 4. 개요 (MLS04)
    await h1(p).filter({ hasText: title }).waitFor();
    const details = await p.locator('dl.lf-mfacts').innerText(); // 템플릿을 고르지 않은 3D 모델 프로젝트의 기본 = Cinematic Assembly (예전엔 Cinematic Showcase)
    expect(details.includes('4:5') && details.includes('10 s') && details.includes('Cinematic Assembly') && /v\d+ · locked/.test(details), `details: ${details}`);
    expect((await p.locator('#mp-work').locator('..').innerText()).includes('E2E Car'), 'the linked work is missing');
    expect(await p.getByRole('link', { name: 'Make an image or video' }).count() === 1, 'no way to make an image or video from the project');
    await axe(p, 'dark overview');

    // 5. 이름 바꾸기
    const renamed = `${title} v2`;
    await p.getByRole('button', { name: 'Rename' }).click();
    const dlg = p.getByRole('dialog');
    await dlg.getByLabel('Project name').fill(renamed); await dlg.getByRole('button', { name: 'Save' }).click();
    await h1(p).filter({ hasText: renamed }).waitFor();

    // 6. 다른 계정은 열 수 없다 (404) · 목록에도 없다
    const other = await b.newContext({ viewport: { width: 1440, height: 900 } }); const q = ready(await other.newPage());
    await q.goto(`${base}/login`); await q.fill('input[name=email]', 'samples@lefa.local'); await q.fill('input[name=password]', 'lefa-demo-1');
    await Promise.all([q.waitForURL((u) => !u.pathname.startsWith('/login')), q.click('button[type=submit]')]);
    for (const path of [`/studio/media/projects/${id}`, `/studio/media/projects/${id}/check`]) {
      await q.goto(`${base}${path}`); await q.getByText('You can’t open this project').first().waitFor({ timeout: 10000 }); // MLST "No access" (W1D)
      expect(!(await q.locator('main').innerText()).includes(renamed), `${path} shows the project to another account`);
    }
    await q.goto(`${base}/studio/media`, { waitUntil: 'networkidle' });
    expect(!(await q.locator('main').innerText()).includes(renamed), 'another account sees the project in its list');
    await other.close();

    // 7. 복제 → 복제본의 개요, 목록에 둘
    await p.getByRole('button', { name: 'Duplicate' }).click();
    await h1(p).filter({ hasText: `${renamed} (copy)` }).waitFor();
    const copyUrl = p.url(); expect(!copyUrl.includes(id), 'Duplicate did not open the copy');
    await p.goto(`${base}/studio/media`);
    await p.getByRole('heading', { name: 'Media', level: 1 }).waitFor();
    expect(await p.locator('.lf-mpcard').count() === before + 2, `expected ${before + 2} project cards, got ${await p.locator('.lf-mpcard').count()}`);
    await axe(p, 'dark /studio/media (projects)');
    await shot(p, 'list');

    // 8. 라이트 · 휴대폰 390px
    const storageState = await p.context().storageState();
    const light = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    for (const path of ['/studio/media', `/studio/media/projects/${id}`, `/studio/media/projects/${id}/check`, '/studio/media/new']) {
      await l.goto(`${base}${path}`, { waitUntil: 'networkidle' }); await h1(l).first().waitFor();
      await axe(l, `light ${path}`);
    }
    await light.close();
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    for (const path of ['/studio/media', `/studio/media/projects/${id}`, `/studio/media/projects/${id}/check`, '/studio/media/new']) {
      await m.goto(`${base}${path}`, { waitUntil: 'networkidle' }); await h1(m).first().waitFor();
      const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(over <= 1, `${path} is ${over}px wider than the phone`);
    }
    await shot(m, 'mobile-new');
    await phone.close();

    // 9. 지우기: 복제본은 개요에서, 원래 것은 목록의 카드 메뉴에서 (확인 대화상자)
    await p.goto(copyUrl); await h1(p).filter({ hasText: '(copy)' }).waitFor();
    await p.getByRole('button', { name: 'Delete' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
    await p.waitForURL(/\/studio\/media$/);
    await p.getByRole('button', { name: `More for ${renamed}` }).click();
    await p.getByRole('menuitem', { name: 'Delete' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
    await p.getByText('Project deleted').first().waitFor({ timeout: 10000 });
    await p.waitForFunction((n) => document.querySelectorAll('.lf-mpcard').length === n, before, { timeout: 10000 });
    await p.goto(`${base}/studio/media/projects/${id}`); await p.getByText('You can’t open this project').first().waitFor({ timeout: 10000 });

    expect(!a11y.length, `accessibility problems:\n${a11y.join('\n')}`);
  },
};
