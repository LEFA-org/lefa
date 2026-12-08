// Media Lab D5 · 편집기 위 내보내기 패널 (ED09 · ED09b · ED10 · EDM05, MEDIA_LAB_V2): 내 작품(E2E Car)으로 9:16 프로젝트 → /edit?export=1에 패널이 편집기 위에 뜬다
// (420px · 편집기는 어둡게 보인다 · 페이지는 스크롤하지 않고 몸만 스크롤 · Start는 아래에 붙음 · 누르는 곳 32px · 초점 링) → 초점이 안에 갇히고 Esc로 닫으면 Export 단추로 돌아간다 →
// 키보드만으로 스틸 PNG를 만들어 받는다(패널 안에서 다 됨 — 주소는 편집기 그대로) → Make another size → 영상 1:1 · 720p · 24 fps를 시작하고(Exporting · Rendering · Cancel export)
// 새로 고치면 패널이 다시 열려 "This one stopped" → Try again → 다 된 영상을 받는다(형식 · 크기 · 길이) → 작업 화면(깊은 링크)의 재생기 조작 4개에 초점 링 →
// 움직임 줄이기면 미끄러지지 않는다 → axe(다크: 고르기 · 만드는 중 · 다 됨 · 휴대폰) → 휴대폰 390px는 아래 시트(가로로 넘치지 않음 · 44px · 손잡이 단추 · 아래에 붙음).
// 앞 시나리오가 같은 계정에 프로젝트를 만들어 두므로 개수는 세지 않고 이 시나리오가 만든 것만 본다
import { readFile } from 'node:fs/promises';
import { AxeBuilder } from '@axe-core/playwright';
import { readMedia } from '../../apps/api/src/lib/media-files.ts';
import { exportReady, exportSettled, openExport, startExport } from '../export-panel.mjs';

const RUN = Date.now().toString(36);
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
export default {
  name: 'Media Lab D5 export panel: opens over the editor, traps focus, makes a still and a video in place, recovers after reload, phone sheet',
  tags: ['media', 'studio', 'a11y', 'mobile'],
  async run({ p, b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/111-${n}.png` }); };
    const a11y = [];
    // 끝이 있는 애니메이션만 기다린다 (도는 아이콘은 끝나지 않는다)
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))));
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).include('[data-testid=export-panel]').withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const panel = (page) => page.getByTestId('export-panel');
    const dialog = (page) => panel(page).getByRole('dialog');
    const download = async (page) => {
      const [d] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), panel(page).getByTestId('export-download').click()]);
      const bytes = new Uint8Array(await readFile(await d.path()));
      return { size: bytes.length, info: readMedia(bytes) };
    };
    /** 패널 안에서 보이는 조작의 크기 (가장 작은 높이 · 그 이름) */
    const smallest = (page) => page.evaluate(() => {
      const els = [...document.querySelectorAll('[data-testid=export-panel] [role=dialog] :is(button, a[href], input, select, [role=radio])')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; });
      return els.map((e) => ({ h: Math.round(e.getBoundingClientRect().height), name: (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 40) })).sort((x, y) => x.h - y.h)[0] ?? null;
    });
    const focused = (page) => page.evaluate(() => {
      const el = document.activeElement; const cs = el ? getComputedStyle(el) : null;
      return { inside: !!el?.closest('[data-testid=export-panel] [role=dialog]'), trigger: el?.hasAttribute('data-export-trigger') ?? false, ring: !!cs && ((cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || cs.boxShadow !== 'none'), name: (el?.getAttribute('aria-label') || el?.textContent || el?.tagName || '').trim().slice(0, 40), testid: el?.getAttribute('data-testid') ?? null };
    });

    // 1. 프로젝트: E2E Car · Showcase · 9:16 · 10 s
    await p.goto(`${base}/studio/media/new`);
    await h1(p).filter({ hasText: 'What do you want to start from?' }).waitFor();
    await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.getByRole('radio', { name: /^Showcase/ }).check({ force: true });
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
    await p.getByRole('radio', { name: '10 s', exact: true }).check({ force: true });
    const title = `E2E Car · Panel ${RUN}`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/check$/);
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const project = `/studio/media/projects/${id}`;
    await h1(p).filter({ hasText: /Your model is ready/ }).waitFor({ timeout: 20000 });

    // 2. 편집기 위에 뜬다 (ED09): 420px 오른쪽 패널 · 편집기는 어둡게 보인다 · 페이지는 스크롤하지 않고 Start는 화면 안 · 누르는 곳 32px 이상
    await openExport(p, base, project);
    expect(new URL(p.url()).pathname === `${project}/edit`, `the panel is not over the editor: ${p.url()}`);
    await h1(p).filter({ hasText: title }).waitFor(); // 편집기가 그대로 아래에 있다
    expect(await dialog(p).getAttribute('aria-modal') === 'true', 'the panel is not modal');
    expect((await dialog(p).getByRole('heading', { level: 2 }).first().innerText()) === 'Export', 'the panel title is not “Export”');
    await settle(p);
    const box = await dialog(p).boundingBox();
    expect(Math.abs(box.width - 420) <= 1 && Math.abs(box.x + box.width - 1440) <= 1 && box.height >= 899, `panel box ${JSON.stringify(box)}`);
    const layout = await p.evaluate(() => {
      const scrim = document.querySelector('.lf-xp__scrim'); const alpha = Number((/rgba?\([^)]*,\s*([\d.]+)\)/.exec(getComputedStyle(scrim).backgroundColor) ?? [])[1] ?? 1);
      const start = document.querySelector('[data-testid=export-panel] [data-testid=export-start]').getBoundingClientRect();
      const body = document.querySelector('[data-testid=export-panel] .lf-mx__body');
      return { alpha, page: document.documentElement.scrollHeight - innerHeight, startBottom: start.bottom, startH: start.height, bodyScrolls: getComputedStyle(body).overflowY };
    });
    expect(layout.alpha > 0 && layout.alpha < 0.7, `the editor is hidden behind the scrim (alpha ${layout.alpha})`);
    expect(layout.page <= 1 && layout.startBottom <= 900 && layout.bodyScrolls === 'auto', `the panel does not scroll inside itself: ${JSON.stringify(layout)}`);
    expect(layout.startH >= 48, `Start export is ${layout.startH}px (48px)`);
    expect(/About \d+ MB/.test(await panel(p).getByTestId('export-estimate').innerText()), 'no size estimate');
    expect(/Videos this month: \d+/.test(await panel(p).locator('.lf-mx__usage').innerText()), 'no monthly usage in the footer');
    await panel(p).getByTestId('quality-check').waitFor();
    const small = await smallest(p);
    expect(small && small.h >= 32, `a control in the panel is shorter than 32px: ${JSON.stringify(small)}`);
    await axe(p, 'dark panel (configure)');
    await shot(p, 'configure');

    // 3. 초점: 처음엔 닫기, Tab은 패널 안을 돈다 (조작마다 초점 링), Shift+Tab도, Esc로 닫으면 Export 단추로 돌아간다
    expect((await focused(p)).testid === 'export-panel-close', `focus did not start on Close: ${JSON.stringify(await focused(p))}`);
    const noRing = new Set();
    for (let i = 0; i < 40; i++) {
      await p.keyboard.press('Tab'); const f = await focused(p);
      expect(f.inside, `Tab left the panel at step ${i}: ${f.name}`);
      if (!f.ring) noRing.add(f.name);
    }
    expect(!noRing.size, `no focus ring on: ${[...noRing].join(', ')}`);
    await p.getByTestId('export-panel-close').focus(); await p.keyboard.press('Shift+Tab');
    expect((await focused(p)).inside, 'Shift+Tab from the first control left the panel');
    await p.keyboard.press('Escape');
    await panel(p).waitFor({ state: 'detached' });
    const back = await focused(p);
    expect(back.trigger, `focus did not go back to Export: ${JSON.stringify(back)}`);
    expect(!new URL(p.url()).searchParams.has('export'), 'closing left ?export=1 in the address');

    // 4. 키보드만으로 스틸 PNG (ED10): 무엇을 만들지 → ← → 로 Still image, Tab으로 Start, Enter → 패널 안에서 다 됨 · 받기
    await openExport(p, base, project);
    for (let i = 0; i < 10 && (await focused(p)).name !== 'MP4 video'; i++) await p.keyboard.press('Tab');
    expect((await focused(p)).name === 'MP4 video', 'the kind switch is not reachable with Tab');
    await p.keyboard.press('ArrowRight');
    await p.waitForFunction(() => document.querySelector('[data-testid=export-panel] [data-testid=export-checks]')?.textContent?.includes('Your browser can make this image'), null, { timeout: 30000 });
    await exportSettled(p);
    for (let i = 0; i < 60 && (await focused(p)).testid !== 'export-start'; i++) await p.keyboard.press('Tab');
    expect((await focused(p)).testid === 'export-start', 'Start export is not reachable with Tab');
    await p.keyboard.press('Enter');
    const stillJob = await p.waitForFunction(() => document.querySelector('[data-testid=export-panel] [role=dialog]')?.getAttribute('data-job'), null, { timeout: 30000 }).then((h) => h.jsonValue());
    expect(new URL(p.url()).pathname === `${project}/edit` && new URL(p.url()).searchParams.get('job') === stillJob, `the panel left the editor: ${p.url()}`);
    await exportReady(p);
    await panel(p).getByRole('heading', { name: 'Your image is ready' }).waitFor();
    const png = await download(p);
    expect(png.info?.format === 'png' && png.info.width === 1080 && png.info.height === 1920 && png.size > 10000, `still: ${png.size} bytes ${JSON.stringify(png.info)}`);
    expect(await panel(p).getByRole('button', { name: 'Copy link' }).count() === 0, 'Copy link is shown without a real link');
    await panel(p).getByTestId('output-storage').waitFor(); // Save to my account · 보관 공간 줄
    await axe(p, 'dark panel (ready image)');
    await shot(p, 'ready-image');

    // 5. Make another size → 영상 1:1 · 720p · 24 fps (ED09b): Exporting · Rendering · Keep this tab open · Cancel export
    await panel(p).getByRole('button', { name: 'Make another size' }).click();
    await exportSettled(p);
    expect(!new URL(p.url()).searchParams.has('job'), 'the old job is still in the address');
    await panel(p).getByRole('radio', { name: '1:1' }).click();
    await panel(p).getByRole('radio', { name: '720p' }).click();
    await panel(p).getByRole('radio', { name: '24 fps' }).click();
    const usedBefore = Number(/Videos this month: (\d+)/.exec(await panel(p).locator('.lf-mx__usage').innerText())[1]);
    // 모델 파일을 붙잡아 두어 "만드는 중"에 머문다 (짧은 영상은 axe보다 먼저 끝난다)
    const MANIFEST = '**/api/revisions/*/manifest.json'; const held = [];
    await p.route(MANIFEST, (r) => { held.push(r); });
    const firstJob = await startExport(p, stillJob);
    await panel(p).getByText('Keep this tab open').first().waitFor({ timeout: 30000 });
    await panel(p).getByTestId('export-cancel').waitFor();
    expect((await dialog(p).getByRole('heading', { level: 2 }).first().innerText()) === 'Exporting', 'the panel title is not “Exporting” while it renders');
    expect(/Rendering|Encoding/.test(await panel(p).getByTestId('export-status').innerText()), 'no Rendering phase');
    expect((await panel(p).getByTestId('export-cancel').innerText()) === 'Cancel export', 'the cancel button is not “Cancel export”');
    await axe(p, 'dark panel (rendering)');
    await shot(p, 'rendering');

    // 6. 새로 고침: 패널이 다시 열리고 "This one stopped"(한도에 세지 않는다) → Try again → 다 된 영상
    // 모델을 놓아 프레임을 그리기 시작하면 바로 새로 고친다 (붙잡은 채로 떠나면 "불러오지 못함" 실패가 된다)
    await p.unroute(MANIFEST); for (const r of held) await r.continue().catch(() => undefined);
    await p.waitForFunction(() => document.querySelector('[data-testid=export-panel] [role=dialog]')?.getAttribute('data-phase') === 'rendering', null, { timeout: 60000 });
    await p.reload();
    await panel(p).getByRole('heading', { name: 'This one stopped' }).waitFor({ timeout: 30000 });
    expect((await panel(p).innerText()).includes('This tab was reloaded, so the export stopped.'), 'the reload notice is missing');
    expect(await dialog(p).getAttribute('data-job') === firstJob, 'the panel did not reopen on the stopped job');
    await panel(p).getByTestId('export-retry').click();
    const videoJob = await p.waitForFunction((prev) => { const j = document.querySelector('[data-testid=export-panel] [role=dialog]')?.getAttribute('data-job'); return j && j !== prev ? j : null; }, firstJob, { timeout: 30000 }).then((h) => h.jsonValue());
    await exportReady(p);
    await panel(p).getByRole('heading', { name: 'Your video is ready' }).waitFor();
    const vid = await download(p);
    const v = vid.info; const dims = v?.format === 'mp4' ? v.video : v;
    expect(dims?.width === 720 && dims?.height === 720 && Math.abs((v.durationSec ?? 0) - 10) < 0.3, `video ${JSON.stringify(v)}`);
    await axe(p, 'dark panel (ready video)');
    await shot(p, 'ready-video');
    // Back to editing = 닫기 → 편집기
    await panel(p).getByRole('button', { name: 'Back to editing' }).click();
    await panel(p).waitFor({ state: 'detached' });
    // 멈춘 영상은 한도에 세지 않았다: 영상 하나만 늘었다
    await openExport(p, base, project);
    const usedAfter = Number(/Videos this month: (\d+)/.exec(await panel(p).locator('.lf-mx__usage').innerText())[1]);
    expect(usedAfter === usedBefore + 1, `videos this month went ${usedBefore} → ${usedAfter}`);

    // 7. 작업 화면(깊은 링크 — 같은 컴포넌트)의 재생기: 조작 4개(재생 · 위치 · 소리 · 전체 화면)에 초점 링
    await p.goto(`${base}${project}/exports/${videoJob}`);
    await p.getByTestId('export-status').getByText('Ready').waitFor({ timeout: 30000 });
    await p.getByTestId('export-play').focus();
    const stops = [];
    for (let i = 0; i < 4; i++) { stops.push(await focused(p)); await p.keyboard.press('Tab'); }
    expect(stops.map((s) => s.name).join(' | ') === 'Play | Playhead | Mute | Full screen', `player tab stops: ${stops.map((s) => s.name).join(' | ')}`);
    expect(stops.every((s) => s.ring), `player controls without a focus ring: ${stops.filter((s) => !s.ring).map((s) => s.name).join(', ')}`);

    // (E2E_SHOTS=1) Figma 프레임과 같은 크기(1440 × 982)로: 고르기(ED09) · 다 된 영상(ED10)
    if (process.env.E2E_SHOTS === '1') {
      await p.setViewportSize({ width: 1440, height: 982 });
      await openExport(p, base, project); await panel(p).getByTestId('quality-frames').filter({ hasText: /checked|Not checked|Couldn’t/ }).waitFor({ timeout: 90000 }); await settle(p); await shot(p, 'ED09-size');
      await p.goto(`${base}${project}/edit?export=1&job=${videoJob}`); await exportReady(p, 30000); await settle(p); await shot(p, 'ED10-size');
      await p.setViewportSize({ width: 1440, height: 900 });
    }

    // 8. 움직임 줄이기: 미끄러지지 않는다
    await p.emulateMedia({ reducedMotion: 'reduce' });
    await openExport(p, base, project);
    expect(await dialog(p).evaluate((el) => getComputedStyle(el).animationName) === 'none', 'the panel still slides with reduced motion');
    await p.emulateMedia({ reducedMotion: null });

    // 9. 휴대폰 390px (EDM05): 아래 시트 · 가로로 넘치지 않는다 · 누르는 곳 44px · 손잡이는 단추(누르면 닫힘)
    const storageState = await p.context().storageState();
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: IPHONE_UA });
    const m = ready(await phone.newPage());
    await openExport(m, base, project);
    await settle(m);
    const sheet = await dialog(m).boundingBox();
    expect(Math.abs(sheet.width - 390) <= 1 && Math.abs(sheet.y + sheet.height - 844) <= 1 && sheet.y > 40, `sheet box ${JSON.stringify(sheet)}`);
    const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over <= 1, `the phone page is ${over}px wider than the screen`);
    const tiny = await smallest(m);
    expect(tiny && tiny.h >= 44, `a control in the sheet is shorter than 44px: ${JSON.stringify(tiny)}`);
    await axe(m, 'phone sheet');
    await shot(m, 'phone');
    await dialog(m).locator('.lf-xp__handle').click();
    await panel(m).waitFor({ state: 'detached' });
    await phone.close();

    expect(!a11y.length, `accessibility problems:\n${a11y.join('\n')}`);
  },
};
