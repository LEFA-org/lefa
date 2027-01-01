// CBT 랜딩 lefa.pics/ (FR-01 · T12~T15): 맨 위에서 시작 → 장면 아홉 (3D · 영상 틀 · 부품 탭 · 사진 작품 · 촬영 방법 · 스토리) → 신청.
// 앱 내비게이션 없음 · /api/revisions와 밖으로 나가는 요청 없음 · 부품 61개와 저장한 시세 · 크레딧 · 승인작이 없으면 숨김 · 있으면 카드.
// WebGL 없음 · 모델 받기 실패 · 오래된 시세 · 움직임 줄이기. axe 라이트 · 다크, 390px · 1280×720 가로 넘침 없음, 누르는 곳 44px, 키보드로 신청까지.
// RELEASE에서는 / 가 Explore로 간다. 랜딩은 E2E_SERVICE_PHASE=CBT에서 본다
import { AxeBuilder } from '@axe-core/playwright';
import { findSmallTargets, ready } from '../lib.mjs';
import { sql } from '../lib-waitlist.mjs';

export default {
  name: 'closed beta landing: the scroll scenes, the sign-up at the end, and what shows without 3D',
  tags: ['cbt', 'landing', 'a11y', 'mobile'],
  async run({ b, base, expect, artifacts }) {
    if (process.env.SERVICE_PHASE !== 'CBT') {
      const r = await fetch(`${base}/`, { redirect: 'manual' });
      expect(r.status === 302 && new URL(r.headers.get('location'), base).pathname === '/explore', `/ answered ${r.status} ${r.headers.get('location')} outside CBT`);
      return;
    }
    const contexts = [], errors = [], problems = [];
    const open = async ({ width = 1440, height = width < 800 ? 844 : 900, webgl = true, ...opts } = {}) => {
      const ctx = await b.newContext({ viewport: { width, height }, hasTouch: width < 800, ...opts }); contexts.push(ctx);
      if (!webgl) await ctx.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (type, ...a) { return /webgl/i.test(type) ? null : get.call(this, type, ...a); }; });
      const p = ready(await ctx.newPage());
      p.on('pageerror', (e) => errors.push(e.message));
      p.requested = [];
      p.on('request', (r) => p.requested.push(r.url()));
      return p;
    };
    const land = async (p, car = 'ready', path = '/') => {
      await p.goto(`${base}${path}`);
      await p.locator(`.lc-root[data-car=${car}]`).waitFor({ timeout: 90000 });
    };
    /** 장면 i(0~8)의 진행 f로. 9는 신청. 화면이 그 자리에 다 따라온 뒤 돌아온다 */
    const at = async (p, i, f = 0.4) => {
      await p.evaluate(([i, f]) => {
        const tops = [...document.querySelectorAll('[data-lc=mark]')].map((m) => m.offsetTop);
        const signup = document.querySelector('#signup').offsetTop;
        tops.push(signup - innerHeight);
        scrollTo({ top: i >= 9 ? signup : tops[i] + (tops[i + 1] - tops[i]) * f, behavior: 'instant' });
      }, [i, f]);
      await p.waitForFunction(([i, f]) => { const s = Number(document.querySelector('.lc-root').dataset.scene); return i >= 9 ? s > 9 : Math.abs(s - i - f) < 0.02; }, [i, f]);
      await p.waitForTimeout(250);
    };
    const sideways = async (p, name) => {
      const over = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (over > 0) problems.push(`${name}: scrolls sideways by ${over}px`);
    };
    const audit = async (p, name) => {
      const { width } = p.viewportSize();
      await sideways(p, `${name} ${width}`);
      for (const theme of ['light', 'dark']) {
        await p.emulateMedia({ colorScheme: theme });
        await p.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
        await p.waitForTimeout(250);
        await p.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => null))));
        const r = await new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa']).analyze();
        if (r.violations.length) problems.push(`${name} ${theme} ${width}: ${r.violations.map((v) => `${v.id} ${v.nodes[0]?.target}`).join(', ')}`);
        if (width === 390) {
          const small = (await p.evaluate(findSmallTargets)).filter((x) => !x.inline);
          if (small.length) problems.push(`${name} ${theme} 390: small targets ${JSON.stringify(small.slice(0, 4))}`);
        }
        if (process.env.E2E_SHOTS === '1') await p.screenshot({ path: `${artifacts}/390-${name}-${theme}-${width}.png` });
      }
      await p.emulateMedia({ colorScheme: 'light' });
      await p.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
    };
    const shows = async (p, sel, name) => expect(await p.locator(sel).first().isVisible(), `${name} is not visible`);
    const SCENES = [[0, 'hero', 0], [1, 'turn'], [2, 'assemble'], [3, 'video'], [4, 'parts', 0.6], [5, 'work', 0.72], [6, 'photo-video'], [7, 'howto'], [8, 'story'], [9, 'signup']];

    // 비참여자가 보는 공개 화면에도 피드백 단추가 없다
    const visitor = await open();
    for (const path of ['/waitlist', '/waitlist/cancel', '/privacy']) {
      await visitor.goto(`${base}${path}`); await visitor.getByRole('heading').first().waitFor();
      expect((await visitor.locator('.lf-fbk-fab').count()) === 0, `the feedback button shows on ${path}`);
    }

    const approved = Number(sql(`select count(*) from publications where target_kind = 'work' and status = 'approved'`));

    for (const width of [1440, 390]) {
      const p = await open({ width });
      await land(p, 'ready', '/#signup');
      expect(new URL(p.url()).hash === '', 'the hash stays in the address');
      expect((await p.evaluate(() => scrollY)) === 0, 'the landing does not start at the top');
      expect((await p.locator('.lf-header, .lf-tabbar').count()) === 0, 'the landing shows the app navigation');
      expect(!(await p.getByRole('link', { name: 'Explore', exact: true }).count()), 'the landing links to Explore');
      expect((await p.locator('.lf-fbk-fab').count()) === 0, 'the feedback button shows to someone outside the closed beta');
      expect(!(await p.getByRole('link', { name: 'Tester log in' }).count()), 'the public landing shows a tester entrance');
      expect(!(await p.locator(`a[href^="${process.env.BETA_URL}"]`).count()), 'the public landing links to the beta address');
      if (!approved) expect(!(await p.locator('.lc-featured').count()), 'an empty approved works section is shown');
      for (const [i, name, f] of SCENES) { await at(p, i, f); await audit(p, name); }

      // 장면의 내용
      await at(p, 2, 0.95);
      expect((await p.locator('[data-lc=stepno]').textContent()) === (await p.locator('[data-lc=steps]').textContent()).replace(/\D/g, ''), 'the build does not reach its last step');
      await at(p, 4, 0.6);
      const parts = await p.locator('[data-lc=screen-parts]').textContent();
      for (const text of ['32 different parts', '61 pieces', '5,378', '2026']) expect(parts.includes(text), `the parts tab lacks "${text}"`);
      expect((await p.locator('[data-lc=screen-parts] img[src^="/landing/sample-car/parts/"]').evaluateAll((l) => l.filter((x) => x.naturalWidth > 0).length)) > 0, 'no part pictures');
      await shows(p, '[data-lc=credit]', 'the model credit');
      expect((await p.locator('[data-lc=credit]').textContent()).includes('James Jessiman'), 'the model credit is wrong');
      await at(p, 6);
      expect((await p.locator('[data-lc=credit]').textContent()).includes('Bill Ward'), 'the photo credit is missing');
      const footer = await p.locator('.lc-footer').textContent();
      for (const text of ['James Jessiman', 'LDraw Parts Library (CC BY 2.0 · 4.0)', 'LEGO is a trademark', 'help@e2e.local']) expect(footer.includes(text), `the footer lacks "${text}"`);

      // 다시 읽어도 맨 위에서
      await at(p, 5);
      await p.reload(); await p.locator('.lc-root[data-car=ready]').waitFor({ timeout: 90000 });
      await p.waitForTimeout(500);
      expect((await p.evaluate(() => scrollY)) === 0, `a reload keeps the old scroll position (${await p.evaluate(() => scrollY)})`);
      await p.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
      await p.waitForTimeout(400);
      await audit(p, 'footer');

      expect(!p.requested.some((u) => u.includes('/api/revisions')), 'the landing reads a revision');
      const outside = p.requested.filter((u) => /^https?:/.test(u) && !['localhost', '127.0.0.1'].includes(new URL(u).hostname));
      expect(!outside.length, `the landing asks other hosts: ${outside.slice(0, 3)}`);
    }

    // 단추: 돌리기 · 분위기 · 화면 비율 · 일시 정지
    const c = await open({ width: 1280, height: 720 });
    await land(c);
    await at(c, 1); await c.getByRole('button', { name: 'Turn left' }).click();
    await at(c, 3);
    await c.getByRole('button', { name: 'Brick red' }).click();
    expect((await c.getByRole('button', { name: 'Brick red' }).getAttribute('aria-pressed')) === 'true', 'the preset is not marked');
    await c.getByRole('button', { name: '16:9' }).click();
    await c.getByRole('button', { name: 'Pause' }).click();
    await c.getByRole('button', { name: 'Play' }).waitFor();
    for (const [i, name, f] of SCENES) { await at(c, i, f); await sideways(c, `${name} 1280`); }

    // 키보드: 맨 위에서 Tab만으로 신청 단추까지. 안 보이는 장면의 단추에는 서지 않는다
    await c.evaluate(() => { scrollTo({ top: 0, behavior: 'instant' }); document.activeElement?.blur(); });
    let reached = false;
    for (let n = 0; n < 60 && !reached; n++) {
      await c.keyboard.press('Tab');
      const f = await c.evaluate(() => { const el = document.activeElement; return { text: el.textContent.trim(), lost: !!el.closest('[data-off], [inert]') }; });
      expect(!f.lost, `Tab stops on a hidden control "${f.text}"`);
      reached = f.text === 'Notify me';
    }
    expect(reached, 'Tab does not reach the sign-up button');

    // 움직임을 줄이면 장면마다 한 모습으로 멈춘다
    const still = await open({ reducedMotion: 'reduce' });
    await land(still);
    const frozen = async (f) => {
      await still.evaluate((f) => { const m = [...document.querySelectorAll('[data-lc=mark]')]; scrollTo({ top: m[2].offsetTop + (m[3].offsetTop - m[2].offsetTop) * f, behavior: 'instant' }); }, f);
      await still.waitForTimeout(700);
      return still.evaluate(() => `${document.querySelector('.lc-root').dataset.scene} ${document.querySelector('[data-lc=stepno]').textContent}`);
    };
    const [early, late] = [await frozen(0.2), await frozen(0.6)];
    expect(early === late, `reduced motion still moves: ${early} then ${late}`);
    await still.evaluate(() => document.querySelector('#signup').scrollIntoView());
    await still.getByRole('button', { name: 'Notify me' }).waitFor();
    await audit(still, 'reduced-motion');

    // 3D가 안 되면 정지 그림으로 읽히고 신청도 된다 (T12). WebGL 없음 · 모델 받기 실패
    for (const fail of ['webgl', 'model']) {
      const p = await open({ width: 390, webgl: fail !== 'webgl' });
      if (fail === 'model') await p.route('**/landing/sample-car/model.glb', (r) => r.abort());
      await land(p, 'off');
      await shows(p, '.lc-poster', `${fail}: the still picture`);
      expect((await p.locator('.lc-poster').evaluate((x) => x.naturalWidth)) > 0, `${fail}: the still picture did not load`);
      await shows(p, '.lc-layer--hero h1', `${fail}: the headline`);
      await audit(p, `no-${fail}`);
      await at(p, 4, 0.6);
      expect((await p.locator('[data-lc=screen-parts]').textContent()).includes('61 pieces'), `${fail}: no parts tab`);
      if (fail === 'webgl') {
        const email = `landing-${Date.now()}@waitlist.e2e`;
        sql('delete from rate_hits');
        // 첫 화면의 단추로 신청 칸까지
        await at(p, 0, 0);
        await p.getByRole('link', { name: 'Get the open beta notice' }).click();
        await p.waitForFunction(() => document.querySelector('#signup').getBoundingClientRect().top < 2);
        await p.getByRole('textbox', { name: /^Email/ }).fill(email);
        await p.getByText('(Required)').click();
        await p.getByRole('button', { name: 'Notify me' }).click();
        await p.getByRole('heading', { name: 'We got your sign-up' }).waitFor();
        for (let n = 0; n < 50 && !sql(`select entry from waitlist_signups where email = '${email}'`); n++) await p.waitForTimeout(200);
        const entry = sql(`select entry from waitlist_signups where email = '${email}'`);
        expect(entry === 'home', `signed up from the landing as "${entry}"`);
        await audit(p, 'signed-up');
        sql(`delete from waitlist_signups where email = '${email}'`);
        sql('delete from rate_hits');
      }
    }

    // 시세가 오래되면 금액만 감춘다
    const old = await open();
    await old.route('**/landing/sample-car/prices.json', async (r) => { const res = await r.fetch(); await r.fulfill({ response: res, json: { ...(await res.json()), asOf: '2020-01-01T00:00:00Z' } }); });
    await land(old);
    await at(old, 4, 0.1);
    const stale = await old.locator('[data-lc=screen-parts]').textContent();
    expect(stale.includes('61 pieces') && !stale.includes('5,378'), 'an old price is still shown');

    // 승인작이 있으면 카드 (승인 흐름은 380이 본다 — 여기서는 승인본 한 줄을 넣고 지운다)
    const [owner, work] = sql(`select u.id, p.id from users u join projects p on p.owner_id = u.id where u.email = 'samples@lefa.local' and p.title = 'Sample Car'`).split('|');
    const media = sql(`with src as (select m.* from media m where m.kind = 'image' limit 1)
      insert into media (owner_id, kind, storage_key, mime, width, height, bytes) select '${owner}', kind, storage_key, mime, width, height, bytes from src returning id`).split('\n')[0];
    const snapshot = JSON.stringify({ title: 'Approved sample car', method: null, author: { name: 'Lefa Samples' }, images: [{ mediaId: media, credit: 'Model: Orion Pobursky' }], video: null });
    const before = sql(`select visibility from projects where id = '${work}'`);
    sql(`update projects set visibility = 'public' where id = '${work}'`);
    const pub = sql(`insert into publications (target_kind, target_id, owner_id, status, snapshot, media_ids, reviewed_at)
      values ('work', '${work}', '${owner}', 'approved', '${snapshot}', array['${media}']::uuid[], now()) returning id`).split('\n')[0];
    try {
      const p = await open({ width: 390 });
      await land(p);
      await at(p, 9);
      const card = p.locator('.lc-featured a', { hasText: 'Approved sample car' });
      await card.scrollIntoViewIfNeeded();
      expect((await card.getAttribute('href')) === `/projects/${work}`, 'the approved card does not open the work');
      await p.waitForFunction(() => { const i = document.querySelector('.lc-featured img'); return i?.complete && i.naturalWidth > 0; });
      expect((await card.textContent()).includes('Orion Pobursky'), 'the approved card lacks its credit');
      await audit(p, 'approved-works');
    } finally {
      sql(`delete from publications where id = '${pub}'`);
      sql(`delete from media where id = '${media}'`);
      sql(`update projects set visibility = '${before}' where id = '${work}'`);
    }

    for (const ctx of contexts) await ctx.close();
    expect(!errors.length, `page errors: ${errors.slice(0, 3)}`);
    expect(!problems.length, `\n${problems.join('\n')}`);
  },
};
