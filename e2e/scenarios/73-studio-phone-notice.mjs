// 휴대폰으로 Media 편집기(/studio/media/projects/:id/edit)를 열면 "컴퓨터에서 쓰기 좋아요" 모달 (role=dialog):
// Got it · Esc로 닫으면 다시 열어도 안 뜬다(이 기기 30일 — 지나면 다시). 저장소를 못 써도 화면은 그려진다.
// Studio의 다른 화면(대시보드 · 작품 · 미디어 목록)에는 휴대폰에서도 안 뜬다 — 작품 등록은 폰에서도 끝낼 수 있어야 한다. 큰 화면에서는 어디에서도 안 뜬다.
// axe(모달만, 라이트 · 다크, 심각 · 치명 0) · 44px 버튼 · 열리면 초점이 모달 안.
// E2E 기본 컨텍스트는 이 모달을 이미 닫은 것으로 시작한다(run.mjs) — 여기서는 showPhoneNotice: true로 켠다
import { AxeBuilder } from '@axe-core/playwright';

const TITLE = 'Studio works best on a computer';
const KEY = 'lefa.studioPhoneNotice.v1';
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

export default {
  name: 'The Media editor on a phone shows a dismissible “works best on a computer” modal; other Studio screens and desktop never do',
  tags: ['studio', 'mobile', 'a11y'],
  async run({ p, b, base, expect, ready, artifacts }) {
    const RUN = Date.now().toString(36);
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/73-${n}.png`, fullPage: true }); };

    // 0. 편집기를 열 프로젝트 하나 (67과 같은 길: 내 작품 E2E Car)
    await p.goto(`${base}/studio/media/new`);
    await h1(p).filter({ hasText: 'What do you want to start from?' }).waitFor();
    await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
    await p.getByRole('button', { name: 'Continue' }).click();
    await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
    await p.getByLabel('Project name').fill(`E2E Car · Phone notice ${RUN}`);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/);
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const EDIT = `/studio/media/projects/${id}/edit`;

    // 로그인(쿠키)만 넘긴다. localStorage까지 넘기면 run.mjs가 심어 둔 "이미 닫음"이 따라와서 모달이 안 뜬다
    const storageState = { ...(await p.context().storageState()), origins: [] };
    const open = async (opts, theme = 'light') => {
      const c = await b.newContext({ storageState, showPhoneNotice: true, ...opts });
      await c.addCookies([{ name: 'lefa_theme', value: theme, url: base }]);
      const q = ready(await c.newPage()); const errors = [];
      q.on('pageerror', (e) => errors.push(e.message));
      return { c, q, errors };
    };
    const studio = async (q, path) => { await q.goto(base + path, { waitUntil: 'networkidle' }); await h1(q).first().waitFor(); };
    // 편집기가 그려질 때까지 (Safe zone 단추는 데스크톱 · 휴대폰 모두에 있다)
    const editor = async (q) => { await q.goto(base + EDIT, { waitUntil: 'networkidle' }); await q.getByTestId('safe-zone-button').waitFor({ state: 'attached', timeout: 20000 }); };
    const notice = (q) => q.getByRole('dialog').filter({ hasText: TITLE });
    const settle = (q) => q.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
    const a11y = [];
    const axe = async (q, label) => {
      await settle(q);
      const r = await new AxeBuilder({ page: q }).include('[role="dialog"]').withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} × ${v.nodes.length} — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };

    // 1. 큰 화면: 편집기에서도 Studio 어디에서도 안 뜬다
    {
      const { c, q, errors } = await open({ viewport: { width: 1440, height: 900 } });
      for (const path of ['/studio', '/studio/projects', '/studio/media']) {
        await studio(q, path);
        expect(!(await notice(q).isVisible()), `the phone modal shows on a desktop at ${path}`);
      }
      await editor(q);
      expect(!(await notice(q).isVisible()), 'the phone modal shows on a desktop in the Media editor');
      expect(!errors.length, `page errors on desktop: ${errors.join('; ')}`);
      await c.close();
    }

    // 2. 휴대폰 390: Studio의 다른 화면에는 안 뜬다 (작품 등록 · 목록은 폰에서도 방해받지 않는다)
    {
      const { c, q, errors } = await open(PHONE);
      for (const path of ['/studio', '/studio/projects', '/studio/projects/new', '/studio/media']) {
        await studio(q, path);
        expect(await notice(q).count() === 0, `the phone modal shows at ${path}`);
        expect(await q.getByRole('dialog').count() === 0, `a dialog covers ${path} on a phone`);
      }
      expect(!errors.length, `page errors on the phone Studio screens: ${errors.join('; ')}`);
      await c.close();
    }

    // 3. 휴대폰 390 편집기 (라이트 · 다크): 뜬다 · 버튼 44px · 초점은 모달 안 · axe
    for (const theme of ['light', 'dark']) {
      const { c, q, errors } = await open(PHONE, theme);
      await q.goto(base + EDIT, { waitUntil: 'networkidle' });
      await notice(q).waitFor({ timeout: 15000 });
      expect((await notice(q).innerText()).includes('Open lefa.pics on your computer'), 'the modal body is missing');
      await settle(q);
      const got = notice(q).getByRole('button', { name: 'Got it' });
      const box = await got.boundingBox();
      expect(box && box.height >= 44 && box.width >= 44, `the Got it button is smaller than 44px (${box?.width}×${box?.height})`);
      expect(await notice(q).evaluate((el) => el.contains(document.activeElement)), 'focus is not inside the modal when it opens');
      await axe(q, `${theme} phone editor`);
      await shot(q, `phone-${theme}`);
      expect(!errors.length, `page errors on the phone editor (${theme}): ${errors.join('; ')}`);
      await c.close();
    }

    // 4. 닫으면 다시 열어도 안 뜬다. 30일이 지나면 다시 뜬다
    {
      const { c, q, errors } = await open(PHONE);
      await q.goto(base + EDIT, { waitUntil: 'networkidle' });
      await notice(q).waitFor({ timeout: 15000 });
      await notice(q).getByRole('button', { name: 'Got it' }).tap();
      await notice(q).waitFor({ state: 'detached', timeout: 5000 });
      const at = Number(await q.evaluate((k) => localStorage.getItem(k), KEY));
      expect(at > 0 && Math.abs(Date.now() - at) < 60_000, `the dismissal is not remembered (${at})`);
      await editor(q);
      expect(await notice(q).count() === 0, 'the modal is back after a reload');
      await q.evaluate((k) => localStorage.setItem(k, String(Date.now() - 31 * 24 * 60 * 60 * 1000)), KEY);
      await q.goto(base + EDIT, { waitUntil: 'networkidle' });
      await notice(q).waitFor({ timeout: 15000 });
      expect(!errors.length, `page errors after dismissing: ${errors.join('; ')}`);
      await c.close();
    }

    // 5. Esc로도 닫히고 같은 모양으로 기억된다
    {
      const { c, q, errors } = await open(PHONE);
      await q.goto(base + EDIT, { waitUntil: 'networkidle' });
      await notice(q).waitFor({ timeout: 15000 });
      await q.keyboard.press('Escape');
      await notice(q).waitFor({ state: 'detached', timeout: 5000 });
      const at = Number(await q.evaluate((k) => localStorage.getItem(k), KEY));
      expect(at > 0 && Math.abs(Date.now() - at) < 60_000, `Esc did not remember the dismissal (${at})`);
      expect(!errors.length, `page errors after Esc: ${errors.join('; ')}`);
      await c.close();
    }

    // 6. 저장소를 못 쓰는 브라우저: 그래도 그려지고, Got it은 이번만 닫는다
    {
      const { c, q, errors } = await open(PHONE);
      await c.addInitScript(() => {
        const deny = () => { throw new DOMException('storage is blocked', 'SecurityError'); };
        Object.defineProperty(Storage.prototype, 'getItem', { value: deny }); Object.defineProperty(Storage.prototype, 'setItem', { value: deny });
      });
      await q.goto(base + EDIT, { waitUntil: 'networkidle' });
      await notice(q).waitFor({ timeout: 15000 });
      await notice(q).getByRole('button', { name: 'Got it' }).tap();
      await notice(q).waitFor({ state: 'detached', timeout: 5000 });
      expect(!errors.length, `page errors without storage: ${errors.join('; ')}`);
      await c.close();
    }

    expect(!a11y.length, `accessibility problems:\n${a11y.join('\n')}`);
  },
};
