// Photo Mode를 Media Lab 이미지 만들기에서도 쓴다 (D30 · PHOTO_MODE + MEDIA_LAB_V2): New media › Image › 3D 작품 → "어떻게 만들까요?" → 3D 모델을 직접 촬영 → 같은 촬영 화면(origin=media, 화면비 네 가지 · 기본 4:5)
// → 결과 두 갈래(미디어 랩에서 편집 · 표지로 사용 / 갤러리에 추가) → "미디어 랩에서 편집" → 이미지 편집기의 "3D 촬영에서 가져왔어요" 카드 → 글자를 켜고 다시 촬영 → 글자는 그대로, 사진만 바뀜 → 작품에 사용.
// 3D 없는 작품 안내 · Studio 촬영 결과에도 같은 "미디어 랩에서 편집" · 표지로 쓴 뒤 결과 화면에 머묾(C4) · axe 라이트 · 다크 · 휴대폰 390px(가로 스크롤 없음 · 터치 44px).
// Try a sample(공식 샘플 모델)도 같은 "어떻게 만들까요?"를 거쳐 직접 촬영한다 — 샘플은 내 숨은 작품으로 한 번만 가져오고(Studio 목록에 없다), 편집기에 원작자 표기(CC BY)가 그려진다.
// MEDIA_LAB_V2 또는 PHOTO_MODE가 꺼져 있으면: ?origin=media를 무시하고 옛 촬영 화면 그대로 (미디어 랩 단추 없음), 새 단계 없음
import { AxeBuilder } from '@axe-core/playwright';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createWork, editorTab } from '../lib.mjs';

const MODEL = fileURLToPath(new URL('../../apps/worker/seed/samples/gingerbread-house-10267.mpd', import.meta.url));
const PHOTO = fileURLToPath(new URL('../../apps/worker/seed/photos/01.jpg', import.meta.url));
const ON = process.env.E2E_PHOTO_MODE !== '0' && process.env.E2E_MEDIA_V2 !== '0';

export default {
  name: 'Photo Mode from Media Lab: how-to-make step, the same shooting screen with the four image ratios, two ways after the shot, the editor card, shoot again keeps the text, no-3D work note, flags off',
  tags: ['media', 'studio', 'photo', 'a11y', 'mobile'],
  async run({ p, b, base, expect, ready, artifacts }) {
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/pml-${n}.png` }); };
    const a11y = [];
    const settle = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))).then(() => Promise.all(document.getAnimations().filter((x) => x.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined)))));
    const axe = async (page, label, scope) => {
      await settle(page);
      let ax = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']); if (scope) ax = ax.include(scope);
      const r = await ax.analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const skipTour = async (page) => { for (let i = 0; i < 3; i++) { const t = page.getByRole('button', { name: 'Skip tour' }); if (await t.count()) { await t.first().click().catch(() => undefined); await page.waitForTimeout(400); } } };
    const phase = (page, k) => page.waitForSelector(`[data-testid=photo-mode][data-phase="${k}"], [data-testid=photo-result][data-phase="${k}"]`, { timeout: 60000 });
    const stage = (page) => page.waitForSelector('[data-testid=photo-mode][data-state=ready]', { timeout: 60000 });
    const noScroll = async (page, label) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1 && document.body.scrollWidth <= window.innerWidth + 1), `${label}: horizontal scroll`);

    // 1. 3D 작품 (Gingerbread House) + 사진만 있는 작품
    const stamp = Date.now().toString(36);
    const A = await createWork(p, { base, title: `E2E PML ${stamp}` });
    await editorTab(p, 'Showcase');
    await p.setInputFiles('input[name=model]', MODEL);
    await p.getByRole('button', { name: 'Upload' }).click();
    await p.getByText('Ready', { exact: true }).first().waitFor({ timeout: 90000 });
    const B = await createWork(p, { base, title: `E2E PML photos ${stamp}` });
    await p.setInputFiles('input[type=file][accept^="image/jpeg"][multiple]', [PHOTO]);
    await p.locator('#se-panel-showcase .lf-sc__row').first().waitFor({ timeout: 20000 });

    const pick = async (page, title) => { await page.locator('label.lf-mwiz__row', { hasText: title }).click(); };

    // ── 플래그가 꺼졌을 때: 옛 화면 그대로 (새 단계 없음 · origin 무시 · 미디어 랩 단추 없음)
    if (!ON) {
      if (process.env.E2E_MEDIA_V2 === '0') {
        await p.goto(`${base}/studio/media/new?kind=image&source=work&work=${A.id}&how=1`);
        expect(await p.getByTestId('photo-how').count() === 0, 'the how-to-make step opens while Media Lab v2 is off');
      } else {
        await p.goto(`${base}/studio/media/new?kind=image`, { waitUntil: 'networkidle' }); await skipTour(p);
        await pick(p, `E2E PML ${stamp}`);
        await p.getByRole('button', { name: 'Continue' }).click();
        await p.locator('input[name="mv2-aspect"]').first().waitFor({ state: 'attached', timeout: 15000 });
        expect(await p.getByTestId('photo-how').count() === 0, 'the how-to-make step shows while Photo Mode is off');
        // 샘플도 마찬가지: 곧바로 Setup (샘플 복사본도 만들어지지 않는다)
        await p.goto(`${base}/studio/media/new?kind=image`, { waitUntil: 'networkidle' }); await skipTour(p);
        await p.locator('label.lf-mwiz__card', { hasText: 'Try a sample' }).click();
        await p.getByRole('button', { name: 'Continue' }).click();
        await p.locator('input[name="mv2-aspect"]').first().waitFor({ state: 'attached', timeout: 15000 });
        expect(await p.getByTestId('photo-how').count() === 0, 'the how-to-make step shows for a sample while Photo Mode is off');
        expect(Number(sqlRun(`select count(*) from projects where origin = 'media_lab' and exists (select 1 from unnest(tags) t where t like 'sample-copy:%')`)) === 0, 'a sample copy was made while Photo Mode is off');
      }
      if (process.env.E2E_PHOTO_MODE !== '0') {
        await p.goto(`${A.url}?tab=showcase&mode=photo&origin=media`);
        await stage(p);
        expect(await p.getByTestId('photo-ml-chip').count() === 0, 'origin=media changed the shooting screen while Media Lab v2 is off');
        await p.getByTestId('photo-shutter').click(); await phase(p, 'saved');
        expect(await p.getByTestId('photo-edit-medialab').count() === 0, 'the Edit in Media Lab button shows while Media Lab v2 is off');
        const r = await p.evaluate(async () => { const x = await fetch('/api/rpc/photo-results/createImageProject', { method: 'POST', headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' }, body: JSON.stringify({ json: [{ resultId: 'x', requestId: 'x' }] }) }); return `${x.status} ${await x.text()}`; });
        expect(r.startsWith('404') || /notFound|NOT_FOUND/.test(r), `createImageProject did not answer not-found while Media Lab v2 is off: ${r.slice(0, 120)}`);
      }
      return;
    }

    // 2. New media › Image: 3D 작품을 고르면 "어떻게 만들까요?" (기본은 지금 화면 그대로)
    await p.goto(`${base}/studio/media/new?kind=image`, { waitUntil: 'networkidle' }); await skipTour(p);
    await pick(p, `E2E PML ${stamp}`);
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.getByTestId('photo-how').waitFor({ timeout: 15000 });
    expect(await p.getByTestId('photo-how-current').isChecked() && !(await p.getByTestId('photo-how-shoot').isChecked()), 'the default way is not “Use the current view”');
    expect((await p.getByTestId('photo-how-work').innerText()).includes(`E2E PML ${stamp}`), 'the picked work is not shown');
    expect(await p.getByTestId('photo-how-continue').isVisible() && await p.getByTestId('photo-how-start').count() === 0, 'the primary button is wrong for “Use the current view”');
    await shot(p, 'how1'); await axe(p, 'how light', '[data-testid=photo-how]');
    // 지금 화면 그대로 → 옛 길(Setup)
    await p.getByTestId('photo-how-continue').click();
    await p.locator('input[name="mv2-aspect"]').first().waitFor({ state: 'attached', timeout: 15000 });
    await p.getByRole('button', { name: 'Back', exact: true }).click();
    await p.getByRole('button', { name: 'Continue' }).click(); await p.getByTestId('photo-how').waitFor();
    // 직접 촬영 → 주 버튼이 "Start shooting"
    await p.getByTestId('photo-how-shoot').check({ force: true });
    expect(await p.getByTestId('photo-how-start').isVisible() && await p.getByTestId('photo-how-continue').count() === 0, 'the primary button does not become Start shooting');
    expect((await p.getByTestId('photo-how-note').innerText()).includes('You’ll pick the aspect ratio there'), 'the shoot note is missing');
    await shot(p, 'how2');
    await p.getByTestId('photo-how-start').click();
    await p.waitForURL(/mode=photo&origin=media/, { timeout: 15000 });
    await stage(p);

    // 3. 촬영 화면 (Media Lab 출발): 화면비 네 가지 · 기본 4:5 · 위 문구 · 칩
    expect(await p.getByTestId('photo-aspect').inputValue() === '4:5', 'the default ratio is not 4:5');
    const opts = await p.getByTestId('photo-aspect').locator('option').evaluateAll((o) => o.map((x) => x.value));
    expect([...opts].sort().join() === ['1:1', '16:9', '4:5', '9:16'].sort().join(), `the ratios are ${opts.join(',')}`);
    expect((await p.getByTestId('photo-ml-chip').innerText()).includes('4:5'), 'the Media Lab image chip is missing');
    expect((await p.getByTestId('photo-exit').getAttribute('aria-label')) === 'Back to Media Lab', `the back label is ${await p.getByTestId('photo-exit').getAttribute('aria-label')}`);
    expect(/1638 × 2048/.test(await p.getByTestId('photo-size').innerText()), 'the 4:5 output size is wrong');
    await p.getByTestId('photo-settings-btn').click(); await p.getByTestId('photo-settings').waitFor();
    const sec = p.getByTestId('photo-sec-output'); if ((await sec.getAttribute('aria-expanded')) !== 'true') await sec.click();
    expect(await p.locator('button[data-testid^="photo-aspect-"]').count() === 4 && await p.locator('button[data-testid="photo-aspect-current"]').count() === 0, 'the settings panel offers more than the four image ratios');
    await p.getByTestId('photo-settings-close').click();
    await shot(p, 'shoot'); await axe(p, 'shoot light', '[data-testid=photo-mode]');
    // ← 는 출처 단계로 (고른 작품은 그대로)
    await p.getByTestId('photo-exit').click();
    await p.waitForURL(/\/studio\/media\/new\?.*how=1/, { timeout: 15000 });
    await p.getByTestId('photo-how').waitFor();
    expect((await p.getByTestId('photo-how-work').innerText()).includes(`E2E PML ${stamp}`) && await p.getByTestId('photo-how-shoot').isChecked(), 'going back lost the picked work or the way');
    await p.getByTestId('photo-how-start').click(); await stage(p);

    // 4. 촬영 → 결과 (Media Lab 출발): 주 버튼 "Edit in Media Lab", 작품에 쓰기는 두 번째 길
    await p.getByTestId('photo-shutter').click(); await phase(p, 'saved');
    const edit = p.getByTestId('photo-edit-medialab');
    expect(await edit.isVisible() && await edit.isEnabled(), 'Edit in Media Lab is not usable after saving');
    expect(await p.getByTestId('photo-use-cover').isEnabled() && await p.getByTestId('photo-add-gallery').isEnabled(), 'Use as cover / Add to gallery are not usable');
    const firstBtn = await p.locator('.lf-phr-acts button').first().getAttribute('data-testid');
    expect(firstBtn === 'photo-edit-medialab', `the first action is ${firstBtn}, expected Edit in Media Lab`);
    expect((await p.getByTestId('photo-back-link').innerText()).trim() === 'Back to Media Lab', 'the back link text is wrong');
    expect(/4:5/.test(await p.locator('.lf-phr-info').innerText()), 'the result does not say 4:5');
    await shot(p, 'result'); await axe(p, 'result light', '[data-testid=photo-result]');
    // 표지로 사용 → 같은 S4 비교 창 → 결과 화면에 머물며 "표지로 썼어요" (C4)
    await p.getByTestId('photo-use-cover').click();
    await p.waitForSelector('[data-testid=photo-apply]:not([data-kind=loading])', { timeout: 20000 });
    await p.getByTestId('photo-apply-confirm').click();
    await p.getByTestId('photo-applied').waitFor({ timeout: 20000 });
    expect(await p.getByTestId('photo-result').count() === 1 && /mode=photo/.test(p.url()), 'applying the cover left the result screen');
    expect(await p.getByTestId('photo-use-cover').isDisabled() && (await p.getByTestId('photo-use-cover').innerText()).includes('This is the cover'), 'the cover button does not say it is the cover');
    expect((await p.getByTestId('photo-applied').innerText()).includes(`E2E PML ${stamp}`), 'the applied note does not name the work');
    expect(await edit.isEnabled(), 'Edit in Media Lab is not usable after using it as the cover');
    await shot(p, 'cover'); await axe(p, 'applied light', '[data-testid=photo-result]');

    // 5. 미디어 랩에서 편집 → 이미지 편집기: 같은 설정으로 다시 그린 이미지 + "3D 촬영에서 가져왔어요" 카드
    await edit.click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit/, { timeout: 60000 });
    const projectId = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    await p.getByTestId('image-layers').waitFor({ timeout: 30000 }); await skipTour(p);
    const card = p.getByTestId('photo-source-card'); await card.waitFor({ timeout: 15000 });
    const mode = await card.getAttribute('data-mode');
    expect(mode === 'rebuild' || mode === 'backdrop', `the card mode is ${mode}`);
    expect((await card.innerText()).includes('Brought in from a 3D shot') && /v1/.test(await card.innerText()), 'the card text is wrong');
    expect(await card.locator('img').count() === 1, 'the card has no thumbnail');
    expect(await p.getByTestId('photo-source-reshoot').isVisible() && await p.getByTestId('photo-source-use').isVisible(), 'the card is missing Shoot again / Use on the work');
    expect(/Text and retouching you add stay/.test(await card.innerText()), 'the card does not say text stays');
    const resultOf = () => sqlRun(`select coalesce(photo_result_id::text, '') from media_projects where id = '${projectId}'`);
    const firstResult = await resultOf(); expect(firstResult.length === 36, `the project is not linked to the shot: "${firstResult}"`);
    await shot(p, 'editor'); await axe(p, 'editor card light', '[data-testid=photo-source-card]');

    // 6. 글자를 켜고 다시 촬영 → 같은 촬영 화면(편집기에서 온 것) → 저장 → 편집기에 쓰기 → 글자는 그대로, 사진만 바뀐다
    await p.locator('label', { hasText: 'Work name' }).first().click();
    await p.locator('[data-layer-clip]').filter({ hasText: `E2E PML ${stamp}` }).first().waitFor({ timeout: 15000 });
    await p.getByTestId('photo-source-reshoot').click();
    await p.waitForURL(/mode=photo&origin=media&edit=/, { timeout: 30000 });
    await stage(p);
    expect((await p.getByTestId('photo-exit').getAttribute('aria-label')) === 'Back to the editor', 'the back label from the editor is wrong');
    await p.getByTestId('photo-aspect').selectOption('1:1');
    await p.getByTestId('photo-shutter').click(); await phase(p, 'saved');
    expect(await p.getByTestId('photo-use-in-editor').isVisible() && await p.getByTestId('photo-use-cover').count() === 0 && await p.getByTestId('photo-edit-medialab').count() === 0, 'the result from the editor is not “Use in the editor” only');
    await shot(p, 'reshoot-result');
    await p.getByTestId('photo-use-in-editor').click();
    await p.waitForURL(new RegExp(`/studio/media/projects/${projectId}/edit`), { timeout: 60000 });
    await p.getByTestId('image-layers').waitFor({ timeout: 30000 }); await skipTour(p);
    await p.getByTestId('photo-source-card').waitFor();
    expect(await p.locator('[data-layer-clip]').filter({ hasText: `E2E PML ${stamp}` }).count() >= 1, 'the text layer is gone after shooting again');
    const secondResult = await resultOf(); expect(secondResult.length === 36 && secondResult !== firstResult, 'shooting again did not swap the photo of the project');
    expect(Number(sqlRun(`select count(*) from media_projects where id = '${projectId}'`)) === 1 && Number(sqlRun(`select count(*) from media_projects where kind = 'image' and work_id = '${A.id}'`)) === 1, 'shooting again made another project');

    // 7. 카드의 "작품에 사용" → 표지 · 갤러리 고르기 → 같은 비교 창
    await p.getByTestId('photo-source-use').click();
    await p.getByTestId('photo-source-gallery').click();
    await p.waitForSelector('[data-testid=photo-apply]:not([data-kind=loading])', { timeout: 20000 });
    expect(await p.getByTestId('photo-apply').getAttribute('data-kind') === 'add', 'the card’s “Add to gallery” does not open the add comparison');
    await p.getByTestId('photo-apply-cancel').click();

    // 8. 작품 편집(Studio) 출발의 결과에도 같은 "미디어 랩에서 편집" (두 번째 길) — 표지로 쓰기가 주 버튼
    await p.goto(`${A.url}?tab=showcase&mode=photo`); await stage(p);
    expect(await p.getByTestId('photo-ml-chip').count() === 0 && (await p.getByTestId('photo-exit').getAttribute('aria-label')) === 'Back to work', 'the Studio shooting screen changed');
    expect(await p.getByTestId('photo-aspect').locator('option').count() === 5, 'the Studio shooting screen lost a ratio');
    await p.getByTestId('photo-shutter').click(); await phase(p, 'saved');
    const first2 = await p.locator('.lf-phr-acts button').first().getAttribute('data-testid');
    expect(first2 === 'photo-use-cover' || first2 === 'photo-add-gallery', `Studio result: the first action is ${first2}`);
    expect(await p.getByTestId('photo-edit-medialab').isEnabled(), 'Studio result: Edit in Media Lab is missing');
    await shot(p, 'studio-result'); await axe(p, 'studio result light', '[data-testid=photo-result]');
    await p.getByTestId('photo-edit-medialab').click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit/, { timeout: 60000 });
    await p.getByTestId('photo-source-card').waitFor({ timeout: 30000 });

    // 9. 3D 없는 작품 (A3): 사진만 있는 작품은 안내 · 옛 길(사진으로 이미지)은 그대로
    await p.goto(`${base}/studio/media/new?kind=image`, { waitUntil: 'networkidle' }); await skipTour(p);
    await pick(p, `E2E PML photos ${stamp}`);
    expect(/has no 3D model yet/.test(await p.getByTestId('photo-no-model').innerText()), 'the no-3D note is missing');
    await axe(p, 'no 3D note light', '[data-testid=photo-no-model]');
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.locator('input[name="mv2-aspect"]').first().waitFor({ state: 'attached', timeout: 15000 });
    expect(await p.getByTestId('photo-how').count() === 0, 'a work without 3D gets the how-to-make step');
    // 3D 없는 작품의 촬영 주소는 촬영 화면을 열지 않는다
    await p.goto(`${B.url}?tab=showcase&mode=photo&origin=media`);
    await p.locator('#se-panel-showcase').waitFor({ state: 'visible', timeout: 15000 });
    expect(await p.getByTestId('photo-mode').count() === 0, 'a work without a 3D model opened the shooting screen');

    // 9b. Try a sample: 같은 "어떻게 만들까요?" → 직접 촬영 → 샘플을 내 숨은 작품으로 가져와 촬영 → 편집기 카드 + 원작자 표기 (CC BY)
    const me = sqlRun(`select owner_id from projects where id = '${A.id}'`);
    const copies = () => Number(sqlRun(`select count(*) from projects where owner_id = '${me}' and origin = 'media_lab' and exists (select 1 from unnest(tags) t where t like 'sample-copy:%')`));
    expect(copies() === 0, 'a sample copy exists before anyone shot a sample');
    const sampleId = sqlRun(`select pr.id from projects pr join profiles pf on pf.user_id = pr.owner_id where pf.handle = 'samples' and pr.title = 'Gingerbread House' and pr.status = 'published' limit 1`);
    expect(sampleId.length === 36, 'the seed has no Gingerbread House sample');
    const openSampleHow = async (page) => {
      await page.goto(`${base}/studio/media/new?kind=image`, { waitUntil: 'networkidle' }); await skipTour(page);
      await page.locator('label.lf-mwiz__card', { hasText: 'Try a sample' }).click();
      await page.locator('label', { hasText: 'Gingerbread House' }).first().click();
      await page.getByRole('button', { name: 'Continue' }).click();
      await page.getByTestId('photo-how').waitFor({ timeout: 15000 });
    };
    await openSampleHow(p);
    expect((await p.getByTestId('photo-how-work').innerText()).includes('Gingerbread House') && await p.getByTestId('photo-how-current').isChecked(), 'the sample how step shows the wrong model or default way');
    expect(copies() === 0, 'opening the how step already copied the sample');
    await shot(p, 'sample-how'); await axe(p, 'sample how light', '[data-testid=photo-how]');
    await p.getByTestId('photo-how-shoot').check({ force: true });
    await p.getByTestId('photo-how-start').click();
    await p.waitForURL(/mode=photo&origin=media/, { timeout: 30000 });
    await stage(p);
    expect(copies() === 1, `the sample was not copied once (${copies()})`);
    await p.getByTestId('photo-shutter').click(); await phase(p, 'saved');
    expect(await p.getByTestId('photo-edit-medialab').isEnabled() && await p.getByTestId('photo-use-cover').count() === 0 && await p.getByTestId('photo-add-gallery').count() === 0, 'the sample result offers work buttons or lacks Edit in Media Lab');
    await shot(p, 'sample-result'); await axe(p, 'sample result light', '[data-testid=photo-result]');
    // ← 는 샘플의 "어떻게 만들까요?"로
    await p.getByTestId('photo-back-link').click();
    await p.waitForURL(/\/studio\/media\/new\?.*source=sample.*how=1/, { timeout: 15000 });
    await p.getByTestId('photo-how').waitFor();
    expect((await p.getByTestId('photo-how-work').innerText()).includes('Gingerbread House'), 'going back from a sample shot lost the sample');
    await p.getByTestId('photo-how-shoot').check({ force: true }); await p.getByTestId('photo-how-start').click(); await stage(p);
    expect(copies() === 1, 'shooting the same sample again made another copy');
    await p.getByTestId('photo-shutter').click(); await phase(p, 'saved');
    await p.getByTestId('photo-edit-medialab').click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit/, { timeout: 60000 });
    const sampleProject = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    await p.getByTestId('image-layers').waitFor({ timeout: 30000 }); await skipTour(p);
    const sc = p.getByTestId('photo-source-card'); await sc.waitFor({ timeout: 15000 });
    expect(await p.getByTestId('photo-source-reshoot').isVisible() && await p.getByTestId('photo-source-use').count() === 0, 'the sample card lacks Shoot again or still offers Use on the work');
    expect(await p.getByTestId('credit-line').first().innerText() === 'Model: Orion Pobursky · CC BY 2.0', 'the sample credit line is missing in the editor');
    expect(sqlRun(`select count(*) from media_project_assets where project_id = '${sampleProject}' and kind = 'model' and meta->>'sample' = 'true'`) === '1', 'the project’s model file is not marked as a sample');
    await shot(p, 'sample-editor'); await axe(p, 'sample editor card light', '[data-testid=photo-source-card]');
    // 숨은 작품은 Studio 목록에 없다
    await p.goto(`${base}/studio/projects`, { waitUntil: 'networkidle' }); await skipTour(p);
    expect(await p.getByText('Gingerbread House', { exact: true }).count() === 0, 'the sample copy shows in the Studio work list');

    // 10. 다크
    await p.context().addCookies([{ name: 'lefa_theme', value: 'dark', url: base }]);
    await p.goto(`${base}/studio/media/new?kind=image&source=work&work=${A.id}&how=1`, { waitUntil: 'networkidle' }); await skipTour(p);
    await p.getByTestId('photo-how').waitFor(); await axe(p, 'how dark', '[data-testid=photo-how]');
    await p.goto(`${A.url}?tab=showcase&mode=photo&origin=media`); await stage(p); await axe(p, 'shoot dark', '[data-testid=photo-mode]');
    await p.getByTestId('photo-shutter').click(); await phase(p, 'saved'); await axe(p, 'result dark', '[data-testid=photo-result]');
    await p.getByTestId('photo-edit-medialab').click();
    await p.getByTestId('photo-source-card').waitFor({ timeout: 60000 }); await axe(p, 'editor card dark', '[data-testid=photo-source-card]');

    // 11. 휴대폰 390px: 선택 · 촬영 · 결과 — 가로 스크롤 없음 · 누르는 곳 44px
    const m = await b.newContext({ storageState: await p.context().storageState(), viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    try {
      const mp = ready(await m.newPage());
      await mp.goto(`${base}/studio/media/new?kind=image&source=work&work=${A.id}&how=1`, { waitUntil: 'networkidle' }); await skipTour(mp);
      await mp.getByTestId('photo-how').waitFor();
      await noScroll(mp, 'how phone'); await shot(mp, 'how-m');
      const tg = await mp.evaluate(() => [...document.querySelectorAll('[data-testid=photo-how] button, [data-testid=photo-how] label.lf-mhow__card')].map((e) => { const r = e.getBoundingClientRect(); return { n: e.getAttribute('data-testid') ?? e.textContent.trim().slice(0, 18), w: r.width, h: r.height }; }).filter((x) => x.w < 43.5 || x.h < 43.5));
      expect(tg.length === 0, `how phone: touch targets under 44px: ${JSON.stringify(tg)}`);
      // 샘플의 같은 단계도 휴대폰에서 가로 스크롤 없이 (샘플 id는 시드 것)
      await mp.goto(`${base}/studio/media/new?kind=image&source=sample&sample=${sampleId}&how=1`, { waitUntil: 'networkidle' }); await skipTour(mp);
      await mp.getByTestId('photo-how').waitFor();
      await noScroll(mp, 'sample how phone'); await shot(mp, 'sample-how-m');
      await mp.goto(`${base}/studio/media/new?kind=image&source=work&work=${A.id}&how=1`, { waitUntil: 'networkidle' }); await skipTour(mp);
      await mp.getByTestId('photo-how').waitFor();
      await mp.getByTestId('photo-how-shoot').check({ force: true });
      await mp.getByTestId('photo-how-start').click();
      await mp.waitForSelector('[data-testid=photo-mode][data-state=ready]', { timeout: 60000 });
      await noScroll(mp, 'shoot phone'); await shot(mp, 'shoot-m');
      const sm = await mp.evaluate(() => [...document.querySelectorAll('[data-testid=photo-mode] button, [data-testid=photo-mode] select')].filter((e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && (r.width < 43.5 || r.height < 43.5) && !e.closest('[aria-hidden=true]'); }).map((e) => `${e.getAttribute('data-testid') ?? e.getAttribute('aria-label')} ${Math.round(e.getBoundingClientRect().width)}×${Math.round(e.getBoundingClientRect().height)}`).slice(0, 6));
      expect(sm.length === 0, `shoot phone: touch targets under 44px: ${sm.join(', ')}`);
      await mp.getByTestId('photo-shutter').click(); await phase(mp, 'saved');
      await noScroll(mp, 'result phone'); await shot(mp, 'result-m');
      const rm = await mp.evaluate(() => [...document.querySelectorAll('[data-testid=photo-result] button')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (r.width < 43.5 || r.height < 43.5); }).map((e) => `${e.getAttribute('data-testid') ?? e.getAttribute('aria-label')} ${Math.round(e.getBoundingClientRect().width)}×${Math.round(e.getBoundingClientRect().height)}`));
      expect(rm.length === 0, `result phone: touch targets under 44px: ${rm.join(', ')}`);
      expect(await mp.getByTestId('photo-edit-medialab').isVisible() && await mp.getByTestId('photo-use-on-work').isVisible(), 'phone: the result bar lacks Edit in Media Lab / Use on the work');
      await mp.getByTestId('photo-use-on-work').click();
      await mp.locator('.lf-phr-sheet').waitFor(); await settle(mp);
      expect(await mp.getByTestId('photo-use-cover').isVisible() && await mp.getByTestId('photo-add-gallery').isVisible(), 'phone: “Use on the work” does not offer the cover and the gallery');
      await axe(mp, 'result phone sheet dark', '[data-testid=photo-result]');
    } finally { await m.close(); }

    await p.context().addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    if (a11y.length) throw new Error(`axe violations:\n${a11y.join('\n')}`);
  },
};
