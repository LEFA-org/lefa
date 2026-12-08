// Media Lab v2 편집기 (D4 MLE01 · MLM03 · MLST, MEDIA_LAB_V2): 내 작품(E2E Car)으로 프로젝트 → /edit (템플릿으로 만든 3장면) →
// 스크럽(프레임 단위) · 재생 · 장면 더하기 · 되돌리기 · 다시 하기(버튼 · ⌘Z) · 자동 저장(다시 열어도 남는다) · 타임라인(키보드로 옮기기 · 길이 · S로 나누기 · Delete) ·
// 다른 탭과 충돌(최신 받기 · 내 것을 복제로) · Export 링크 · 다른 계정은 404 · axe(다크 · 라이트, 심각 · 치명 0) · 휴대폰 390px(넘치지 않음 · 길이 바꾸기 · 아래 시트)
// 꺼진 모습: E2E_MEDIA_V2=0 pnpm e2e:isolated --only 67-media-editor — /edit도 404
import { AxeBuilder } from '@axe-core/playwright';

const RUN = Date.now().toString(36);
export default {
  name: 'Media Lab v2 editor: scrub, play, edit scenes on the timeline, undo, autosave, conflict, phone; others get 404',
  tags: ['media', 'studio', 'a11y', 'mobile'],
  async run({ p, b, base, expect, ready, artifacts }) {
    const on = process.env.E2E_MEDIA_V2 !== '0';
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/67-${n}.png` }); };
    if (!on) {
      await p.goto(`${base}/studio/media/projects/00000000-0000-4000-8000-000000000000/edit`);
      await p.getByText('Page not found').first().waitFor({ timeout: 10000 });
      return;
    }
    const a11y = [];
    const axe = async (page, label) => {
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const sideScenes = (page) => page.getByTestId('side-scene');
    const saved = async (page) => page.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 15000 });
    const preview = (page) => page.getByTestId('editor-preview');
    // 재생 위치 슬라이더를 실제 입력처럼 (React가 값 변화를 알아채게 원래 setter로)
    const scrub = async (page, f) => page.getByTestId('editor-scrub').evaluate((el, v) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true }));
    }, f);

    // 1. 프로젝트 만들기: 내 작품 E2E Car · Showcase(Cinematic Reveal) · 9:16 · 20 s
    await p.goto(`${base}/studio/media/new`);
    await h1(p).filter({ hasText: 'What do you want to start from?' }).waitFor();
    await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
    await p.getByRole('button', { name: 'Continue' }).click();
    await h1(p).filter({ hasText: 'What is the video for?' }).waitFor();
    await p.getByRole('radio', { name: /^Showcase/ }).check({ force: true });
    await p.getByRole('button', { name: 'Continue' }).click();
    await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
    const title = `E2E Car · Editor ${RUN}`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/check$/);
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const edit = `${base}/studio/media/projects/${id}/edit?mode=fine`;

    // 2. 편집기 (MLE01): 템플릿의 세 장면 · 저장됨 · 비어 있는 패널 · Export 링크
    await p.goto(edit);
    await h1(p).filter({ hasText: title }).waitFor({ timeout: 15000 });
    expect(await sideScenes(p).count() === 3, `expected 3 scenes from the template, got ${await sideScenes(p).count()}`);
    expect((await sideScenes(p).allInnerTexts()).join('|').includes('2. Assembly'), 'the template scenes are missing');
    await saved(p);
    expect(await p.getByTestId('panel-scene').count() === 1, 'the Scene panel slot is missing');
    expect(await p.getByRole('link', { name: 'Export' }).getAttribute('href') === `/studio/media/projects/${id}/edit?export=1`, 'Export does not open the export panel');
    expect(await p.getByRole('radiogroup', { name: 'Editor mode' }).getByRole('radio', { name: 'Fine-tune' }).getAttribute('aria-checked') === 'true', 'the mode switch does not show Fine-tune'); // 편집기 한 화면 (D5): Quick은 Template 모드
    await axe(p, 'dark editor');
    await shot(p, 'editor');

    // 3. 스크럽은 프레임 단위 · 장면이 바뀐다 (30 fps: 0:05 = 150 = 두 번째 장면의 첫 프레임)
    await scrub(p, 149);
    expect(await preview(p).getAttribute('data-frame') === '149' && await preview(p).getAttribute('data-scene') === 'scene-1', 'frame 149 is not the end of scene 1');
    await scrub(p, 150);
    expect(await preview(p).getAttribute('data-frame') === '150' && await preview(p).getAttribute('data-scene') === 'scene-2', 'frame 150 is not the start of scene 2');
    expect((await p.locator('.lf-mle-transport__time').innerText()).includes('frame 150'), 'the frame number is not shown');
    // 재생하면 프레임이 늘고, 멈추면 선다
    await p.getByTestId('editor-play').click(); await p.waitForTimeout(700); await p.getByTestId('editor-play').click();
    const played = Number(await preview(p).getAttribute('data-frame'));
    expect(played > 150, `playback did not move the playhead (${played})`);
    await p.waitForTimeout(300);
    expect(Number(await preview(p).getAttribute('data-frame')) === played, 'Pause did not stop playback');

    // 4. 장면 더하기 → 자동 저장 → 다시 열어도 남는다 · 되돌리기 · 다시 하기
    await p.getByRole('button', { name: 'Add scene' }).first().click();
    await p.waitForFunction(() => document.querySelectorAll('[data-testid="side-scene"]').length === 4);
    await saved(p);
    await p.reload(); await h1(p).filter({ hasText: title }).waitFor();
    expect(await sideScenes(p).count() === 4, 'the added scene was not saved');
    expect(await p.getByRole('button', { name: 'Undo' }).isDisabled(), 'undo history should start empty after a reload');
    await p.getByRole('button', { name: 'Delete selected' }).click(); // 고른 장면(첫 장면) 지우기
    await p.waitForFunction(() => document.querySelectorAll('[data-testid="side-scene"]').length === 3);
    await p.getByRole('button', { name: 'Undo' }).click();
    await p.waitForFunction(() => document.querySelectorAll('[data-testid="side-scene"]').length === 4);
    await p.getByRole('button', { name: 'Redo' }).click();
    await p.waitForFunction(() => document.querySelectorAll('[data-testid="side-scene"]').length === 3);
    await sideScenes(p).first().click();
    await p.keyboard.press('ControlOrMeta+z');
    await p.waitForFunction(() => document.querySelectorAll('[data-testid="side-scene"]').length === 4);
    await saved(p);

    // 5. 타임라인: 키보드로 장면 옮기기 · 길이 늘리기 · S로 나누기 · Delete
    const tl = p.getByTestId('tl-scene');
    await tl.first().focus();
    const firstName = (await tl.first().innerText()).trim();
    await p.keyboard.press('Alt+ArrowRight');
    await p.waitForFunction((n) => document.querySelectorAll('[data-testid="tl-scene"]')[1]?.textContent?.trim() === n, firstName);
    const before = await tl.nth(1).getAttribute('aria-label');
    await tl.nth(1).focus(); await p.keyboard.press('Alt+Shift+ArrowRight');
    await p.waitForFunction((b4) => document.querySelectorAll('[data-testid="tl-scene"]')[1]?.getAttribute('aria-label') !== b4, before);
    expect(/, \d+\.\d s$/.test(await tl.nth(1).getAttribute('aria-label')), 'the scene length is not in its label');
    const n0 = await tl.count();
    const firstLen = Number(/, (\d+\.\d) s$/.exec(await tl.first().getAttribute('aria-label'))[1]);
    await sideScenes(p).first().click();
    await scrub(p, Math.round((firstLen * 30) / 2)); // 첫 장면 한가운데
    await p.keyboard.press('s');
    await p.waitForFunction((n) => document.querySelectorAll('[data-testid="tl-scene"]').length === n + 1, n0);
    await p.keyboard.press('Delete');
    await p.waitForFunction((n) => document.querySelectorAll('[data-testid="tl-scene"]').length === n, n0);
    // 1 s보다 짧게는 나누지 않는다 (규칙은 ops가 지킨다 — 알림만)
    await scrub(p, 10); await sideScenes(p).first().click(); await p.keyboard.press('s');
    await p.waitForTimeout(300);
    expect(await tl.count() === n0, 'a scene shorter than 1 s was made');
    await saved(p);

    // 6. 다른 탭과 충돌 (MLST "Edit conflict"): 다른 탭이 먼저 저장 → 이 탭의 저장은 덮어쓰지 않고 묻는다
    const other = ready(await p.context().newPage());
    await other.goto(edit); await h1(other).filter({ hasText: title }).waitFor();
    await other.getByRole('button', { name: 'Add scene' }).first().click();
    await saved(other);
    const theirs = await sideScenes(other).count();
    // 이 탭은 다른 편집 (같은 편집이면 내용이 같아 충돌이 아니다)
    await sideScenes(p).last().click();
    await p.getByRole('button', { name: 'Add scene' }).first().click();
    const dlg = p.getByRole('dialog', { name: 'This project changed somewhere else' });
    await dlg.waitFor({ timeout: 15000 });
    expect((await p.getByTestId('save-state').getAttribute('data-state')) === 'conflict', 'the top bar does not show the conflict');
    await axe(p, 'dark editor (conflict)');
    await dlg.getByRole('button', { name: 'Use the latest' }).click();
    await dlg.waitFor({ state: 'detached' });
    expect(await sideScenes(p).count() === theirs, 'Use the latest did not take the other tab’s version');
    await saved(p);
    // 한 번 더 — 이번에는 내 것을 복제로
    await other.reload(); await h1(other).filter({ hasText: title }).waitFor();
    await other.getByRole('button', { name: 'Delete selected' }).click(); await saved(other);
    await p.getByRole('button', { name: 'Add scene' }).first().click();
    await dlg.waitFor({ timeout: 15000 });
    const mine = await sideScenes(p).count();
    await dlg.getByRole('button', { name: 'Keep mine as a copy' }).click();
    await p.waitForURL((u) => /\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/.test(u.pathname) && !u.pathname.includes(id), { timeout: 15000 });
    await h1(p).filter({ hasText: `${title} (copy)` }).waitFor();
    expect(await sideScenes(p).count() === mine, 'the copy does not have my changes');
    const copyId = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    await other.reload(); await h1(other).filter({ hasText: title }).waitFor();
    expect(await sideScenes(other).count() === theirs - 1, 'the original project was changed by the copy');
    await other.close();

    // 7. 다른 계정은 열 수 없다 (404)
    const stranger = await b.newContext({ viewport: { width: 1440, height: 900 } }); const q = ready(await stranger.newPage());
    await q.goto(`${base}/login`); await q.fill('input[name=email]', 'samples@lefa.local'); await q.fill('input[name=password]', 'lefa-demo-1');
    await Promise.all([q.waitForURL((u) => !u.pathname.startsWith('/login')), q.click('button[type=submit]')]);
    await q.goto(edit); await q.getByText('Page not found').first().waitFor({ timeout: 10000 });
    expect(!(await q.locator('body').innerText()).includes(title), 'another account sees the project in the editor');
    await stranger.close();

    // 8. 라이트 테마에서도 편집기는 어두운 작업 테마 하나 — axe
    const storageState = await p.context().storageState();
    const light = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    await l.goto(edit); await h1(l).filter({ hasText: title }).waitFor();
    expect(await l.locator('.lf-mle[data-theme="dark"]').count() === 1, 'the editor is not in its dark work theme');
    await axe(l, 'light editor');
    await light.close();

    // 9. 휴대폰 390px (MLM03): 넘치지 않는다 · 장면 줄 · 길이 바꾸기(저장) · 아래 시트 · 큰 화면 안내 · Export
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(edit, { waitUntil: 'networkidle' }); await h1(m).first().waitFor(); // 편집기 한 화면: 휴대폰 h1도 프로젝트 이름
    const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over <= 1, `the phone editor is ${over}px wider than the phone`);
    expect(await m.getByTestId('phone-scene').count() === theirs - 1, 'the phone scene strip is wrong');
    await m.getByText('Timeline and keyframes need a bigger screen').waitFor();
    await m.getByTestId('phone-scene').nth(1).click();
    await m.getByLabel('Length').selectOption('2');
    await saved(m);
    const small = await m.evaluate(() => [...document.querySelectorAll('.lf-mle--phone button, .lf-mle--phone a, .lf-mle--phone select')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.height < 44 || r.width < 44); }).map((e) => e.getAttribute('aria-label') || e.textContent?.trim()).slice(0, 5));
    expect(!small.length, `targets smaller than 44px on the phone: ${small.join(', ')}`);
    await m.getByRole('button', { name: 'More settings' }).click();
    const sheet = m.getByRole('dialog', { name: 'Settings' }); await sheet.waitFor();
    await axe(m, 'phone editor (sheet)');
    await m.keyboard.press('Escape'); await sheet.waitFor({ state: 'detached' });
    expect(await m.getByRole('link', { name: 'Export' }).isVisible(), 'no Export on the phone');
    await axe(m, 'phone editor');
    await shot(m, 'phone');
    await phone.close();

    // 10. 정리: 만든 두 프로젝트 지우기 (개요에서)
    for (const pid of [copyId, id]) {
      await p.goto(`${base}/studio/media/projects/${pid}`); await h1(p).first().waitFor();
      await p.getByRole('button', { name: 'Delete' }).click();
      await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
      await p.waitForURL(/\/studio\/media$/);
    }

    expect(!a11y.length, `accessibility problems:\n${a11y.join('\n')}`);
  },
};
