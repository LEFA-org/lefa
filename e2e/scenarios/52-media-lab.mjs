// S2 · Media Lab (Figma D2 TL01 · MED01 ~ 03 · MED10 ~ 19): Tools 허브 → 로그인 없이 샘플로 PNG · 회전 영상을 만들어 받고, 하루 횟수를 다 쓰면 안내가 뜬다.
// 로그인한 창작자는 내 작품(10-upload-publish의 E2E Car)으로 JPG를 받고, 목록에 남은 것을 다시 받고, 회전 영상을 작업 화면에서 만들어 받는다.
// 만드는 중에 새로 고치면 "끊김"이 되고 한도에 세지 않는다. 받은 파일은 실제 바이트의 머리로 형식 · 크기 · 길이를 확인한다 (apps/api/src/lib/media-files.ts).
// 헤드리스 Chromium에 WebCodecs H.264가 있으면 MP4, 없으면 WebM 경로를 확인한다 (어느 쪽이었는지 state.mediaVideo에 남긴다)
import { readFile } from 'node:fs/promises';
import { readMedia } from '../../apps/api/src/lib/media-files.ts';
import { toSource } from '../lib.mjs';

export default {
  name: 'Media Lab: sample try-out signed out, images and a turntable video from your own work',
  tags: ['media', 'studio'],
  async run({ p, b, base, expect, ready, state }) {
    const bytes = async (download) => new Uint8Array(await readFile(await download.path()));
    const got = async (page, click) => { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 240000 }), click()]); return { name: d.suggestedFilename(), info: readMedia(await bytes(d)) }; };
    const make = (page) => page.getByTestId('media-make');
    const enabled = async (page) => page.waitForSelector('[data-testid=media-make]:not([disabled])', { timeout: 90000 });
    // Media Lab v2(MEDIA_LAB_V2, E2E 기본 켬)에서는 /studio/media가 프로젝트 목록 — 만든 것 목록은 Exports 탭, /studio/media/new는 새 프로젝트 3단계라
    // 지금의 이미지 · 영상 만들기는 ?work=로 연다 (프로젝트 개요의 "Make an image or video"가 여는 화면). 작품 id는 고르기 목록의 값에서
    const v2 = process.env.E2E_MEDIA_V2 !== '0'; const LIST = v2 ? '/studio/media?tab=exports' : '/studio/media';
    const openCar = async (page) => {
      await page.goto(`${base}/studio/media/new`);
      if (v2) { await toSource(page.getByRole('heading', { level: 1 })); const id = await page.getByRole('radio', { name: /E2E Car/ }).first().getAttribute('value'); await page.goto(`${base}/studio/media/new?work=${id}`); return; }
      await page.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
      await page.getByRole('button', { name: 'Continue' }).click(); await page.waitForURL(/work=/);
    };

    // ── 로그인 없이: Tools → Media Lab 샘플
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const a = ready(await ctx.newPage());
    const errors = []; a.on('pageerror', (e) => errors.push(e.message));
    try {
      await a.goto(`${base}/tools`);
      expect(await a.getByRole('heading', { level: 1 }).innerText() === 'Tools for LEGO builders', 'no Tools heading');
      expect(!(await a.locator('nav[aria-label="Main"]').getByRole('link', { name: 'Tools', exact: true }).count()), 'the header still has a Tools link');
      expect(!(await a.getByRole('heading', { name: 'Here are your tools' }).count()), 'the creator welcome card shows on a normal visit');
      await a.goto(`${base}/tools?welcome=1`); await a.getByRole('heading', { name: 'Here are your tools' }).waitFor({ timeout: 8000 });
      expect(await a.getByRole('link', { name: 'Go to Studio' }).getAttribute('href') === '/studio', 'the welcome card does not lead to Studio');
      await a.goto(`${base}/tools`);
      await a.getByRole('link', { name: 'Learn more about Media Lab' }).click(); await a.waitForURL(/\/tools\/media$/);
      // MEDIA_LAB_V2가 켜져 있으면(E2E 기본) 새 소개(66-media-public)에서 같은 샘플 체험으로 들어간다
      const v2 = process.env.E2E_MEDIA_V2 !== '0';
      await a.getByRole('heading', { level: 1, name: v2 ? 'Turn your MOC into a reel.' : 'Turn your build into posts and videos.' }).waitFor({ timeout: 15000 });
      await a.getByRole('link', { name: v2 ? 'Try the sample' : 'Try with a sample' }).first().click(); await a.waitForURL(/\/tools\/media\/try/);
      await enabled(a);
      const tries = async () => { const m = /Sample tries today: (\d+) of (\d+)/.exec(await a.getByTestId('sample-tries').innerText()); return [Number(m[1]), Number(m[2])]; };
      const [used0, limit] = await tries();
      expect(limit > 0, 'no daily sample limit shown');
      // 샘플은 창작자 이름이 늘 들어간다 (끌 수 없다)
      expect(await a.getByLabel('Creator name · always on for samples').isDisabled(), 'the creator name can be switched off on a sample');
      // 시드 샘플(Sample Car · Voltron)은 원작자 표기를 단다 (MEDIA_CONFIG.sample.credits)
      const credits = await a.getByTestId('sample-credit').allInnerTexts();
      expect(credits.includes('Model: James Jessiman · LDraw sample model') && credits.every((c) => c.startsWith('Model: ')), `sample credits: ${JSON.stringify(credits)}`);
      if (used0 < limit) {
        // 설명서 홍보의 기본 비율은 1:1 (#193, 86342e2f)
        const png = await got(a, () => make(a).click());
        expect(png.info?.format === 'png' && png.info.width === 1080 && png.info.height === 1080 && png.info.complete, `sample PNG: ${JSON.stringify(png.info)} (${png.name})`);
        await a.waitForFunction((n) => document.querySelector('[data-testid=sample-tries]')?.textContent?.includes(`${n} of`), used0 + 1);
      }
      // 회전 영상 (빠르게 = 짧게)
      if ((await tries())[0] < limit) {
        await a.getByRole('radio', { name: 'Turntable video', exact: true }).click();
        await a.getByRole('radio', { name: /^9:16/ }).check({ force: true });
        await a.getByRole('radio', { name: 'Fast', exact: true }).click();
        await enabled(a);
        const label = await make(a).innerText();
        const vid = await got(a, () => make(a).click());
        const v = vid.info; const dims = v?.format === 'mp4' ? v.video : v;
        expect((v?.format === 'mp4' && v.video?.codec === 'avc1') || (v?.format === 'webm' && /V_VP[89]/.test(v.codec ?? '')), `sample video: ${JSON.stringify(v)}`);
        expect(dims?.width === 1080 && dims?.height === 1920, `sample video size: ${JSON.stringify(v)}`);
        expect(v.durationSec === null || Math.abs(v.durationSec - 3) < 0.5, `sample video length: ${v.durationSec}`);
        expect(label === (v.format === 'mp4' ? 'Make video' : 'Make WebM video'), `the button said “${label}” for a ${v.format}`);
        state.mediaVideo = v.format;
      }
      // 하루 횟수를 다 쓰면 안내 (MED03)
      await a.getByRole('radio', { name: 'Image', exact: true }).click(); await enabled(a);
      for (let i = (await tries())[0]; i < limit; i++) { await got(a, () => make(a).click()); }
      await make(a).click();
      await a.getByRole('dialog', { name: 'You’ve used today’s sample tries' }).waitFor({ timeout: 10000 });
      expect(await a.getByRole('dialog').getByRole('link', { name: 'Sign up free' }).count() === 1, 'no sign-up in the daily limit dialog');
      await a.getByRole('button', { name: 'Not now' }).click();
      // 내 작품 쪽은 로그인해야 한다
      await a.goto(`${base}/studio/media`); await a.waitForURL(/\/login/);
      expect(!errors.length, `page errors: ${errors.join(' | ')}`);
    } finally { await ctx.close(); }

    // ── 로그인한 창작자: 내 작품으로
    await p.goto(`${base}${LIST}`);
    await p.getByRole('heading', { name: 'Media', level: 1 }).waitFor();
    expect(await p.locator('.lf-studio__nav [aria-current="page"]').innerText() === 'Media Lab', 'the Studio sidebar does not mark Media Lab');
    const imgMeter = async () => Number(/(\d+) of/.exec(await p.locator('.lf-mmeter').nth(1).innerText())[1]);
    const images0 = await imgMeter();
    if (v2) await openCar(p);
    else {
      await p.getByRole('link', { name: 'New media' }).first().click(); await p.waitForURL(/\/studio\/media\/new/);
      await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
      await p.getByRole('button', { name: 'Continue' }).click(); await p.waitForURL(/work=/);
    }
    await enabled(p);
    await p.getByRole('radio', { name: /^1:1/ }).check({ force: true });
    await p.getByRole('radio', { name: 'Studio dark', exact: true }).check({ force: true });
    await p.getByRole('radio', { name: 'JPG', exact: true }).click();
    const jpg = await got(p, () => make(p).click());
    expect(jpg.info?.format === 'jpg' && jpg.info.width === 1080 && jpg.info.height === 1080, `JPG: ${JSON.stringify(jpg.info)}`);
    expect(/^e2e-car-1x1\.jpg$/.test(jpg.name), `file name ${jpg.name}`);
    await p.getByText('Image downloaded').waitFor({ timeout: 10000 });

    // 목록: Ready로 남고, 이 기기에서 다시 받는다 · 이번 달 이미지 +1
    await p.goto(`${base}${LIST}`);
    expect(await imgMeter() === images0 + 1, `images this month went from ${images0} to ${await imgMeter()}`);
    const card = p.locator('.lf-mcard').first();
    expect((await card.innerText()).includes('Image · 1:1 · JPG') && (await card.innerText()).includes('Ready'), `first card: ${await card.innerText()}`);
    const again = await got(p, () => card.getByRole('button', { name: 'Download' }).click());
    expect(again.info?.format === 'jpg' && again.info.width === 1080, 're-download from the list failed');

    // 회전 영상: 작업 화면에서 만든다
    await openCar(p);
    await p.getByRole('radio', { name: 'Turntable video', exact: true }).click(); await enabled(p);
    await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
    await p.getByRole('radio', { name: 'Fast', exact: true }).click();
    await make(p).click();
    await p.waitForURL(/\/studio\/media\/[0-9a-f-]{36}$/);
    await p.getByRole('heading', { name: 'Your video is ready' }).waitFor({ timeout: 240000 });
    const video = await got(p, () => p.getByTestId('media-download').click());
    const v = video.info; const dims = v?.format === 'mp4' ? v.video : v;
    expect(v?.format === (state.mediaVideo ?? v?.format) && dims?.width === 1080 && dims?.height === 1920, `studio video: ${JSON.stringify(v)}`);
    if (v.format === 'mp4') expect(v.video.frames === 90 && Math.abs(v.durationSec - 3) < 0.05 && v.fastStart, `MP4 frames/length: ${JSON.stringify(v)}`);
    expect(await p.getByRole('button', { name: 'Share' }).isEnabled(), 'Share is off for a public work');

    // 만드는 중에 새로 고치면 끊김 (한도에 세지 않는다)
    const videoMeter = async () => Number(/(\d+) of/.exec(await p.locator('.lf-mmeter').first().innerText())[1]);
    await p.goto(`${base}${LIST}`); const videos1 = await videoMeter();
    await openCar(p);
    await p.getByRole('radio', { name: 'Turntable video', exact: true }).click(); await enabled(p);
    await p.getByRole('radio', { name: 'Slow', exact: true }).click();
    await make(p).click(); await p.waitForURL(/\/studio\/media\/[0-9a-f-]{36}$/);
    await p.getByRole('heading', { name: 'Making your video' }).waitFor({ timeout: 30000 });
    await p.reload();
    await p.getByText('The video wasn’t finished').waitFor({ timeout: 15000 });
    await p.goto(`${base}${LIST}`);
    expect(await videoMeter() === videos1, `an interrupted video counted: ${videos1} → ${await videoMeter()}`);
    expect((await p.locator('.lf-mcard').first().innerText()).includes('Stopped'), 'the interrupted job is not shown as stopped');
  },
};
