// Photo Mode 작품에 사용 · 촬영한 사진 (S-E · PHOTO_MODE): 촬영 → S3 '대표로 사용' → S4 비교(실제 카드 비율, 취소는 아무것도 안 바꿈) → 확정 → 작품 화면에서 대표 → '촬영한 사진' S5(최근순 · 배지 · 선택 순서 · 위아래) →
// 두 장 추가(이미 있는 것은 건너뜀) → 대표 교체(기존 대표는 갤러리에 그대로 · 9:16은 카드에서 크게 잘린다는 안내) → 다른 탭이 먼저 바꾸면 최신으로 다시 비교하고 '다시 확인' 뒤에만 적용 →
// 공개 작품은 편집본에만 저장(안내) → 쓰는 사진은 못 지움(사용 위치) · 갤러리에서 뺀 뒤엔 지움 → PNG 다운로드 → 이전 모델 버전 사진(현재 버전에서 새로 찍기 · 설정 복원) → shot=결과 주소 → axe 라이트 · 다크 · 휴대폰 390px.
// PHOTO_MODE가 꺼져 있으면(E2E_PHOTO_MODE=0): mode=shots를 무시하고 옛 사진·3D 화면 그대로 (촬영한 사진 단추 없음)
import { AxeBuilder } from '@axe-core/playwright';
import { appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { editorTab, findSmallTargets, publishDraft, publishProject } from '../lib.mjs';

const MODEL = fileURLToPath(new URL('../../apps/worker/seed/samples/gingerbread-house-10267.mpd', import.meta.url));
const ON = process.env.E2E_PHOTO_MODE !== '0';

export default {
  name: 'Photo Mode use on work and My shots: cover compare, add many without duplicates, replace cover, stale compare, published note, delete guard, old model version; flag off keeps the old tab',
  tags: ['studio', 'photo', 'a11y', 'mobile'],
  async run({ p, b, base, expect, ready, artifacts }) {
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') { await settle(page); await page.screenshot({ path: `${artifacts}/photo-${n}.png` }); } };
    const a11y = [];
    const T0 = Date.now(); const L = (m) => process.env.E2E_TRACE && appendFileSync(process.env.E2E_TRACE, `${((Date.now() - T0) / 1000).toFixed(1)} ${m}\n`);
    const settle = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))).then(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined)))));
    const axe = async (page, label) => {
      L(`axe ${label}`); await settle(page);
      // 화면 뒤의 옛 작품 편집기는 이 슬라이스의 것이 아니다 (공개 중인 작품에서 뺀 사진 줄의 대비는 따로 본다): S5 · S4 · S3만 센다
      const scope = ['[data-testid=photo-shots]', '[data-testid=photo-apply]', '.lf-pa', '.lf-confirm'].filter(Boolean);
      let ax = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']);
      for (const q of scope) if (await page.locator(q).count()) ax = ax.include(q);
      const r = await ax.analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    /** 결과 로더: 이 작품의 촬영 결과(최근순) + 작품의 대표 · 갤러리. 꺼져 있으면 null */
    const load = async (page, id) => page.evaluate(async (wid) => {
      const r = await fetch(`/api/load/photo-results?__p=${encodeURIComponent(JSON.stringify({ id: wid }))}&__path=/studio/projects/${wid}`, { credentials: 'same-origin' });
      const j = JSON.parse(await r.text()); const env = j.json ?? j;
      return env.data ?? null;
    }, id);
    const phase = (page, k) => page.waitForSelector(`[data-testid=photo-mode][data-phase="${k}"], [data-testid=photo-result][data-phase="${k}"]`, { timeout: 60000 });
    const gallery = async (page, id) => (await load(page, id)).work.gallery.map((g) => g.id);
    const stage = (page) => page.waitForSelector('[data-testid=photo-mode][data-state=ready]', { timeout: 60000 });

    // 1. 새 작품 + Gingerbread House 모델
    await p.goto(`${base}/studio/projects/new`);
    await p.fill('input[name=title]', 'E2E Photo Apply');
    await p.selectOption('select[name=category]', 'Vehicles');
    await Promise.all([p.waitForURL(/\/studio\/projects\/[0-9a-f-]{36}/), p.getByRole('button', { name: 'Create work' }).click()]);
    const workUrl = p.url().split('?')[0]; const id = /projects\/([0-9a-f-]{36})/.exec(workUrl)[1];
    await editorTab(p, 'Showcase');
    await p.setInputFiles('input[name=model]', MODEL);
    await p.getByRole('button', { name: 'Upload' }).click();
    await p.getByText('Ready', { exact: true }).first().waitFor({ timeout: 90000 });
    await p.goto(`${workUrl}?tab=showcase`);
    await p.locator('[data-testid=model-more], button:has-text("Use this view as cover")').first().waitFor({ timeout: 60000 }); // 3D 모델 구역 (사진 없이 모델만 있는 작품은 처음부터 그 구역) — 사진 모드가 켜져 있으면 표지 단추는 ⋯ 안에

    // ── 플래그가 꺼졌을 때: 옛 화면 그대로
    if (!ON) {
      expect(await p.getByTestId('photo-shots-open').count() === 0, 'the Shots button shows while PHOTO_MODE is off');
      await p.goto(`${workUrl}?tab=showcase&mode=shots`);
      await p.getByRole('button', { name: 'Use this view as cover' }).waitFor({ timeout: 30000 }); // 꺼지면 옛 화면: 단추가 그대로 보인다
      expect(await p.getByTestId('photo-shots').count() === 0, 'mode=shots opened My shots while PHOTO_MODE is off');
      expect(await load(p, id) === null, 'the photo results loader answered while PHOTO_MODE is off');
      return;
    }

    /** 촬영 화면에서 한 장 찍고 S3(저장됨)까지. S1이 아니면 연다 */
    const shoot = async (page, aspect = '16:9') => {
      L(`shoot ${aspect}`);
      if (!(await page.getByTestId('photo-shutter').count())) { await page.goto(`${workUrl}?tab=showcase&mode=photo`); await stage(page); }
      await page.getByTestId('photo-aspect').selectOption(aspect);
      await page.getByTestId('photo-shutter').click();
      await phase(page, 'saved');
    };
    const newest = async (page) => (await load(page, id)).results[0];
    const row = (page, rid) => page.locator(`[data-testid=photo-shot][data-id="${rid}"]`);
    const toShots = async (page) => { await page.goto(`${workUrl}?tab=showcase&mode=shots`); await page.waitForSelector('[data-testid=photo-shots][data-state=ready]', { timeout: 30000 }); };
    const confirm = async (page) => { await page.getByTestId('photo-apply-confirm').click(); await page.waitForFunction(() => !location.search.includes('mode='), null, { timeout: 20000 }); };
    const applyOpen = (page) => page.waitForSelector('[data-testid=photo-apply]:not([data-kind=loading])', { timeout: 20000 });
    const applyKind = (page) => page.getByTestId('photo-apply').getAttribute('data-kind');

    L('model ready');
    // 2. 첫 촬영 → S3 → 대표로 사용 → S4 (첫 대표). 취소는 아무것도 바꾸지 않는다
    await p.getByTestId('photo-open').click();
    await stage(p);
    await shoot(p, '16:9');
    const A = await newest(p);
    expect(await p.getByTestId('photo-use-cover').count() === 1 && await p.getByTestId('photo-add-gallery').count() === 1, 'S3 does not offer Use as cover and Add to gallery once the photo is saved');
    await p.getByTestId('photo-use-cover').click();
    await applyOpen(p);
    expect(await applyKind(p) === 'first_cover', `S4 kind for the first cover is ${await applyKind(p)}`);
    // 미리보기는 실제 작품 카드와 같은 CSS: 384:220 · cover, 원본 PNG는 자르지 않는다
    const card = p.getByTestId('photo-apply-card').locator('.lf-thumb');
    const cb = await card.boundingBox();
    expect(Math.abs(cb.width / cb.height - 384 / 220) < 0.03, `the card preview ratio is ${(cb.width / cb.height).toFixed(3)}, expected ${(384 / 220).toFixed(3)}`);
    expect(await card.locator('img').evaluate((i) => getComputedStyle(i).objectFit) === 'cover', 'the card preview does not use object-fit: cover');
    expect(await p.getByTestId('photo-apply-crop').count() === 0, 'a 16:9 photo shows the “cut off” note');
    expect(await p.getByTestId('photo-apply-published').count() === 0, 'a draft work shows the published note');
    await shot(p, 'S4'); await axe(p, 'S4 light');
    await p.getByTestId('photo-apply-cancel').click();
    await p.getByTestId('photo-result').waitFor();
    let st = await load(p, id);
    expect(st.work.coverId === null && st.work.gallery.length === 0, 'cancelling S4 changed the work');
    await p.getByTestId('photo-use-cover').click();
    await applyOpen(p);
    await confirm(p);
    st = await load(p, id);
    expect(st.work.coverId === A.mediaId && st.work.gallery.length === 1 && st.results[0].usedIn.cover && st.results[0].usedIn.gallery, 'Use as cover did not set the cover and add the photo once');
    await p.locator('#se-panel-showcase').getByText('Cover', { exact: true }).first().waitFor({ timeout: 15000 }); // S0: 대표 배지 (고른 사진)
    await shot(p, 'S0-cover');

    // 3. 사진 더 찍기: 1:1 · 16:9 · 16:9 → S1 하단 'Shots N' → S5 (최근순)
    await p.goto(`${workUrl}?tab=showcase&mode=photo`); await stage(p);
    await shoot(p, '1:1'); const B = await newest(p); await p.getByTestId('photo-continue').click(); await p.getByTestId('photo-shutter').waitFor();
    await shoot(p, '16:9'); const C = await newest(p); await p.getByTestId('photo-continue').click(); await p.getByTestId('photo-shutter').waitFor();
    await shoot(p, '16:9'); const D = await newest(p); await p.getByTestId('photo-continue').click(); await p.getByTestId('photo-shutter').waitFor();
    await p.getByTestId('photo-open-shots').click();
    await p.waitForSelector('[data-testid=photo-shots][data-state=ready]');
    expect(p.url().includes('mode=shots') && p.url().includes('from=photo'), 'S5 opened from the shooting screen has no from=photo');
    expect((await p.getByTestId('photo-shots-title').innerText()).includes('4'), 'the S5 title does not count 4 shots');
    const ids = await p.getByTestId('photo-shot').evaluateAll((els) => els.map((e) => e.getAttribute('data-id')));
    expect(ids.join() === [D.id, C.id, B.id, A.id].join(), `S5 is not newest first: ${ids.join()}`);
    expect(await row(p, A.id).locator('.lf-psh__badge').count() === 2, 'the cover photo does not show the Cover and Gallery badges');
    expect(await row(p, D.id).locator('.lf-psh__badge').count() === 0, 'a photo that is not on the work shows a badge');
    // 작품으로 돌아가는 곳: S1에서 왔으니 S1로
    await p.getByTestId('photo-shots-back').click(); await stage(p);
    await p.getByTestId('photo-exit').click(); await p.waitForFunction(() => !location.search.includes('mode='));

    // 4. S5에서 두 장 선택: 선택 순서 번호 · 위아래 · 갤러리에 추가(맨 뒤, 대표 유지)
    await toShots(p);
    await row(p, C.id).click(); await row(p, D.id).click();
    await p.getByTestId('photo-shots-many').waitFor();
    expect(await row(p, C.id).locator('.lf-psh__check').innerText() === '1' && await row(p, D.id).locator('.lf-psh__check').innerText() === '2', 'selection numbers do not follow the order of the clicks');
    await p.locator('[data-testid=photo-shots-row][data-id="' + C.id + '"] [data-move=down]').click();
    expect(await row(p, D.id).locator('.lf-psh__check').innerText() === '1', 'Move down did not change the order');
    await shot(p, 'S5b'); await axe(p, 'S5 many light');
    await p.getByTestId('photo-shots-add-many').click();
    await applyOpen(p);
    expect(await applyKind(p) === 'add' && /2/.test(await p.getByTestId('photo-apply-confirm').innerText()), `S4 add: kind ${await applyKind(p)}, button “${await p.getByTestId('photo-apply-confirm').innerText()}”`);
    expect(/2.*3/.test(await p.getByTestId('photo-apply-order-note').innerText()), `the order note does not name #2 to #3: ${await p.getByTestId('photo-apply-order-note').innerText()}`);
    await shot(p, 'S4-add');
    await confirm(p);
    st = await load(p, id);
    expect(st.work.gallery.map((g) => g.id).join() === [A.mediaId, D.mediaId, C.mediaId].join() && st.work.coverId === A.mediaId, 'adding two photos did not keep the cover and put them at the end in the chosen order');

    // 5. 중복 방지: 이미 든 D + 새 B → 한 장만 추가, 건너뛴 수를 알린다
    await toShots(p);
    await row(p, B.id).click(); await row(p, D.id).click();
    await p.getByTestId('photo-shots-add-many').click();
    await applyOpen(p);
    expect(await p.getByTestId('photo-apply-skipped').count() === 1 && /1/.test(await p.getByTestId('photo-apply-confirm').innerText()), 'S4 does not show the skipped duplicate count');
    await confirm(p);
    expect((await gallery(p, id)).join() === [A.mediaId, D.mediaId, C.mediaId, B.mediaId].join(), 'a duplicate was added to the gallery');

    // 6. 대표 교체: 9:16 새 사진 → 카드에서 크게 잘린다는 안내 · 취소하면 그대로 · 확정하면 기존 대표는 제자리
    await p.goto(`${workUrl}?tab=showcase&mode=photo`); await stage(p);
    await shoot(p, '9:16'); const E = await newest(p); await p.getByTestId('photo-continue').click(); await p.getByTestId('photo-shutter').waitFor();
    await shoot(p, '16:9'); const F = await newest(p); await p.getByTestId('photo-continue').click(); await p.getByTestId('photo-shutter').waitFor();
    await shoot(p, '16:9'); const G = await newest(p); await p.getByTestId('photo-continue').click(); await p.getByTestId('photo-shutter').waitFor();
    await toShots(p);
    await row(p, E.id).click();
    await p.getByTestId('photo-shots-cover').click();
    await applyOpen(p);
    expect(await applyKind(p) === 'replace_cover', `S4 kind for a new cover is ${await applyKind(p)}`);
    expect(await p.getByTestId('photo-apply-crop').count() === 1 && /top and bottom/.test(await p.getByTestId('photo-apply-crop').innerText()), 'a 9:16 cover does not warn that the card cuts it');
    expect(await p.getByTestId('photo-apply-now').count() === 1 && await p.getByTestId('photo-apply-new').count() === 1, 'S4 does not compare the current and the new cover');
    await shot(p, 'S4-replace'); await axe(p, 'S4 replace light');
    await p.getByTestId('photo-apply-cancel').click();
    st = await load(p, id);
    expect(st.work.coverId === A.mediaId && st.work.gallery.length === 4, 'cancelling the cover change changed the work');
    await p.getByTestId('photo-shots-cover').click(); await applyOpen(p); await confirm(p);
    st = await load(p, id);
    const g1 = st.work.gallery.map((g) => g.id);
    expect(st.work.coverId === E.mediaId && g1[0] === A.mediaId && g1[4] === E.mediaId && g1.length === 5, `the cover change moved or dropped the old cover: ${g1.length} items, cover ${st.work.coverId === E.mediaId}`);

    // 7. 다른 탭이 먼저 바꾸면: 최신으로 다시 비교하고 '다시 확인' 뒤에만 적용한다
    await toShots(p);
    await row(p, F.id).click();
    await p.getByTestId('photo-shots-gallery').click();
    await applyOpen(p);
    const p2 = ready(await p.context().newPage());
    try {
      await p2.goto(`${workUrl}?tab=showcase&mode=shots`); await p2.waitForSelector('[data-testid=photo-shots][data-state=ready]');
      await row(p2, G.id).click(); await p2.getByTestId('photo-shots-gallery').click(); await applyOpen(p2);
      await p2.getByTestId('photo-apply-confirm').click(); await p2.waitForFunction(() => !location.search.includes('mode='), null, { timeout: 20000 });
    } finally { await p2.close(); }
    await p.getByTestId('photo-apply-confirm').click();
    await p.getByTestId('photo-apply-stale').waitFor({ timeout: 15000 });
    expect(await p.getByTestId('photo-apply-confirm').getAttribute('data-stale') !== null, 'the button is not “Check again” after the work changed');
    expect((await gallery(p, id)).includes(G.mediaId) && !(await gallery(p, id)).includes(F.mediaId), 'the stale apply wrote before re-checking');
    await shot(p, 'S4-stale');
    await p.getByTestId('photo-apply-confirm').click(); // 다시 확인
    expect(await p.getByTestId('photo-apply-confirm').getAttribute('data-stale') === null && await p.getByTestId('photo-apply-stale').count() === 0, 'Check again did not clear the notice');
    await confirm(p);
    const g2 = await gallery(p, id);
    expect(g2.join() === [...g1, G.mediaId, F.mediaId].join(), 'after Check again the photo did not join the end of the latest gallery');

    // 8. 공개 작품: 편집본에만 저장 — 안내와 Publish changes 흐름
    await p.goto(`${workUrl}?tab=publish`);
    await publishProject(p);
    await p.goto(`${workUrl}?tab=showcase&mode=photo`); await stage(p);
    await shoot(p, '16:9'); const H = await newest(p);
    await p.getByTestId('photo-add-gallery').click();
    await applyOpen(p);
    expect(await p.getByTestId('photo-apply-published').count() === 1, 'a published work does not say the photo is saved to the edited version');
    await axe(p, 'S4 published light');
    await p.getByTestId('photo-apply-confirm').click();
    await p.getByText('Saved to the edited version', { exact: false }).first().waitFor({ timeout: 15000 });
    st = await load(p, id);
    expect(st.work.published === true && st.work.pendingPublish > 0 && st.work.gallery.some((g) => g.id === H.mediaId), 'a published work did not keep the change as a pending edit');
    expect(st.results[0].usedIn.gallery === true && st.results[0].usedIn.publishedGallery === false, 'the photo reached the public version without Publish changes');

    // 9. 삭제 가드: 쓰는 사진은 못 지운다(사용 위치) · 갤러리에서 뺀 뒤엔 지운다 · 한 장은 PNG로 받는다
    await toShots(p);
    await row(p, A.id).click();
    await p.getByTestId('photo-shots-delete').click();
    await p.getByTestId('photo-shots-inuse-ok').waitFor();
    expect(/Gallery #1/.test(await p.getByRole('dialog').innerText()), `the in-use dialog does not name the gallery slot: ${await p.getByRole('dialog').innerText()}`);
    await shot(p, 'S5d'); await axe(p, 'S5d light');
    expect((await load(p, id)).results.some((r) => r.id === A.id), 'a used photo was deleted');
    await p.getByTestId('photo-shots-inuse-ok').click();
    await row(p, A.id).click();
    await row(p, H.id).click();
    const [dl] = await Promise.all([p.waitForEvent('download'), p.getByTestId('photo-shots-download').click()]);
    expect(/\.png$/.test(dl.suggestedFilename()), `the download is not a PNG: ${dl.suggestedFilename()}`);
    await p.getByTestId('photo-shots-unuse').click();
    await p.getByText('Removed from the gallery').first().waitFor({ timeout: 15000 });
    await p.waitForFunction((rid) => document.querySelector(`[data-id="${rid}"] .lf-psh__badge`) === null, H.id, { timeout: 15000 });
    await p.getByTestId('photo-shots-delete').click();
    await p.getByTestId('photo-shots-delete-confirm').click();
    await p.waitForFunction((rid) => !document.querySelector(`[data-id="${rid}"]`), H.id, { timeout: 15000 });
    st = await load(p, id);
    expect(!st.results.some((r) => r.id === H.id) && st.results.length === 7, `deleting an unused photo left ${st.results.length} results`);
    // 공개본에 들어 있던 사진은 갤러리(편집본)에서 빼도 공개본이 쓰는 동안은 지울 수 없다
    await row(p, F.id).click(); await p.getByTestId('photo-shots-unuse').click();
    await p.waitForFunction((rid) => document.querySelector(`[data-id="${rid}"] .lf-psh__badge`) === null, F.id, { timeout: 15000 });
    await p.getByTestId('photo-shots-delete').click();
    await p.getByTestId('photo-shots-inuse-ok').waitFor({ timeout: 15000 });
    expect(/Published version/.test(await p.getByRole('dialog').innerText()), 'the dialog does not say the published version still uses the photo');
    await p.getByTestId('photo-shots-inuse-ok').click(); await row(p, F.id).click();

    // 10. 저장한 결과 주소(shot=): 열고 · 없는 id는 목록으로 돌아가 알린다
    await p.goto(`${workUrl}?tab=showcase&mode=shots&shot=${A.id}`);
    await p.waitForSelector('[data-testid=photo-result][data-phase=saved]', { timeout: 30000 });
    expect(await p.getByTestId('photo-add-gallery').count() === 0 && await p.getByTestId('photo-use-cover').count() === 1, 'the saved view offers actions that do not fit (the photo is in the gallery, not the cover)');
    await p.getByTestId('photo-back').click();
    await p.waitForSelector('[data-testid=photo-shots][data-state=ready]');
    await p.goto(`${workUrl}?tab=showcase&mode=shots&shot=00000000-0000-4000-8000-000000000000`);
    await p.getByText('We couldn’t find that photo.').first().waitFor({ timeout: 15000 });
    await p.waitForSelector('[data-testid=photo-shots][data-state=ready]');
    expect(!p.url().includes('shot='), 'an unknown shot id stays in the address');

    // 11. 다크 · 휴대폰
    await p.context().addCookies([{ name: 'lefa_theme', value: 'dark', url: base }]);
    await toShots(p); await row(p, E.id).click(); await shot(p, 'S5a'); await axe(p, 'S5 one dark');
    await row(p, G.id).click(); await axe(p, 'S5 many dark');
    await p.getByTestId('photo-shots-clear').click();
    await row(p, G.id).click(); await p.getByTestId('photo-shots-cover').click(); await applyOpen(p); await axe(p, 'S4 dark'); await p.getByTestId('photo-apply-cancel').click();
    const m = await b.newContext({ storageState: await p.context().storageState(), viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    try {
      const mp = ready(await m.newPage());
      const small = async (label) => {
        const bad = (await mp.evaluate(findSmallTargets)).filter((s) => !s.inline).slice(0, 6);
        expect(bad.length === 0, `${label}: touch targets under 44px: ${bad.map((s) => JSON.stringify(s)).join(', ')}`);
        expect(await mp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1 && document.body.scrollWidth <= window.innerWidth + 1), `${label}: horizontal scroll at 390px`);
      };
      await mp.goto(`${workUrl}?tab=showcase&mode=shots`); await mp.waitForSelector('[data-testid=photo-shots][data-state=ready]', { timeout: 30000 });
      await small('S5 phone'); await shot(mp, 'S5m');
      await row(mp, E.id).tap(); await mp.getByTestId('photo-shots-one').waitFor(); await small('S5 one phone'); await axe(mp, 'S5 one phone dark');
      await row(mp, G.id).tap(); await mp.getByTestId('photo-shots-many').waitFor(); await small('S5 many phone');
      await mp.getByTestId('photo-shots-clear').tap(); await row(mp, G.id).tap();
      await mp.getByTestId('photo-shots-cover').tap(); await applyOpen(mp); await mp.waitForTimeout(400);
      await small('S4 phone'); await shot(mp, 'S4m'); await axe(mp, 'S4 phone dark');
    } finally { await m.close(); }
    await p.context().addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);

    // 12. 이전 모델 버전: v2를 올려 현재로 → v1 사진은 '이전 버전' 표시, 현재 버전에서 새로 찍기 · 촬영 설정으로 열기(설정 복원)
    await p.goto(`${workUrl}/versions`, { waitUntil: 'networkidle' });
    await p.setInputFiles('input[name=model]', MODEL);
    await p.getByRole('button', { name: 'Upload', exact: true }).click();
    await p.getByRole('link', { name: 'Compare versions' }).waitFor({ timeout: 90000 });
    const v2 = p.locator('tr', { has: p.getByText('v2', { exact: true }) });
    await v2.getByText(/^(Current|Not current)$/).waitFor({ timeout: 90000 }); // 변환이 끝난 뒤
    if (await v2.getByRole('button', { name: 'Set as current' }).count()) await v2.getByRole('button', { name: 'Set as current' }).click();
    if (process.env.E2E_CREATOR_SPACE !== '0') { await publishDraft(p, id); await p.reload({ waitUntil: 'networkidle' }); } // 게시 중 작품은 게시해야 바뀐다
    await p.locator('tr[data-current]').getByText('v2', { exact: true }).waitFor({ timeout: 15000 });
    await toShots(p);
    const old = await p.locator('[data-testid=photo-shot][data-old]').count();
    expect(old >= 1, 'no photo is marked as shot with an older model version');
    await row(p, E.id).click();
    await p.getByTestId('photo-shots-old').waitFor();
    expect(/v1/.test(await p.getByTestId('photo-shots-old').innerText()) && /v2/.test(await p.getByTestId('photo-shots-old').innerText()), `the old-version note does not name v1 and v2: ${await p.getByTestId('photo-shots-old').innerText()}`);
    await shot(p, 'S5c'); await axe(p, 'S5 old light');
    await p.getByTestId('photo-shots-retake').click();
    await stage(p);
    expect(await p.getByTestId('photo-aspect').inputValue() === '9:16', 'Shoot again with the current model did not restore the 9:16 frame');
    expect((await p.getByTestId('photo-mode').innerText()).includes('v2'), 'the shooting screen is not on the current model (v2)');
    await p.getByTestId('photo-exit').click(); await p.waitForFunction(() => !location.search.includes('mode='));
    await toShots(p); await row(p, E.id).click();
    await p.getByTestId('photo-shots-settings').click();
    await stage(p);
    expect(await p.getByTestId('photo-aspect').inputValue() === '9:16' && (await p.getByTestId('photo-mode').innerText()).includes('v1'), 'Open in shooting settings did not open v1 with its frame');
    await p.getByTestId('photo-exit').click(); await p.waitForFunction(() => !location.search.includes('mode='));

    if (a11y.length) throw new Error(`axe violations:\n${a11y.join('\n')}`);
  },
};
