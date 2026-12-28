// MED-02 대기열 · 다시 하기: 회전 영상을 만드는 동안(첫 모델 요청을 붙잡아 둔다) 이미지 셋을 대기열에 넣고(가득 차면 막힘 · 빼기 · 다시 넣기),
// 다른 탭(같은 계정의 새 창)에는 "지난번에 기다리던 것"으로만 보이고 말없이 시작하지 않는다 → axe(라이트 · 다크) · 390px →
// 붙잡은 요청을 놓으면 영상이 끝나고 대기열이 차례로 시작한다 — 둘째 · 셋째의 모델 요청은 404로 돌려 실패시킨다 →
// 목록 카드의 "Try again"(두 번 눌러도 하나) · 실패 화면의 "Try again"이 같은 비율 · 형식으로 새로 만든다 → axe · 390px.
// 앱에 테스트용 코드는 없다: 붙잡기 · 실패는 Playwright가 /api/revisions/:id/manifest.json 요청을 가로채서 한다 (실패는 404 — 실제로 모델을 못 받을 때와 같은 길)
import { AxeBuilder } from '@axe-core/playwright';
import { toSource, sourceContinue } from '../lib.mjs';

export default {
  name: 'Media Lab queue: add to the queue while a video renders, it starts the next one by itself, and Try again redoes a failed one with the same settings',
  tags: ['media', 'studio', 'a11y', 'mobile'],
  async run({ p, b, base, expect, artifacts }) {
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/60-${n}.png`, fullPage: true }); };
    const enabled = () => p.waitForSelector('[data-testid=media-make]:not([disabled])', { timeout: 90000 });
    // Media Lab v2(MEDIA_LAB_V2, E2E 기본 켬): /studio/media는 프로젝트 목록이라 만든 것 목록은 Results 탭(?tab=exports), /studio/media/new는 새 프로젝트 3단계 —
    // 지금의 이미지 · 영상 만들기는 ?work=로 연다 (작품 id는 고르기 목록의 값). 꺼져 있으면(E2E_MEDIA_V2=0) 예전 그대로
    const v2 = process.env.E2E_MEDIA_V2 !== '0'; const LIST = v2 ? '/studio/media?tab=exports' : '/studio/media';
    const toList = async () => {
      await p.locator('.lf-mcrumbs').getByRole('link', { name: 'Media Lab', exact: true }).click(); await p.waitForURL(/\/studio\/media$/);
      if (v2) { await p.getByRole('link', { name: 'Results', exact: true }).click(); await p.waitForURL(/tab=exports/); }
    };
    // v2: E2E Car로 만든 프로젝트 하나 (편집 화면으로 가는 길이 이 프로젝트의 개요를 지난다)
    const PROJECT = `E2E Car · Queue ${Date.now().toString(36)}`;
    const makeProject = async () => {
      await p.goto(`${base}/studio/media/new`); await toSource(p.getByRole('heading', { level: 1 }));
      await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true }); await sourceContinue(p);
      await p.getByLabel('Project name').fill(PROJECT); await p.getByRole('button', { name: 'Create project' }).click();
      await p.waitForURL(/\/edit$/);
    };
    const openCar = async () => {
      await p.goto(`${base}/studio/media/new`);
      if (v2) { await toSource(p.getByRole('heading', { level: 1 })); const id = await p.getByRole('radio', { name: /E2E Car/ }).first().getAttribute('value'); await p.goto(`${base}/studio/media/new?work=${id}`); return; }
      await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
      await p.getByRole('button', { name: 'Continue' }).click(); await p.waitForURL(/work=/);
    };
    const queue = p.getByTestId('media-queue');
    const card = (caption, status) => p.locator(`.lf-mcard${status ? `[data-status=${status}]` : ''}`, { hasText: caption });
    // 편집 화면까지 앱 안에서만 옮긴다 (새로 고치면 이 탭의 렌더가 끊긴다)
    // 목록이 새 데이터를 그릴 때까지 기다렸다가 카드 수를 센다 (기대한 수가 안 되면 그때의 수)
    const cardsSettle = async (want) => { try { await p.waitForFunction((n) => document.querySelectorAll('.lf-mcard').length === n, want, { timeout: 10000 }); } catch { /* 아래에서 실제 수로 단언 */ } return p.locator('.lf-mcard').count(); };
    const toEditor = async () => {
      // v2: 만드는 탭을 다시 불러오지 않게 화면 안에서만 옮겨 다닌다 — Media › 프로젝트 카드 › "Make an image or video"
      if (v2) {
        await p.locator('.lf-mcrumbs').getByRole('link', { name: 'Media Lab', exact: true }).click(); await p.waitForURL(/\/studio\/media$/);
        await p.getByRole('link', { name: `Open ${PROJECT}` }).click(); await p.waitForURL(/\/studio\/media\/projects\//);
        // 개요의 링크는 마법사(이미지 · 영상 고르기)로 가므로, 이 프로젝트에 붙는 옛 만들기 화면은 같은 작품 · 프로젝트 · 비율로 주소를 직접 연다 (옛 링크와 같은 주소)
        const wid = /work=([0-9a-f-]{36})/.exec(await p.getByRole('link', { name: 'Make an image or video' }).getAttribute('href') ?? '')?.[1];
        const pid = /projects\/([0-9a-f-]{36})/.exec(p.url())?.[1]; const asp = (await p.locator('dl.lf-mfacts dt', { hasText: 'Aspect ratio' }).locator('xpath=following-sibling::dd[1]').innerText()).trim();
        // 주소만 앱 안에서 바꾼다 (page.goto는 이 탭의 렌더를 끊는다)
        await p.evaluate((u) => { history.pushState({}, '', u); dispatchEvent(new PopStateEvent('popstate')); }, `/studio/media/new?work=${wid}&mp=${pid}&aspect=${encodeURIComponent(asp)}`);
        await p.waitForURL(/work=.*mp=/);
      } else {
        await p.locator('.lf-mcrumbs').getByRole('link', { name: 'Media Lab', exact: true }).click(); await p.waitForURL(/\/studio\/media$/);
        await p.getByRole('link', { name: 'New media' }).first().click(); await p.waitForURL(/\/studio\/media\/new/);
        await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
        await p.getByRole('button', { name: 'Continue' }).click(); await p.waitForURL(/work=/);
      }
      await enabled();
    };

    // 모델 요청 가로채기: pass — 그대로. hold — 그다음 첫 요청(만드는 탭의 영상)만 붙잡고 나머지(편집 화면 미리보기)는 보낸다. plan — 놓은 뒤 정해 둔 순서대로 보내거나 404
    let held = null; let mode = 'pass'; const after = []; let n = 0;
    const MANIFEST = '**/api/revisions/*/manifest.json';
    await p.route(MANIFEST, async (route) => {
      if (mode === 'hold' && !held) { held = route; return; }
      if (mode === 'plan') { const what = after[n++] ?? 'go'; if (what === 'fail') return route.fulfill({ status: 404, body: '{"error":"not found"}', contentType: 'application/json' }); }
      return route.continue();
    });

    try {
      // 1. 회전 영상 하나 (1:1 · 빠르게) — 모델 요청이 붙잡혀 "Loading the 3D model"에 머문다
      if (v2) await makeProject();
      await openCar();
      await p.getByRole('radio', { name: 'Turntable video', exact: true }).click(); await enabled();
      await p.getByRole('radio', { name: /^1:1/ }).check({ force: true });
      await p.getByRole('radio', { name: 'Fast', exact: true }).click();
      mode = 'hold'; // 미리보기는 이미 받았다 — 이제부터의 첫 요청이 만드는 탭의 것
      await p.getByTestId('media-make').click();
      await p.waitForURL(/\/studio\/media\/[0-9a-f-]{36}$/);
      const videoUrl = p.url();
      await p.getByRole('heading', { name: 'Making your video' }).waitFor({ timeout: 30000 });
      for (let i = 0; i < 40 && !held; i++) await p.waitForTimeout(250);
      expect(held, 'the render did not ask for the model');

      // 2. 편집 화면: 만드는 중이라 버튼이 "Add to queue" — 이미지 셋을 넣는다 (1:1 PNG · 16:9 JPG · 9:16 PNG)
      const add = async (aspect, format, expectN) => {
        await toEditor();
        expect(await p.getByTestId('media-make').innerText() === 'Add to queue', `the make button says “${await p.getByTestId('media-make').innerText()}” while a video renders`);
        await p.getByText('One at a time').first().waitFor();
        // 알림(Added to the queue)이 설정 칸을 덮을 수 있다 — 입력에 바로 누른다
        await p.getByRole('radio', { name: new RegExp(`^${aspect}`) }).dispatchEvent('click');
        await p.getByRole('radio', { name: format, exact: true }).dispatchEvent('click');
        await p.getByTestId('media-make').click();
        await p.getByText('Added to the queue').first().waitFor({ timeout: 10000 });
        await queue.locator('.lf-mqueue__item').nth(expectN - 1).waitFor({ timeout: 5000 });
        expect(await queue.locator('.lf-mqueue__item').count() === expectN, `the queue has ${await queue.locator('.lf-mqueue__item').count()} items, not ${expectN}`);
      };
      await add('1:1', 'PNG', 1);
      expect((await queue.innerText()).includes('Next up'), 'the first queued item is not marked next');
      await add('16:9', 'JPG', 2);
      await add('9:16', 'PNG', 3);
      // 가득 찼다 (3): 만들기 버튼이 막히고 안내가 바뀐다
      expect(await p.getByTestId('media-make').isDisabled(), 'a fourth item could be added');
      await p.getByText(/the queue is full \(3\)/).waitFor();
      expect((await queue.innerText()).includes('3 of 3 waiting'), `queue header: ${await queue.innerText()}`);
      // 빼기 → 다시 넣을 수 있다
      await queue.getByRole('button', { name: /^Remove E2E Car · Image 9:16 from the queue$/ }).click();
      await queue.locator('.lf-mqueue__item').nth(2).waitFor({ state: 'detached' });
      expect(!(await p.getByTestId('media-make').isDisabled()), 'removing one did not free a place');
      await p.getByRole('radio', { name: /^9:16/ }).dispatchEvent('click');
      await p.getByRole('radio', { name: 'PNG', exact: true }).dispatchEvent('click');
      await p.getByTestId('media-make').click();
      await queue.locator('.lf-mqueue__item').nth(2).waitFor({ timeout: 10000 });

      // 3. 목록: 대기열(순서 · 탭을 열어 두라는 안내)과 만드는 중인 영상
      await toList();
      await queue.waitFor();
      const qText = await queue.innerText();
      expect(/Image · 1:1 · Next up/.test(qText) && /Image · 16:9 · #2 in line/.test(qText) && /Image · 9:16 · #3 in line/.test(qText), `queue order: ${qText}`);
      expect(qText.includes('The queue runs while this tab stays open'), 'no “runs while this tab stays open” caption');
      expect((await card('Turntable · 1:1').first().innerText()).includes('Rendering'), 'the video is not shown as rendering');
      await shot(p, 'list-queue');

      // 4. 다른 창(같은 계정 · 같은 기기 저장소): 기다리는 것으로만 보이고 말없이 시작하지 않는다 → axe (라이트 · 다크) · 390px
      const storageState = await p.context().storageState();
      const problems = [];
      const audit = async (theme, paths, where) => {
        const ctx = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
        await ctx.addCookies([{ name: 'lefa_theme', value: theme, url: base }]);
        const q = await ctx.newPage();
        for (const path of paths) {
          await q.goto(base + path, { waitUntil: 'networkidle' }); await q.waitForSelector('html[data-hydrated]', { state: 'attached' });
          const r = await new AxeBuilder({ page: q }).withTags(['wcag2a', 'wcag2aa']).analyze();
          for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) problems.push(`${theme} ${where} ${path}: ${v.id} × ${v.nodes.length} — ${v.nodes.slice(0, 2).map((x) => x.target.join(' ')).join(' | ')}`);
        }
        return { ctx, q };
      };
      {
        const { ctx, q } = await audit('light', [LIST], 'waiting');
        const other = q.getByTestId('media-queue');
        await other.getByRole('button', { name: 'Start the queue' }).waitFor({ timeout: 8000 });
        expect((await other.innerText()).includes('These were waiting when the tab closed'), 'another window does not say the items are waiting');
        expect(await other.locator('.lf-mqueue__item').count() === 3, 'another window does not see the 3 waiting items');
        await q.waitForTimeout(6000); // 대기열이 돌았다면 이 사이에 무언가 시작했을 것
        expect(await other.locator('.lf-mqueue__item').count() === 3, 'another window started a queued item by itself');
        await ctx.close();
      }
      for (const theme of ['light', 'dark']) { const { ctx } = await audit(theme, [LIST, new URL(videoUrl).pathname], 'during'); await ctx.close(); }
      const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const m = await phone.newPage();
      for (const path of [LIST, new URL(videoUrl).pathname]) {
        await m.goto(base + path, { waitUntil: 'networkidle' }); await m.waitForSelector('html[data-hydrated]', { state: 'attached' });
        await m.getByTestId('media-queue').waitFor({ timeout: 8000 });
        expect(await m.getByTestId('media-queue').isVisible(), `the queue is hidden on a phone at ${path}`);
        const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(over <= 1, `${path} is ${over}px wider than a phone`);
        await shot(m, `mobile-${path === LIST ? 'list' : 'job'}`);
      }
      await phone.close();

      // 5. 놓는다: 영상이 끝나면 대기열이 1:1 PNG(보냄) → 16:9 JPG(404) → 9:16 PNG(404) 차례로 시작한다
      mode = 'plan'; after.push('go', 'fail', 'fail');
      await held.continue(); held = null;
      await card('Turntable · 1:1 · MP4', 'ready').or(card('Turntable · 1:1 · WEBM', 'ready')).first().waitFor({ timeout: 240000 });
      await card('Image · 1:1 · PNG', 'ready').first().waitFor({ timeout: 120000 });
      await card('Image · 16:9 · JPG', 'failed').first().waitFor({ timeout: 60000 });
      await card('Image · 9:16 · PNG', 'failed').first().waitFor({ timeout: 60000 });
      expect(!(await queue.locator('.lf-mqueue__item').count()), 'items are still waiting after the queue ran');
      expect((await queue.innerText()).includes('Started “E2E Car” from the queue.'), `no “started from the queue” note: ${await queue.innerText()}`);
      expect((await card('Image · 16:9 · JPG', 'failed').first().innerText()).includes('Couldn’t load the 3D model'), 'the failure reason is not on the card');
      // 시작 순서 = 넣은 순서 (목록은 최근 것이 위)
      const order = await p.locator('.lf-mcard').evaluateAll((els) => els.slice(0, 4).map((e) => /(Turntable|Image) · (\S+)/.exec(e.querySelector('.lf-caption')?.textContent ?? '')?.slice(1).join(' ')));
      expect(order.join(',') === 'Image 9:16,Image 16:9,Image 1:1,Turntable 1:1', `start order: ${order.join(',')}`);
      await p.unroute(MANIFEST);

      // 6. 목록 카드의 Try again (두 번 눌러도 새 작업은 하나) → 같은 16:9 JPG로 다시 만든다
      const before = await p.locator('.lf-mcard').count();
      await card('Image · 16:9 · JPG', 'failed').first().getByRole('button', { name: /^Try again/ }).dblclick();
      await p.waitForURL(/\/studio\/media\/[0-9a-f-]{36}$/);
      await p.getByRole('heading', { name: 'Your image is ready' }).waitFor({ timeout: 120000 });
      const facts = await p.locator('.lf-mfacts').innerText();
      expect(facts.includes('JPG') && facts.includes('16:9 · 1920 × 1080'), `the retried image is not the same size and format: ${facts}`);
      await toList();
      await card('Image · 16:9 · JPG', 'ready').first().waitFor({ timeout: 10000 });
      const after1 = await cardsSettle(before + 1);
      expect(after1 === before + 1, `a double click on Try again made ${after1 - before} jobs`);
      expect(await card('Image · 16:9 · JPG', 'failed').count() === 1, 'the failed one is not kept in the list');

      // 7. 실패 화면의 Try again → 같은 9:16 PNG
      await card('Image · 9:16 · PNG', 'failed').first().locator('.lf-mcard__thumb').click();
      await p.waitForURL(/\/studio\/media\/[0-9a-f-]{36}$/); const failedUrl = new URL(p.url()).pathname;
      await p.getByText('Couldn’t finish the image').waitFor({ timeout: 10000 });
      await p.getByTestId('media-retry').dblclick();
      await p.waitForURL((u) => u.pathname !== failedUrl && /\/studio\/media\/[0-9a-f-]{36}$/.test(u.pathname));
      await p.getByRole('heading', { name: 'Your image is ready' }).waitFor({ timeout: 120000 });
      const facts2 = await p.locator('.lf-mfacts').innerText();
      expect(facts2.includes('PNG') && facts2.includes('9:16 · 1080 × 1920'), `the retried image is not the same size and format: ${facts2}`);
      await toList();
      const after2 = await cardsSettle(before + 2);
      expect(after2 === before + 2, `the failure screen’s Try again made ${after2 - before - 1} jobs`);
      await shot(p, 'list-after');

      // 8. 끝난 뒤: 실패 카드 · 실패 화면 — axe (라이트 · 다크) · 390px
      const end = await p.context().storageState();
      for (const theme of ['light', 'dark']) {
        const ctx = await b.newContext({ storageState: end, viewport: { width: 1440, height: 900 } });
        await ctx.addCookies([{ name: 'lefa_theme', value: theme, url: base }]);
        const q = await ctx.newPage();
        for (const path of [LIST, failedUrl]) {
          await q.goto(base + path, { waitUntil: 'networkidle' }); await q.waitForSelector('html[data-hydrated]', { state: 'attached' });
          const r = await new AxeBuilder({ page: q }).withTags(['wcag2a', 'wcag2aa']).analyze();
          for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) problems.push(`${theme} after ${path}: ${v.id} × ${v.nodes.length} — ${v.nodes.slice(0, 2).map((x) => x.target.join(' ')).join(' | ')}`);
        }
        await ctx.close();
      }
      if (process.env.E2E_A11Y_REPORT === '1') console.log(problems.join('\n'));
      expect(!problems.length, `accessibility problems:\n${problems.join('\n')}`);
      const phone2 = await b.newContext({ storageState: end, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const m2 = await phone2.newPage();
      for (const path of [LIST, failedUrl]) {
        await m2.goto(base + path, { waitUntil: 'networkidle' }); await m2.waitForSelector('html[data-hydrated]', { state: 'attached' });
        const over = await m2.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(over <= 1, `${path} is ${over}px wider than a phone`);
        if (path === LIST) {
          const btn = m2.locator('.lf-mcard[data-status=failed]').first().getByRole('button', { name: /^Try again/ });
          expect(await btn.isVisible(), 'Try again is hidden on a phone');
          const box = await btn.boundingBox(); const cardBox = await m2.locator('.lf-mcard[data-status=failed]').first().boundingBox();
          expect(box && cardBox && box.x >= cardBox.x - 0.5 && box.x + box.width <= cardBox.x + cardBox.width + 0.5, 'Try again spills out of its card on a phone');
        } else await m2.getByTestId('media-retry').waitFor();
        await shot(m2, `mobile-after-${path === LIST ? 'list' : 'failed'}`);
      }
      await phone2.close();
    } finally {
      await p.unroute(MANIFEST).catch(() => undefined);
      if (held) await held.continue().catch(() => undefined);
    }
  },
};
