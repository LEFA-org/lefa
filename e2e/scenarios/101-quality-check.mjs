// Media Lab 품질 점검 (계획 3.4 · 문서 8장, MEDIA_LAB_V2): 내 작품(E2E Car)으로 9:16 Showcase 프로젝트 → 편집기에서 일부러 망가뜨린다
// (첫 제목을 화면 가운데에 크게 = 모델 위에 얹는다 — 이것은 점검 항목이 아니다, 마지막 제목을 40px로, 마지막 장면을 1초로) → 편집기의 Quality check 대화상자에 항목이 있고 Fix 한 번 = 되돌리기 한 단계 →
// 내보내기 화면의 Quality check 카드: 점수 줄 · "Could be better" · 표본 프레임 확인 → "Fix all that can be fixed"가 그 항목을 지우고 점수가 오른다 →
// 모델이 없는 평평한 배경 장면(DB로 만든다)은 표본 프레임에서 빈 프레임으로 잡히고 "Fix before you export"에 든다 → 그래도 내보내기(스틸 PNG)는 된다.
// axe(다크 · 라이트) · 휴대폰 390px(가로로 넘치지 않음 · 누르는 곳 44px). 끝나면 프로젝트를 지운다
import { execFileSync } from 'node:child_process';
import { AxeBuilder } from '@axe-core/playwright';
import { exportPanelUrl, exportReady, openExport, startExport } from '../export-panel.mjs';
import { toSource, sourceContinue } from '../lib.mjs';

const RUN = Date.now().toString(36);
export default {
  name: 'Media Lab quality check: broken titles and a short ending are listed and fixed in one step, a blank frame is caught, export still works',
  tags: ['media', 'studio', 'a11y', 'mobile'],
  async run({ p, b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/101-${n}.png`, fullPage: true }); };
    const a11y = [];
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const saved = (page) => page.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 15000 });
    const card = (page) => page.getByTestId('quality-check');
    const itemIds = (page) => card(page).getByTestId('quality-item').evaluateAll((els) => els.map((e) => `${e.getAttribute('data-severity')} ${e.getAttribute('data-id')}`));
    const points = async (page) => Number(await card(page).getByTestId('quality-score').getAttribute('data-points'));
    const framesDone = (page) => page.waitForFunction(() => ['done', 'unavailable', 'failed'].includes(document.querySelector('[data-testid="quality-frames"]')?.getAttribute('data-state') ?? ''), null, { timeout: 90000 });

    // 1. 프로젝트: E2E Car · Showcase(Cinematic Reveal) · 9:16 · 20 s → 편집기
    await p.goto(`${base}/studio/media/new`);
    await toSource(h1(p));
    await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
    await sourceContinue(p);
    await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
    await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
    await p.getByRole('radio', { name: '20 s', exact: true }).check({ force: true });
    const title = `E2E Car · Quality ${RUN}`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/);
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const project = `${base}/studio/media/projects/${id}`;

    // 2. 새 프로젝트의 점검: 고칠 것(rework)이 없다
    await openExport(p, base, project); // D5: 편집기 위 내보내기 패널
    await card(p).waitFor();
    await framesDone(p);
    const fresh = await itemIds(p);
    expect(!fresh.some((x) => x.startsWith('rework')), `a new project has rework items: ${fresh.join(', ')}`);
    expect(await p.getByTestId('quality-frames').getAttribute('data-state') === 'done', `the sample frames were not checked: ${await p.getByTestId('quality-frames').innerText()}`);
    const freshPoints = await points(p);
    expect(/^\d+ of \d+ checkable points · advice only$/.test(await card(p).getByTestId('quality-score').innerText()), 'the score line is not “N of M checkable points · advice only”');

    // 3. 편집기에서 망가뜨린다
    await p.goto(`${project}/edit?mode=fine`);
    await h1(p).filter({ hasText: title }).waitFor({ timeout: 15000 });
    await saved(p);
    await p.locator('.lf-mle-inspector').getByRole('tab', { name: 'Text' }).click();
    const panel = p.locator('.lf-mle-inspector').getByTestId('panel-text');
    const insp = p.getByTestId('text-inspector');
    const titles = panel.getByTestId('text-item').filter({ hasText: 'E2E Car' });
    // 3a. 첫 제목: 가운데 · 세 줄 · 120px = 모델 위에 얹는다 (Position 프리셋이라 Clip.moved를 안 붙이는 길 — 그래도 모델 구도는 그대로, 점검 항목도 아니다)
    await titles.nth(0).click(); await insp.waitFor();
    await panel.getByTestId('text-size').fill('120'); await panel.getByTestId('text-size').press('Enter');
    await insp.getByLabel('Lines').selectOption('3');
    await panel.getByTestId('text-position').selectOption('middle-center');
    // 3b. 마지막 장면의 제목 · 이름: 장면 시작(12 s)으로 옮기고, 제목은 40px
    await titles.nth(1).click(); await insp.waitFor();
    await panel.getByTestId('text-size').fill('40'); await panel.getByTestId('text-size').press('Enter');
    await panel.getByTestId('text-start').fill('12'); await panel.getByTestId('text-start').press('Enter');
    // 만든 이 줄 · 부품 수 줄 (엔딩 카드의 작품 주소 줄 "View on Lefa …"은 빼고 — 영상 연출 3.5, 조립 장면의 "Build progress"도 빼고 — 편집기 D5 결정 8)
    // 장면에 글이 둘 이상이면(만든 이 줄 + 부품 수 줄) 전부 옮긴다 — 하나라도 마지막 장면 안에 남으면 아래 3c에서 장면을 1초로 줄일 때 "장면 끝을 지난 글"로 거절돼 길이가 그대로다
    const bylines = panel.getByTestId('text-item').filter({ hasNotText: 'E2E Car' }).filter({ hasNotText: 'View on Lefa' }).filter({ hasNotText: 'Build progress' });
    // 글 상세 칸이 방금 누른 글로 바뀐 뒤에 고친다 (이미 열려 있는 상세 칸에 바로 쓰면 앞에 고른 글을 고친다) — 목록 줄의 시작 시각("0:14.4 – …")과 칸의 시작 값이 같아질 때까지
    const startOf = (label) => { const m = /(\d+):(\d+(?:\.\d+)?)\s*–/.exec(label); return Number(m[1]) * 60 + Number(m[2]); };
    for (let i = 0, n = await bylines.count(); i < n; i++) {
      const row = bylines.nth(i); const from = startOf(await row.innerText()); await row.click(); await insp.waitFor();
      await p.waitForFunction((v) => Math.abs(Number(document.querySelector('[data-testid="text-start"]')?.value) - v) < 0.15, from, { timeout: 5000 });
      await panel.getByTestId('text-start').fill('13'); await panel.getByTestId('text-start').press('Enter'); // 마지막 장면의 시작 (같은 글 줄 안의 앞 글 "Build progress"와 겹치면 옮겨지지 않는다 — 13 s는 그 끝)
    }
    // 3c. 마지막 장면 1초
    await p.getByTestId('side-scene').nth(2).click();
    await p.locator('.lf-mle-inspector').getByRole('tab', { name: 'Scene' }).click();
    const lengthSel = p.locator('.lf-mle-inspector').getByTestId('panel-scene').getByLabel('Length');
    await lengthSel.selectOption('1');
    expect(await lengthSel.inputValue() === '1', `the last scene did not shorten to 1 s (the select says ${await lengthSel.inputValue()} s)`);
    await saved(p);

    // 4. 편집기의 Quality check: 항목이 보이고 Fix 한 번은 되돌리기 한 단계
    await p.getByTestId('editor-quality').click();
    const dlg = p.getByRole('dialog');
    await card(dlg).waitFor();
    const inEditor = await itemIds(dlg);
    const headline = inEditor.find((x) => x.includes('text_size:'))?.split(' ')[1];
    expect(!!headline, `the editor check does not list the small headline: ${inEditor.join(', ')}`);
    // 첫 제목은 모델 한가운데에 얹혀 있어도 점검 항목이 아니다 (글자는 모델 위에 있어도 된다)
    expect(!inEditor.some((x) => x.includes('text_over_model')), `text over the model is listed: ${inEditor.join(', ')}`);
    expect(inEditor.some((x) => x.includes('ending:length')), `the editor check does not list the short ending: ${inEditor.join(', ')}`);
    await axe(p, 'dark editor quality dialog');
    await dlg.locator(`[data-id="${headline}"]`).locator('button.lf-mx__fix').click();
    await p.waitForFunction((x) => !document.querySelector(`[role=dialog] [data-id="${x}"]`), headline);
    await p.keyboard.press('Escape'); await dlg.waitFor({ state: 'detached' });
    await p.getByRole('button', { name: 'Undo' }).first().click();
    await p.getByTestId('editor-quality').click(); await card(p.getByRole('dialog')).waitFor();
    expect((await itemIds(p.getByRole('dialog'))).some((x) => x.endsWith(headline)), 'one Undo did not bring the small headline back');
    await p.keyboard.press('Escape');
    await saved(p);
    await shot(p, 'editor');

    // 5. 내보내기 화면: 카드가 항목을 묶어 보이고, 표본 프레임을 확인한다
    await openExport(p, base, project); // D5: 편집기 위 내보내기 패널
    await card(p).waitFor();
    await p.getByTestId('quality-frames').filter({ hasText: /Checking a few frames|Frames checked/ }).waitFor();
    await framesDone(p);
    const broken = await itemIds(p);
    const want = [`advice ${headline}`, 'advice ending:length'];
    for (const w of want) expect(broken.some((x) => x.startsWith(w) || x === w), `the card does not list ${w}: ${broken.join(', ')}`);
    expect(await card(p).getByRole('heading', { name: 'Could be better' }).count() === 1, 'the “Could be better” group is missing');
    expect(await card(p).getByRole('heading', { name: 'Fix before you export' }).count() === 0, `“Fix before you export” is listed without anything to fix: ${broken.join(', ')}`);
    const brokenPoints = await points(p);
    expect(brokenPoints < freshPoints, `the score did not drop (${brokenPoints} vs ${freshPoints})`);
    // "Before you export"에도 글자가 모델을 덮는다는 줄이 없다, 시작 버튼은 그대로 쓸 수 있다
    expect(!/covers the model/.test(await p.getByTestId('export-checks').innerText()), 'the export checks warn about text over the model');
    await axe(p, 'export panel with quality items');
    await shot(p, 'export-broken');

    // 6. Fix all that can be fixed → 그 항목이 사라지고 점수가 오른다, 되돌리기 줄이 생긴다
    await card(p).getByTestId('quality-fix-all').click();
    await card(p).getByTestId('quality-undo').waitFor({ timeout: 15000 });
    await framesDone(p);
    const after = await itemIds(p);
    for (const w of want) expect(!after.some((x) => x.startsWith(w) || x === w), `${w} is still listed after Fix all: ${after.join(', ')}`);
    const afterPoints = await points(p);
    expect(afterPoints > brokenPoints, `the score did not go up after Fix all (${afterPoints} vs ${brokenPoints})`);
    const rev = Number(sqlRun(`select revision from media_projects where id = '${id}'`));
    // 저장됐다: 다시 읽어도 그대로
    await p.reload(); await card(p).waitFor();
    const reloaded = await itemIds(p);
    for (const w of want) expect(!reloaded.some((x) => x.startsWith(w) || x === w), `${w} is listed again after a reload — the fix was not saved: ${reloaded.join(', ')}`);
    expect(!reloaded.some((x) => x.includes('text_over_model')), `text over the model is listed after a reload: ${reloaded.join(', ')}`);

    // 7. 빈 프레임: 둘째 장면을 모델 없는 평평한 배경(Warm paper)으로 (편집기에는 "모델 없음"을 고르는 칸이 없어 DB로)
    sqlRun(`update media_projects set snapshot = jsonb_set(jsonb_set(snapshot, '{scenes,1,assetRefs}', '[]'::jsonb), '{scenes,1,environment,background}', '"warm_paper"'::jsonb), revision = revision + 1 where id = '${id}' and revision = ${rev}`);
    await p.reload(); await card(p).waitFor();
    await framesDone(p);
    const blank = await itemIds(p);
    expect(blank.includes('rework blank_frame:scene-2'), `the blank frame was not caught: ${blank.join(', ')} (${await p.getByTestId('quality-frames').innerText()})`);
    expect(await card(p).getByRole('heading', { name: 'Fix before you export' }).count() === 1, 'the blank frame is not under “Fix before you export”');
    await shot(p, 'export-blank');

    // 8. 라이트 · 다크 테마 axe, 휴대폰 390px
    const storageState = await p.context().storageState();
    for (const theme of ['light', 'dark']) {
      const ctx = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
      await ctx.addCookies([{ name: 'lefa_theme', value: theme, url: base }]);
      const l = ready(await ctx.newPage());
      await l.goto(exportPanelUrl(base, project)); await card(l).waitFor(); await framesDone(l);
      await axe(l, `${theme} export panel`);
      await ctx.close();
    }
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(exportPanelUrl(base, project)); await card(m).waitFor(); await framesDone(m);
    await settle(m);
    const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over <= 1, `the export page is ${over}px wider than the phone`);
    for (const h of await card(m).locator('button').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) expect(h >= 44, `a quality check button on the phone is ${h}px tall`);
    await axe(m, 'phone export panel');
    await shot(m, 'phone');
    await phone.close();

    // 9. 그래도 내보내기는 된다 (점수 · 항목은 막지 않는다): 스틸 PNG
    await openExport(p, base, project, 'kind=image');
    await p.getByRole('radio', { name: 'PNG' }).click();
    expect(!(await p.getByTestId('export-start').isDisabled()), 'Start export is disabled');
    await startExport(p);
    await exportReady(p);

    // 10. 정리
    await p.goto(project); await h1(p).filter({ hasText: title }).waitFor();
    await p.getByRole('button', { name: 'Delete' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
    await p.waitForURL(/\/studio\/media$/);
    expect(!a11y.length, `accessibility problems: ${a11y.join(' · ')}`);
  },
};
