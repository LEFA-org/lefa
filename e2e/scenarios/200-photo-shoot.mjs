// Photo Mode 촬영 화면 (S-D · PHOTO_MODE): 사진·3D에서 "Shoot from this angle" → 촬영 화면(?tab=showcase&mode=photo) → 추천 구도 썸네일 · 화면비 마스크 · 촬영 → PNG 결과(2048 × 1152) → 비공개 저장 → 계속 촬영 →
// 더블클릭 접사 → 이전 구도 · 실행 취소 → 환경을 바꾸면 저장한 촬영 설정에 남는다 · 투명 배경은 그림자를 잠근다 → 저장 실패(네트워크 끊김)를 흉내 내 PNG 다운로드는 되고 작품에 쓰기는 잠기고 나갈 때 경고 →
// 다시 저장하면 결과가 하나만 남는다(멱등) → 나가면 사진·3D의 'Shots N'. axe 라이트 · 다크, 휴대폰 390px(가로 스크롤 없음 · 터치 44px).
// PHOTO_MODE가 꺼져 있으면(E2E_PHOTO_MODE=0): mode=photo를 무시하고 옛 사진·3D 화면 그대로 (새 단추 없음, 옛 "Use this view as cover" 그대로, 결과 로더 404)
import { AxeBuilder } from '@axe-core/playwright';
import { fileURLToPath } from 'node:url';
import { editorTab } from '../lib.mjs';

const MODEL = fileURLToPath(new URL('../../apps/worker/seed/samples/gingerbread-house-10267.mpd', import.meta.url));
const ON = process.env.E2E_PHOTO_MODE !== '0';

export default {
  name: 'Photo Mode shooting screen: shoot from this angle, frame, save privately, focus close-up, settings, save failure and retry; flag off keeps the old tab',
  tags: ['studio', 'photo', 'a11y', 'mobile'],
  async run({ p, b, base, expect, ready, artifacts }) {
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/photo-${n}.png` }); };
    const a11y = [];
    const settle = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))).then(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined)))));
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const mode = (page) => page.getByTestId('photo-mode');
    const phase = (page, k) => page.waitForSelector(`[data-testid=photo-mode][data-phase="${k}"]`, { timeout: 60000 });
    /** 결과 로더 (이 작품의 촬영 결과, 최근순). 꺼져 있으면 null */
    const results = async (page, id) => page.evaluate(async (wid) => {
      const r = await fetch(`/api/load/photo-results?__p=${encodeURIComponent(JSON.stringify({ id: wid }))}&__path=/studio/projects/${wid}`, { credentials: 'same-origin' });
      const j = JSON.parse(await r.text()); const env = j.json ?? j;
      return env.data ? env.data.results : null;
    }, id);

    // 1. 새 작품 + Gingerbread House 모델
    await p.goto(`${base}/studio/projects/new`);
    await p.fill('input[name=title]', 'E2E Photo');
    await p.selectOption('select[name=category]', 'Vehicles');
    await Promise.all([p.waitForURL(/\/studio\/projects\/[0-9a-f-]{36}/), p.getByRole('button', { name: 'Create work' }).click()]);
    const workUrl = p.url().split('?')[0]; const id = /projects\/([0-9a-f-]{36})/.exec(workUrl)[1];
    await editorTab(p, 'Showcase');
    await p.setInputFiles('input[name=model]', MODEL);
    await p.getByRole('button', { name: 'Upload' }).click();
    await p.getByText('Ready', { exact: true }).first().waitFor({ timeout: 90000 });
    await p.goto(`${workUrl}?tab=showcase`);
    await p.locator('[data-testid=model-more], button:has-text("Use this view as cover")').first().waitFor({ timeout: 60000 }); // 3D 모델 구역 (사진 없이 모델만 있는 작품은 처음부터 그 구역) — 사진 모드가 켜져 있으면 표지 단추는 ⋯ 안에

    // ── 플래그가 꺼졌을 때: 옛 화면 그대로 (회귀 없음)
    if (!ON) {
      expect(await p.getByTestId('photo-open').count() === 0, 'the Shoot button shows while PHOTO_MODE is off');
      await p.goto(`${workUrl}?tab=showcase&mode=photo`);
      await p.getByRole('button', { name: 'Use this view as cover' }).waitFor({ timeout: 30000 }); // 꺼지면 옛 화면: 단추가 그대로 보인다
      expect(await mode(p).count() === 0, 'mode=photo opened the shooting screen while PHOTO_MODE is off');
      expect(await results(p, id) === null, 'the photo results loader answered while PHOTO_MODE is off');
      return;
    }

    // 2. S0: 대표가 없을 때 진입점 + 옛 단추 그대로
    const open = p.getByTestId('photo-open');
    await open.waitFor({ timeout: 30000 });
    expect((await open.innerText()).includes('Shoot from this angle'), 'S0 (no cover) does not offer “Shoot from this angle”');
    await p.getByTestId('model-more').click();
    expect(await p.getByRole('menuitem', { name: 'Use this view as cover' }).count() === 1, 'the “Use this view as cover” menu item is gone from ⋯');
    await p.keyboard.press('Escape');
    expect(/Turn the model to a good angle/.test(await p.getByTestId('photo-hint').innerText()), 'S0 hint (no cover) is missing');
    await shot(p, 'S0');

    // 3. S1: 촬영 화면. 주소를 열었다고 촬영 · 저장이 실행되지 않는다
    await open.click();
    await p.waitForURL(/mode=photo/);
    await p.waitForSelector('[data-testid=photo-mode][data-state=ready]', { timeout: 60000 });
    expect((await results(p, id)).length === 0, 'opening the shooting screen saved a photo');
    await p.waitForFunction(() => document.querySelectorAll('[data-testid^="photo-comp-"] img').length === 3, null, { timeout: 60000 });
    expect(/PNG · \d+ × \d+/.test(await p.getByTestId('photo-size').innerText()), 'the output size is not shown before shooting');
    expect(await p.getByTestId('photo-mask').count() === 0, 'the capture mask shows for “Current view”');
    expect(await p.getByTestId('photo-cut').count() === 0, 'the cut-off warning shows right after entering (the entry view is shown as it is)');
    await shot(p, 'S1');
    await axe(p, 'S1 light');

    // 화면비 16:9: 마스크 · 실제 출력 크기
    await p.getByTestId('photo-aspect').selectOption('16:9');
    await p.getByTestId('photo-mask').waitFor();
    expect((await p.getByTestId('photo-size').innerText()).includes('2048 × 1152'), '16:9 does not show 2048 × 1152');
    // 키보드: 뷰어에 포커스 + 방향키 → 실행 취소가 켜진다
    await p.getByRole('group', { name: /3D view/ }).focus();
    await p.keyboard.press('ArrowRight');
    await p.waitForFunction(() => !document.querySelector('[data-testid=photo-undo]').disabled, null, { timeout: 5000 });

    // 4. 촬영 → PNG 결과 (렌더 성공과 저장 성공을 따로) → 계정 보관
    await p.getByTestId('photo-shutter').click();
    await p.getByTestId('photo-result-image').waitFor({ timeout: 60000 });
    await phase(p, 'saved');
    const dims = await p.getByTestId('photo-result-image').evaluate((img) => ({ w: img.naturalWidth, h: img.naturalHeight, src: img.src }));
    expect(dims.w === 2048 && dims.h === 1152 && dims.src.startsWith('blob:'), `the result is ${dims.w} × ${dims.h}, expected 2048 × 1152`);
    expect(/2048 × 1152/.test(await p.getByTestId('photo-result-size').innerText()), 'S3 does not show the pixel size');
    expect(await p.getByTestId('photo-use-cover').count() === 1 && await p.getByTestId('photo-add-gallery').count() === 1, 'S3 does not offer Use as cover / Add to gallery once the photo is saved');
    let list = await results(p, id);
    expect(list.length === 1 && list[0].width === 2048 && list[0].height === 1152 && list[0].snapshot.frame.aspect === '16:9' && list[0].snapshot.v === 1, `the saved result is wrong: ${JSON.stringify(list[0]?.snapshot?.frame)}`);
    expect(list[0].usedIn.cover === false && list[0].usedIn.gallery === false, 'shooting put the photo in the gallery');
    await shot(p, 'S3');
    await axe(p, 'S3 light');

    // 5. 계속 촬영 → 같은 화면비 · 같은 카메라로 S1
    await p.getByTestId('photo-continue').click();
    await p.getByTestId('photo-shutter').waitFor();
    expect(await p.getByTestId('photo-aspect').inputValue() === '16:9', 'Continue shooting lost the frame');
    expect(await p.getByTestId('photo-mask').count() === 1, 'the mask is gone after Continue shooting');
    await p.getByTestId('photo-recent').getByText('Shots 1').waitFor({ timeout: 15000 });

    // 6. 접사: 더블클릭 → 초점 + 가까이 보기 · 이전 구도
    const cv = p.getByTestId('photo-canvas'); const bb = await cv.boundingBox();
    await cv.dblclick({ position: { x: bb.width * 0.5, y: bb.height * 0.52 } });
    await p.getByTestId('photo-focus').waitFor({ timeout: 8000 });
    await p.getByTestId('photo-closer').click();
    await p.getByTestId('photo-previous').click();
    await p.getByTestId('photo-focus').waitFor({ state: 'detached', timeout: 8000 });
    await p.getByTestId('photo-undo').click(); await p.getByTestId('photo-redo').click(); await p.getByTestId('photo-original').click();

    // 7. 설정(S2): 한 구역만 펼침 · 환경 바꾸기 · 구역 초기화 · 투명 배경이 그림자를 잠금
    await p.getByTestId('photo-settings-btn').click();
    await p.getByTestId('photo-settings').waitFor();
    const open2 = async (k) => { const h = p.getByTestId(`photo-sec-${k}`); if ((await h.getAttribute('aria-expanded')) !== 'true') await h.click(); };
    await open2('environment');
    expect(await p.locator('[data-testid^="photo-sec-"][aria-expanded="true"]').count() === 1, 'more than one settings section is open');
    const bg = () => cv.evaluate((el) => el.style.background);
    const before = await bg();
    await p.getByTestId('photo-env-dark_studio').click();
    await p.waitForFunction((v) => document.querySelector('[data-testid=photo-canvas]').style.background !== v, before, { timeout: 5000 });
    await shot(p, 'S2');
    await axe(p, 'S2 environment light');
    await p.getByTestId('photo-reset-environment').click();
    // 배경은 설정이 바뀐 뒤 effect에서 칠해진다 — 클릭 직후 바로 읽지 않고 돌아올 때까지 기다린다
    await p.waitForFunction((v) => document.querySelector('[data-testid=photo-canvas]').style.background === v, before, { timeout: 5000 }).catch(() => undefined);
    expect(await bg() === before, 'Reset this section did not restore the environment');
    await p.getByTestId('photo-env-dark_studio').click();
    await open2('camera'); await p.getByTestId('photo-lens-tele').click(); await axe(p, 'S2 camera light');
    await open2('material'); await p.getByTestId('photo-material-clean').click(); await axe(p, 'S2 material light');
    await open2('output');
    expect(await p.getByTestId('photo-reset-environment').count() === 0 || await p.getByTestId('photo-sec-environment').getAttribute('aria-expanded') === 'false', 'two sections are open');
    await p.getByTestId('photo-transparent').click({ force: true });
    expect(await p.getByTestId('photo-shadow').count() === 0 || await p.getByTestId('photo-shadow').isDisabled().catch(() => true), 'the floor shadow stays editable with a transparent background');
    await p.getByTestId('photo-transparent').click({ force: true });
    await axe(p, 'S2 output light');
    await p.getByTestId('photo-settings-close').click();
    // 설정은 그대로 두고 촬영: 저장한 설정에 남는다 (환경 · 렌즈 · 재질)
    await p.getByTestId('photo-shutter').click(); await phase(p, 'saved');
    list = await results(p, id);
    const s = list[0].snapshot;
    expect(list.length === 2 && s.look.environment === 'dark_studio' && s.material === 'clean' && s.lens === 'tele' && s.frame.aspect === '16:9', `the saved settings are wrong: ${JSON.stringify({ l: list.length, look: s.look, m: s.material, lens: s.lens })}`);
    await p.getByTestId('photo-continue').click();

    // 8. 저장 실패 흉내(연결 끊김): PNG는 받을 수 있고, 작품에 쓰기는 잠기고, 나갈 때 경고한다
    await p.route('**/api/rpc/photo-results/savePhotoResult', (r) => r.fulfill({ status: 404, contentType: 'text/plain', body: 'offline' })); // 서버가 못 받은 것처럼 (404는 run.mjs가 콘솔 오류로 세지 않는다)
    await p.getByTestId('photo-shutter').click(); await phase(p, 'save_failed');
    expect(await p.getByTestId('photo-result-state').getAttribute('data-phase') === 'save_failed', 'the failure chip is missing');
    expect(await p.getByTestId('photo-retry-save').isVisible() && await p.getByTestId('photo-download').isVisible(), 'Save again / Download PNG are missing on a failed save');
    expect(await p.getByTestId('photo-use-cover').count() === 0 || await p.getByTestId('photo-use-cover').isDisabled(), 'Use as cover is usable before the photo is saved');
    const [dl] = await Promise.all([p.waitForEvent('download'), p.getByTestId('photo-download').click()]);
    expect(/\.png$/.test(dl.suggestedFilename()), `the download is not a PNG: ${dl.suggestedFilename()}`);
    await shot(p, 'S3-failed'); await axe(p, 'S3 failed light');
    await p.getByTestId('photo-back').click();
    await p.getByRole('dialog').waitFor({ timeout: 5000 });
    expect(/isn’t saved yet/.test(await p.getByRole('dialog').innerText()), 'leaving with an unsaved photo does not warn');
    await p.getByRole('button', { name: 'Keep editing' }).click();
    await p.unroute('**/api/rpc/photo-results/savePhotoResult');
    await p.getByTestId('photo-retry-save').click(); await phase(p, 'saved');
    list = await results(p, id);
    expect(list.length === 3, `saving again made ${list.length} results, expected 3 (one per photo)`);

    // 9. 나가기 → 사진·3D의 Shots N · 대표 · 갤러리는 그대로
    await p.getByTestId('photo-back').click();
    await p.waitForFunction(() => !location.search.includes('mode=photo'), null, { timeout: 8000 });
    await p.getByText('Shots 3').first().waitFor({ timeout: 15000 });
    list = await results(p, id);
    expect(list.every((r) => !r.usedIn.cover && !r.usedIn.gallery), 'leaving put a photo on the work');

    // 10. 다크
    await p.context().addCookies([{ name: 'lefa_theme', value: 'dark', url: base }]);
    await p.goto(`${workUrl}?tab=showcase&mode=photo`);
    await p.waitForSelector('[data-testid=photo-mode][data-state=ready]', { timeout: 60000 });
    await axe(p, 'S1 dark');
    await p.getByTestId('photo-settings-btn').click();
    for (const k of ['environment', 'camera', 'material', 'output']) { await open2(k); await axe(p, `S2 ${k} dark`); }
    await p.getByTestId('photo-settings-close').click();
    await p.getByTestId('photo-shutter').click(); await phase(p, 'saved'); await axe(p, 'S3 dark');
    await p.getByTestId('photo-continue').click();

    // 11. 휴대폰 390px: 가로 스크롤 없음 · 누르는 곳 44px · 설정은 아래 시트
    const m = await b.newContext({ storageState: await p.context().storageState(), viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    try {
      const mp = ready(await m.newPage());
      await mp.goto(`${workUrl}?tab=showcase&mode=photo`);
      await mp.waitForSelector('[data-testid=photo-mode][data-state=ready]', { timeout: 60000 });
      const small = async (label) => {
        const bad = await mp.evaluate(() => [...document.querySelectorAll('[data-testid=photo-mode] button, [data-testid=photo-mode] select, [data-testid=photo-mode] input, [data-testid=photo-mode] a, [data-testid=photo-mode] [role=switch], [data-testid=photo-mode] [role=radio]')]
          .filter((e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.position !== 'absolute' || (r.width > 0 && r.height > 0 && cs.visibility !== 'hidden'); })
          .filter((e) => { const r = e.getBoundingClientRect(); return (r.width < 43.5 || r.height < 43.5) && !e.closest('[aria-hidden=true]') && !(e instanceof HTMLInputElement && (e.type === 'range' || e.type === 'radio' || e.type === 'checkbox') && e.closest('label')); })
          .map((e) => `${e.getAttribute('data-testid') ?? e.getAttribute('aria-label') ?? e.textContent?.trim().slice(0, 20)} ${Math.round(e.getBoundingClientRect().width)}×${Math.round(e.getBoundingClientRect().height)}`).slice(0, 6));
        expect(bad.length === 0, `${label}: touch targets under 44px: ${bad.join(', ')}`);
        expect(await mp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1 && document.body.scrollWidth <= window.innerWidth + 1), `${label}: horizontal scroll at 390px`);
      };
      // 진입 직후에는 경고가 없고(저장된 16:9 초안이어도), 추천 구도 썸네일은 불러오는 동안 자리 표시 → 곧 그림
      expect(await mp.getByTestId('photo-cut').count() === 0, 'phone: the cut-off warning shows right after entering');
      await mp.waitForFunction(() => document.querySelectorAll('[data-testid^="photo-comp-"] img').length === 3, null, { timeout: 60000 });
      expect(await mp.getByTestId('photo-thumb-loading').count() === 0, 'phone: suggested thumbnails are still loading placeholders');
      await small('S1 phone'); await shot(mp, 'S1m');
      await mp.getByTestId('photo-settings-btn').click(); await mp.getByTestId('photo-settings').waitFor();
      for (const k of ['environment', 'camera', 'material', 'output']) { const h = mp.getByTestId(`photo-sec-${k}`); if ((await h.getAttribute('aria-expanded')) !== 'true') await h.click(); await small(`S2 ${k} phone`); }
      await mp.getByTestId('photo-settings-close').click();
      await mp.getByTestId('photo-shutter').click(); await phase(mp, 'saved');
      await small('S3 phone'); await shot(mp, 'S3m');
      await axe(mp, 'S3 phone dark');
    } finally { await m.close(); }

    // 마무리: 라이트로 돌려 둔다
    await p.context().addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    if (a11y.length) throw new Error(`axe violations:\n${a11y.join('\n')}`);
  },
};
