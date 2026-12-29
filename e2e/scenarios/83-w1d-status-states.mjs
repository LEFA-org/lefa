// Media Lab v2 · 프로젝트 상태 · 진입 · 예외 화면 (W1D — PRD 4.3 Project 상태, IA /studio/works/:id 진입, D4 MLST, PRD 5 접근성):
// Work editor Publish 탭의 "Make a promo"(IA v2 — 머리의 "Make a video"는 없어졌다) → 새 프로젝트 2단계(Setup)에 그 작품이 골라져 있다 → 만들면 개요에 Draft · 편집기 위 막대에도 같은 상태 →
// 같은 작품으로 다시 오면 "이미 있다" 안내 → 작품 페이지(주인)의 더 보기 메뉴에도 "Make an image or video" → 보관하면 기본 목록에서 빠지고 Archived 거르기에 → 되돌리기.
// 남의 · 없는 프로젝트는 Studio 틀 안에서 "You can’t open this project" · 화면 데이터를 못 읽으면 "This page didn’t load" → Try again.
// 움직임 줄이기: Media 화면의 옮겨 가기는 0s, 도는 표시는 2.4s로 천천히. 손가락 기기: 카드 메뉴 단추 44px. axe(다크 · 라이트, 심각 · 치명 0) · 휴대폰 390px.
// 꺼진 모습(E2E_MEDIA_V2=0): Work editor에 "Make a promo" · "Make a video"가 없고 작품 페이지에 "Make a video"가 없다
import { AxeBuilder } from '@axe-core/playwright';
import { toSource } from '../lib.mjs';

const RUN = Date.now().toString(36);
export default {
  name: 'Media Lab v2 status and states: Make a promo from a work, Draft/Archived status, no access and failed-load pages, reduced motion, touch targets',
  tags: ['media', 'studio', 'a11y', 'mobile'],
  async run({ p, b, base, expect, ready, artifacts }) {
    const on = process.env.E2E_MEDIA_V2 !== '0';
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/83-${n}.png`, fullPage: true }); };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const a11y = [];
    const axe = async (page, label) => {
      await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity));
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    // 내 작품 E2E Car (10-upload-publish가 올린 것)
    const workId = await (async () => {
      await p.goto(`${base}/studio/projects`);
      const href = await p.getByRole('link', { name: /E2E Car/ }).first().getAttribute('href');
      return /\/studio\/projects\/([0-9a-f-]{36})/.exec(href ?? '')?.[1];
    })();
    expect(!!workId, 'no E2E Car work to start from');

    if (!on) {
      await p.goto(`${base}/studio/projects/${workId}?tab=publish`); await p.locator('.lf-se__head, .lf-wk__head').waitFor();
      expect(await p.getByRole('link', { name: 'Make a video' }).count() === 0, 'Work editor shows “Make a video” while the switch is off');
      expect(await p.getByRole('button', { name: 'Make a promo' }).count() === 0, 'Work editor shows “Make a promo” while the switch is off');
      await p.goto(`${base}/projects/${workId}`); await p.getByRole('button', { name: 'More' }).last().click();
      expect(await p.getByRole('menuitem', { name: 'Make an image or video' }).count() === 0, 'the work page menu shows “Make an image or video” while the switch is off');
      await p.keyboard.press('Escape');
      return;
    }

    // 1. Work editor(머리에는 더 이상 영상 단추가 없다) → Publish 탭의 "Make a promo" → 새 프로젝트 2단계(Setup), E2E Car가 출처다
    await p.goto(`${base}/studio/projects/${workId}?tab=publish`); await p.locator('.lf-se__head, .lf-wk__head').waitFor();
    expect(await p.locator('.lf-se__headtools, .lf-wk__head').getByRole('link', { name: 'Make a video' }).count() === 0, 'the Work editor header still has “Make a video”');
    await p.getByRole('button', { name: 'Make a promo' }).click();
    await p.waitForURL((u) => u.pathname === '/studio/media/new' && u.searchParams.get('source') === 'work' && u.searchParams.get('work') === workId && u.searchParams.get('intent') === 'promo' && u.searchParams.get('origin') === 'publish');
    await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
    expect((await p.getByTestId('media-entry-source').innerText()).startsWith('From '), 'the work from the Work editor is not the source');
    const title = `E2E Car · W1D ${RUN}`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/);
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const overview = `${base}/studio/media/projects/${id}`;

    // 2. 개요: 상태 Draft (모델 준비됨 · 내보낸 것 없음), 연결한 작품 · 보관 단추
    await p.goto(overview); await h1(p).filter({ hasText: title }).waitFor();
    const stateOf = (page) => page.locator('[data-testid="project-state"] [data-state]').first().getAttribute('data-state');
    expect(await stateOf(p) === 'draft', `overview status is ${await stateOf(p)}, not draft`);
    expect(await p.getByRole('link', { name: 'Export it' }).count() === 1, 'the empty Exports panel has no way to export');
    await axe(p, 'dark overview (draft)');

    // 편집기 위 막대에도 같은 상태
    await p.goto(`${overview}/edit`); await p.locator('[data-testid="save-state"]').waitFor({ timeout: 20000 });
    expect(await stateOf(p) === 'draft', `editor status is ${await stateOf(p)}, not draft`);

    // 3. 같은 작품으로 다시 오면 이미 있는 프로젝트를 먼저 알린다
    await p.goto(`${base}/studio/media/new?source=work&work=${workId}`);
    const linked = p.locator('[data-testid="linked-projects"]'); await linked.waitFor();
    expect(await linked.getByRole('link', { name: `Open ${title}` }).count() === 1, `the linked project is not offered: ${await linked.innerText()}`);
    await axe(p, 'dark /studio/media/new (from a work)');

    // 4. 작품 페이지(주인)의 더 보기 메뉴
    await p.goto(`${base}/projects/${workId}`);
    await p.getByRole('button', { name: 'More' }).last().click();
    await p.getByRole('menuitem', { name: 'Make an image or video' }).click();
    await p.waitForURL((u) => u.pathname === '/studio/media/new' && u.searchParams.get('work') === workId);
    await toSource(h1(p));

    // 5. 보관 → 기본 목록에서 빠지고 Archived 거르기에 → 카드 메뉴로 되돌리기
    await p.goto(overview); await h1(p).filter({ hasText: title }).waitFor();
    await p.getByRole('button', { name: 'Archive' }).click();
    await p.getByText('Project archived').first().waitFor();
    await p.getByText('This project is archived').waitFor();
    expect(await stateOf(p) === 'archived', `after Archive the status is ${await stateOf(p)}`);
    await axe(p, 'dark overview (archived)');
    await p.goto(`${base}/studio/media`); await p.getByRole('heading', { name: 'Media', level: 1 }).waitFor();
    expect(await p.locator('.lf-mpcard', { hasText: title }).count() === 0, 'an archived project is still in the default list');
    await p.getByLabel('Status').selectOption('archived');
    await p.waitForURL(/status=archived/);
    const card = p.locator('.lf-mpcard', { hasText: title }); await card.waitFor();
    expect(await card.locator('[data-state="archived"]').count() === 1, 'the archived card has no Archived status');
    await axe(p, 'dark /studio/media?status=archived');
    await shot(p, 'archived');
    await card.getByRole('button', { name: `More for ${title}` }).click();
    await p.getByRole('menuitem', { name: 'Restore' }).click();
    await p.getByText('Project restored').first().waitFor();
    await p.goto(`${base}/studio/media`); await p.locator('.lf-mpcard', { hasText: title }).waitFor();
    expect(await p.locator('.lf-mpcard', { hasText: title }).locator('[data-state="draft"]').count() === 1, 'the restored project is not a draft');

    // 6. 없는 · 남의 프로젝트, 읽기 실패 (따로 연 탭 — 일부러 낸 네트워크 오류가 본 탭의 오류 기록에 섞이지 않게)
    const storageState = await p.context().storageState();
    const side = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
    const s = ready(await side.newPage());
    await s.goto(`${base}/studio/media/projects/00000000-0000-4000-8000-000000000000`);
    await s.getByText('You can’t open this project').waitFor({ timeout: 10000 });
    expect(await s.locator('.lf-studio__nav').count() > 0, 'the no-access page lost the Studio sidebar');
    expect(await s.getByRole('link', { name: 'Back to my Media' }).count() === 1, 'no way back to Media');
    await axe(s, 'dark no access');
    // 화면 데이터를 읽지 못하면(이 화면의 로더만 실패 — 서버 오류 · 연결 끊김) Studio 틀 안에서 "This page didn’t load" → Try again.
    // 연결이 통째로 끊기면 앱 전체(root)의 오류 화면이 먼저 받는다 — 여기서는 Media 화면의 몫만 본다
    await s.goto(overview); await h1(s).filter({ hasText: title }).waitFor();
    await s.route(/\/api\/load\/studio-media\?/, (r) => r.abort('internetdisconnected'));
    await s.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Media' }).click();
    await s.getByText('This page didn’t load').waitFor({ timeout: 10000 });
    expect(await s.locator('.lf-studio__nav').count() > 0, 'the failed-load page lost the Studio sidebar');
    expect(await s.locator('[data-testid="media-error"]').getAttribute('data-kind') === 'failed', 'the failed-load page is not marked failed');
    await axe(s, 'dark failed load');
    await s.unroute(/\/api\/load\/studio-media\?/);
    await s.getByRole('button', { name: 'Try again' }).click();
    await s.getByRole('heading', { name: 'Media', level: 1 }).waitFor({ timeout: 10000 });

    // 7. 움직임 줄이기: Media 화면의 옮겨 가기 0s, 도는 표시는 멈추지 않고 2.4s (줄이지 않으면 1s)
    const motion = () => s.evaluate(() => {
      const root = document.querySelector('.lf-mlist, .lf-mv2'); const spin = document.createElement('span'); spin.className = 'lf-spin'; root.append(spin);
      const btn = root.querySelector('.ult-button');
      const r = { spin: getComputedStyle(spin).animationDuration, button: btn ? getComputedStyle(btn).transitionDuration : null }; spin.remove(); return r;
    });
    const normal = await motion();
    await s.emulateMedia({ reducedMotion: 'reduce' });
    const reduced = await motion();
    expect(normal.spin === '1s' && reduced.spin === '2.4s', `spinner: ${normal.spin} → ${reduced.spin}`);
    expect(reduced.button !== null && reduced.button.split(',').every((d) => d.trim() === '0s'), `buttons still move with reduced motion: ${reduced.button} (normally ${normal.button})`);
    await side.close();

    // 8. 라이트 · 휴대폰 390px (손가락: 카드 메뉴 단추 44px, 가로로 넘치지 않는다)
    const light = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    for (const path of [`/studio/media/projects/${id}`, '/studio/media?status=draft', '/studio/media/projects/00000000-0000-4000-8000-000000000000']) {
      await l.goto(`${base}${path}`, { waitUntil: 'networkidle' }); await l.locator('main').first().waitFor();
      await axe(l, `light ${path}`);
    }
    await light.close();
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(`${base}/studio/media`, { waitUntil: 'networkidle' });
    const more = m.locator('.lf-mpcard', { hasText: title }).getByRole('button', { name: `More for ${title}` });
    await more.waitFor();
    const box = await more.boundingBox();
    expect(await m.evaluate(() => matchMedia('(pointer: coarse)').matches), 'the phone context is not a touch device');
    expect(box && box.width >= 44 && box.height >= 44, `the card menu button is ${box?.width}×${box?.height} on a touch screen`);
    for (const path of ['/studio/media', `/studio/media/projects/${id}`]) {
      await m.goto(`${base}${path}`, { waitUntil: 'networkidle' }); await h1(m).first().waitFor();
      const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(over <= 1, `${path} is ${over}px wider than the phone`);
    }
    await shot(m, 'phone');
    await phone.close();

    // 9. 정리: 만든 프로젝트를 지운다
    await p.goto(overview); await h1(p).filter({ hasText: title }).waitFor();
    await p.getByRole('button', { name: 'Delete' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
    await p.getByText('Project deleted').first().waitFor({ timeout: 10000 });

    expect(!a11y.length, `accessibility problems:\n${a11y.join('\n')}`);
  },
};
