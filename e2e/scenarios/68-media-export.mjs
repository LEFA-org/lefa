// Media Lab v2 · 내보내기 (D4 MLX01 · MLX02 · MLM04 · MLS06a ~ d · MLM05 · MLS05, MEDIA_LAB_V2): 내 작품(10-upload-publish의 E2E Car)으로 새 v2 프로젝트 →
// 편집기 위 내보내기 패널(D5 — 확인 목록 · 어림 · 이 브라우저) → 스틸 PNG를 프로젝트 스냅샷으로 실제로 그려 받는다(크기 · 비율 · 빈 그림이 아닌지) →
// 영상을 시작하고 새로 고치면 패널이 다시 열려 "멈춤"(한도에 세지 않는다) → 작업 화면(깊은 링크)에서 Try again → 받은 영상의 형식 · 크기(비율) · 길이 · 프레임 수를 바이트로 확인 →
// 결과물 목록(MLS05)에서 지우기 · 내 Media의 Exports 탭 → 다른 계정은 404 → axe(다크 · 라이트, 심각 · 치명 0) · 휴대폰 390px에서 가로로 넘치지 않는다.
// 앞 시나리오(60 · 65)가 같은 계정에 v2 프로젝트를 만들어 두므로 개수는 세지 않고 이 시나리오가 만든 것만 본다.
// 꺼진 모습: E2E_MEDIA_V2=0 pnpm e2e:isolated --only 68-media-export — 새 경로는 404
import { readFile } from 'node:fs/promises';
import { AxeBuilder } from '@axe-core/playwright';
import { readMedia } from '../../apps/api/src/lib/media-files.ts';
import { openExport, startExport } from '../export-panel.mjs';

const RUN = Date.now().toString(36);
// 휴대폰 문맥은 iPhone UA로 — capability가 "이 기기"(mobile)로 본다
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
export default {
  name: 'Media Lab v2 export: a real still and a real video from a project, recovery after reload, outputs, others get 404',
  tags: ['media', 'studio', 'a11y', 'mobile'],
  async run({ p, b, base, expect, ready, artifacts }) {
    const on = process.env.E2E_MEDIA_V2 !== '0';
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/68-${n}.png`, fullPage: true }); };
    const fakeId = '00000000-0000-4000-8000-000000000000';
    if (!on) {
      for (const path of [`/studio/media/projects/${fakeId}/export`, `/studio/media/projects/${fakeId}/exports`, `/studio/media/projects/${fakeId}/exports/${fakeId}`]) {
        await p.goto(`${base}${path}`); await p.getByText('Page not found').first().waitFor({ timeout: 10000 });
      }
      return;
    }
    const a11y = [];
    const axe = async (page, label) => {
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const download = async (page) => {
      const [d] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.getByTestId('export-download').click()]);
      const bytes = new Uint8Array(await readFile(await d.path()));
      return { name: d.suggestedFilename(), size: bytes.length, info: readMedia(bytes) };
    };
    const readyTag = (page) => page.getByTestId('export-status').getByText('Ready').waitFor({ timeout: 300000 });
    // 이 브라우저 조사가 끝났다 (확인 목록이 그려지고 "Checking this browser…"가 사라졌다)
    const settled = (page) => page.waitForFunction(() => { const el = document.querySelector('[data-testid=export-checks]'); return !!el && !el.textContent.includes('Checking this browser'); }, null, { timeout: 60000 });
    const panel = (page) => page.getByTestId('export-panel');

    // 1. 새 v2 프로젝트: E2E Car · Showcase · 9:16 · 10 s
    await p.goto(`${base}/studio/media/new`);
    await h1(p).filter({ hasText: 'What do you want to start from?' }).waitFor();
    await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.getByRole('radio', { name: /^Showcase/ }).check({ force: true });
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
    await p.getByRole('radio', { name: '10 s', exact: true }).check({ force: true });
    const title = `E2E Car · Export ${RUN}`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/check$/);
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const project = `/studio/media/projects/${id}`;
    await h1(p).filter({ hasText: /Your model is ready/ }).waitFor({ timeout: 20000 });

    // 2. 개요 → Export (D5 ED09): 편집기 위 패널 — 확인 목록 · 고정한 모델 버전 · 어림 · 이번 달 사용량
    await p.goto(`${base}${project}`); await h1(p).filter({ hasText: title }).waitFor();
    await p.getByRole('link', { name: 'Export', exact: true }).click(); await p.waitForURL((u) => u.pathname === `${project}/edit` && u.searchParams.get('export') === '1');
    await panel(p).getByRole('dialog').waitFor(); await settled(p);
    const checks = await p.getByTestId('export-checks').innerText();
    expect(checks.includes('All files are here') && /Model version v\d+ is locked for this video/.test(checks), `checks: ${checks}`);
    expect(/Your browser can make this video|This browser can’t make/.test(checks), `no browser check: ${checks}`);
    expect(/About \d+ MB/.test(await p.getByTestId('export-estimate').innerText()), 'no size estimate');
    expect((await p.locator('.lf-mx__device').innerText()).includes('Keep this tab open while it works.'), 'no “Made on this device” note');
    expect(/Videos this month: \d+/.test(await p.locator('.lf-mx__usage').innerText()), 'no monthly usage');
    // 720p로 바꾸면 어림이 작아진다
    const mb1080 = Number(/About (\d+) MB/.exec(await p.getByTestId('export-estimate').innerText())[1]);
    await p.getByRole('radio', { name: '720p' }).click();
    const mb720 = Number(/About (\d+) MB/.exec(await p.getByTestId('export-estimate').innerText())[1]);
    expect(mb720 < mb1080, `720p estimate ${mb720} MB is not smaller than 1080p ${mb1080} MB`);
    await axe(p, 'dark export');
    await shot(p, 'export');

    // 3. 스틸 PNG (9:16): 프로젝트의 마지막 프레임을 이 탭에서 그려 받는다
    await p.getByRole('radio', { name: 'Still image' }).click();
    await p.getByRole('radio', { name: 'PNG' }).click();
    expect((await p.getByTestId('export-checks').innerText()).includes('Your browser can make this image'), 'still image check is missing');
    await startExport(p);
    await readyTag(p);
    await panel(p).getByRole('heading', { name: 'Your image is ready' }).waitFor();
    const png = await download(p);
    expect(png.info?.format === 'png' && png.info.width === 1080 && png.info.height === 1920 && png.size > 10000, `still: ${png.size} bytes ${JSON.stringify(png.info)}`);
    // 빈 그림이 아니다: 미리보기를 줄여 색이 여럿이고 가운데(모델)가 배경과 다르다
    const colors = await p.getByTestId('export-result').evaluate(async (img) => {
      await img.decode(); const c = document.createElement('canvas'); c.width = 54; c.height = 96; const g = c.getContext('2d'); g.drawImage(img, 0, 0, 54, 96);
      const d = g.getImageData(0, 0, 54, 96).data; const set = new Set(); for (let i = 0; i < d.length; i += 4) set.add(`${d[i] >> 3},${d[i + 1] >> 3},${d[i + 2] >> 3}`);
      const px = (x, y) => { const k = (y * 54 + x) * 4; return [d[k], d[k + 1], d[k + 2]]; };
      const corner = px(2, 2); const mid = [];
      for (let y = 30; y < 66; y++) for (let x = 12; x < 42; x++) { const q = px(x, y); if (Math.abs(q[0] - corner[0]) + Math.abs(q[1] - corner[1]) + Math.abs(q[2] - corner[2]) > 60) mid.push(1); }
      return { unique: set.size, differ: mid.length };
    });
    expect(colors.unique > 20 && colors.differ > 20, `the still looks empty: ${JSON.stringify(colors)}`);
    await axe(p, 'dark export panel (ready image)');
    await shot(p, 'still-ready');

    // 4. 영상 1:1 · 720p · 24 fps 시작 → 새로 고침 → 멈춤(한도에 세지 않는다) → Try again
    await openExport(p, base, project);
    await p.getByTestId('export-panel').getByRole('radio', { name: '1:1' }).click();
    await p.getByRole('radio', { name: '720p' }).click();
    await p.getByRole('radio', { name: '24 fps' }).click();
    const usedBefore = Number(/Videos this month: (\d+)/.exec(await p.locator('.lf-mx__usage').innerText())[1]);
    const firstJob = `${base}${project}/exports/${await startExport(p)}`;
    await p.getByText('Keep this tab open').first().waitFor({ timeout: 30000 });
    await p.getByTestId('export-cancel').waitFor({ timeout: 10000 });
    await axe(p, 'dark export panel (rendering)');
    await shot(p, 'rendering');
    await p.reload(); await panel(p).getByRole('heading', { name: 'This one stopped' }).waitFor({ timeout: 30000 });
    expect((await panel(p).innerText()).includes('This tab was reloaded, so the export stopped.'), 'the reload notice is missing');
    await openExport(p, base, project);
    expect(Number(/Videos this month: (\d+)/.exec(await p.locator('.lf-mx__usage').innerText())[1]) === usedBefore, 'a stopped video counted toward the limit');
    await p.goto(firstJob); await h1(p).filter({ hasText: 'This one stopped' }).waitFor();
    await p.getByTestId('export-retry').click();
    await p.waitForURL((u) => /\/exports\/[0-9a-f-]{36}$/.test(u.pathname) && !firstJob.endsWith(u.pathname));
    await readyTag(p);
    await h1(p).filter({ hasText: 'Your video is ready' }).waitFor();
    const vid = await download(p);
    const v = vid.info; const dims = v?.format === 'mp4' ? v.video : v;
    expect((v?.format === 'mp4' && v.video?.codec === 'avc1') || (v?.format === 'webm' && /V_VP[89]/.test(v.codec ?? '')), `video: ${JSON.stringify(v)}`);
    expect(dims?.width === 720 && dims?.height === 720 && vid.size > 10000, `video size ${vid.size} bytes, ${dims?.width}×${dims?.height}`);
    expect(Math.abs((v.durationSec ?? 0) - 10) < 0.3, `video length ${v.durationSec}`);
    if (v.format === 'mp4') expect(v.video.frames === 240, `MP4 frames: ${v.video.frames}`);
    // 영상의 한 장면도 비어 있지 않다 (재생기에서 1초 지점)
    const frame = await p.getByTestId('export-result').evaluate(async (el) => {
      el.muted = true; el.currentTime = 1; await new Promise((r) => el.addEventListener('seeked', r, { once: true }));
      const c = document.createElement('canvas'); c.width = 48; c.height = 48; const g = c.getContext('2d'); g.drawImage(el, 0, 0, 48, 48);
      const d = g.getImageData(0, 0, 48, 48).data; const set = new Set(); for (let i = 0; i < d.length; i += 4) set.add(`${d[i] >> 3},${d[i + 1] >> 3},${d[i + 2] >> 3}`); return set.size;
    });
    expect(frame > 20, `the video frame looks empty (${frame} colours)`);
    expect((await p.locator('.lf-mfacts').innerText()).includes('1:1 · 720p · 24 fps'), `facts: ${await p.locator('.lf-mfacts').innerText()}`);
    const videoJob = p.url();
    await shot(p, 'video-ready');

    // 5. 결과물 (MLS05): 이 프로젝트의 것만 · 내려받기 · 지우기
    await p.goto(`${base}${project}/exports`); await h1(p).filter({ hasText: 'Exports' }).waitFor();
    const items = p.getByTestId('exports-list').locator('li');
    const n = await items.count();
    expect(n >= 3, `expected the still, the stopped video and the video, got ${n}`);
    const list = await p.getByTestId('exports-list').innerText();
    expect(list.includes('PNG image') && (list.includes('MP4 video') || list.includes('WebM video')), `list: ${list}`);
    await p.getByTestId('exports-preview').waitFor({ timeout: 15000 });
    await axe(p, 'dark exports');
    await shot(p, 'outputs');
    await p.getByTestId('exports-delete').click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await p.getByText('Export deleted').first().waitFor({ timeout: 10000 });
    await p.waitForFunction((k) => document.querySelectorAll('[data-testid=exports-list] li').length === k, n - 1, { timeout: 10000 });

    // 6. 내 Media의 Exports 탭에 이 프로젝트 이름으로
    await p.goto(`${base}/studio/media?tab=exports`); await p.getByRole('heading', { name: 'Media', level: 1 }).waitFor();
    expect((await p.locator('main').innerText()).includes(title), 'the export is not in My Media › Exports');
    // 지금 작업 화면 주소는 v2 작업 화면으로 보낸다
    const jobId = /exports\/([0-9a-f-]{36})$/.exec(videoJob)[1];
    await p.goto(`${base}/studio/media/${jobId}`); await p.waitForURL(new RegExp(`${project}/exports/${jobId}$`));

    // 7. 다른 계정은 열 수 없다 (404)
    const other = await b.newContext({ viewport: { width: 1440, height: 900 } }); const q = ready(await other.newPage());
    await q.goto(`${base}/login`); await q.fill('input[name=email]', 'samples@lefa.local'); await q.fill('input[name=password]', 'lefa-demo-1');
    await Promise.all([q.waitForURL((u) => !u.pathname.startsWith('/login')), q.click('button[type=submit]')]);
    for (const path of [`${project}/export`, `${project}/exports`, `${project}/exports/${jobId}`, `/studio/media/${jobId}`]) {
      await q.goto(`${base}${path}`); await q.getByText(path.endsWith('/export') ? 'Page not found' : 'You can’t open this project').first().waitFor({ timeout: 10000 }); // /export는 편집기로 넘어가고 거기서는 404, 나머지는 MLST "No access" (W1D)
      expect(!(await q.locator('main').innerText()).includes(title), `${path} shows the project to another account`);
    }
    await other.close();

    // 8. 라이트 · 휴대폰 390px (MLM04 시트 · MLM05)
    const storageState = await p.context().storageState();
    const light = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    for (const path of [`${project}/edit?export=1`, videoJob.replace(base, ''), `${project}/exports`]) {
      await l.goto(`${base}${path}`, { waitUntil: 'networkidle' }); await h1(l).first().waitFor();
      if (path.endsWith('export=1')) await settled(l);
      await axe(l, `light ${path}`);
    }
    await light.close();
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: IPHONE_UA });
    const m = ready(await phone.newPage());
    for (const path of [`${project}/edit?export=1`, videoJob.replace(base, ''), `${project}/exports`]) {
      await m.goto(`${base}${path}`, { waitUntil: 'networkidle' }); await h1(m).first().waitFor();
      if (path.endsWith('export=1')) await settled(m);
      const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(over <= 1, `${path} is ${over}px wider than the phone`);
      await axe(m, `phone ${path}`);
      // 누르는 곳은 44px 이상 (시트의 비율 · 시작 버튼)
      if (path.endsWith('export=1')) {
        const small = await m.evaluate(() => [...document.querySelectorAll('.lf-mx__chip, [data-testid=export-start]')].filter((e) => e.getBoundingClientRect().height < 44).length);
        expect(small === 0, `${small} export controls are shorter than 44px on a phone`);
        // 휴대폰 · 태블릿은 "this device" — 720p까지라면 시작 전에 한 줄로 미리 말한다
        const checks = await m.getByTestId('export-checks').innerText();
        expect(!/phone/i.test(checks), `the export checks still say “phone”: ${checks}`);
        const line = await m.getByTestId('export-max-quality').count() ? await m.getByTestId('export-max-quality').innerText() : null;
        if (checks.includes('This device can make up to 720p')) expect(line === 'This device can make videos up to 720p.', `the up-front 720p line is “${line}”`);
        else expect(line === null || line === 'This device can make videos up to 720p.', `the up-front 720p line is “${line}”`);
        await shot(m, 'mobile-export');
      }
    }
    await phone.close();

    expect(!a11y.length, `accessibility problems:\n${a11y.join('\n')}`);
  },
};
