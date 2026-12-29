// 관람 포인트와 "다른 형식 만들기" (Media Lab v3.1 R02 · R03, 시안 01 · 02 · M01 · M02).
// 사진 작업 → 관람 포인트 두 개(끌어 그리기 · 추가) · 글 · 키보드 → 순서 바꾸기 → 카드뉴스 만들기 → 카드뉴스에서 영상 만들기(두 번 눌러도 하나) : 순서 · 글 · 초점 그대로 →
// 영상 글을 고쳐도 카드뉴스는 그대로 → 원본을 고치면 영상에서 비교 · 고른 것만 다시 가져오기 → 카드 3장 ZIP → ko · ja → axe 라이트 · 다크 → 휴대폰 390px · 44px.
// 이 시나리오만의 새 계정(e2e-*@lefa.local)으로 돈다
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { AxeBuilder } from '@axe-core/playwright';
import { findSmallTargets } from '../lib.mjs';

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4); data.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
/** 가로 사진 (네 칸이 다른 색 — 영역이 어디를 자르는지 보인다) */
function photo(w = 1200, h = 750) {
  const rows = [];
  for (let y = 0; y < h; y++) { const row = Buffer.alloc(1 + w * 3); for (let x = 0; x < w; x++) { const rgb = x < w / 2 ? (y < h / 2 ? [200, 130, 70] : [70, 130, 200]) : (y < h / 2 ? [90, 170, 90] : [180, 180, 180]); row.set(rgb, 1 + x * 3); } rows.push(row); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
}

export default {
  name: 'Media Lab viewing points: draw, add, keyboard, reorder, make card news then video (one copy, same order, words and focus), independent captions, re-import only the checked point, cards ZIP, ko/ja, axe, phone 390px',
  tags: ['media', 'studio', 'a11y', 'mobile', 'image', 'viewpoints'],
  async run({ b, base, expect, ready }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const stamp = Date.now();
    const cookie = randomBytes(24).toString('base64url');
    sqlRun(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-vp-${stamp}@lefa.local', 'x', now()) returning id),
      pr as (insert into profiles (user_id, display_name, handle) select id, 'Mira Brick', 'e2e_vp_${stamp.toString(36)}' from u returning user_id),
      s as (insert into sessions (id, user_id, expires_at) select '${createHash('sha256').update(cookie).digest('hex')}', user_id, now() + interval '1 hour' from pr returning user_id)
      select user_id from s`);
    const open = async (viewport, theme, extra = {}) => {
      const ctx = await b.newContext({ viewport, ...extra });
      await ctx.addCookies([{ name: 'lefa_session', value: cookie, url: base }, { name: 'lefa_theme', value: theme, url: base }]);
      return ready(await ctx.newPage());
    };
    const p = await open({ width: 1440, height: 1000 }, 'dark');
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().filter((x) => x.effect?.getComputedTiming().iterations !== Infinity).map((x) => x.finished.catch(() => undefined))));
    const skipTour = async (page) => { for (let i = 0; i < 3; i++) { const t = page.getByRole('button', { name: 'Skip tour' }); if (await t.count()) { await t.first().click().catch(() => undefined); await page.waitForTimeout(400); } } };
    const a11y = [];
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const small = async (page, label, scope) => {
      await settle(page);
      const list = (await page.evaluate(findSmallTargets)).filter((s) => !s.inline && scope.test(s.sel + s.name));
      expect(!list.length, `${label}: targets under 44px: ${list.slice(0, 6).map((s) => `${s.sel} ${s.name} ${s.w}×${s.h}`).join(', ')}`);
    };
    const noSideways = async (page, label) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1, `${label}: the page scrolls sideways`);
    const snapshot = (id) => JSON.parse(sqlRun(`select coalesce(snapshot::text, 'null') from media_projects where id = '${id}'`));
    const saved = async (page, id, pred, label) => {
      for (let i = 0; i < 80; i++) { const s = snapshot(id); if (s && pred(s)) return s; await page.waitForTimeout(500); }
      throw new Error(`${label}: the saved project does not have it — ${JSON.stringify(snapshot(id)?.viewpoints)}`);
    };
    const titles = (s) => (s.viewpoints ?? []).map((v) => v.title).join('|');
    const focus = (s) => JSON.stringify((s.viewpoints ?? []).map((v) => [v.title, v.description, v.source.cx, v.source.cy, v.source.zoom]));
    const idOf = (url) => /projects\/([0-9a-f-]{36})/.exec(url)[1];
    const editUrl = (id) => `${base}/studio/media/projects/${id}/edit`;
    const radio = (page, id) => page.locator('label', { has: page.getByTestId(`vp-format-${id}`) });

    // 1. 사진 작업
    await p.goto(`${base}/studio/media/new?kind=image`, { waitUntil: 'networkidle' }); await skipTour(p);
    await p.locator('label.lf-mwiz__card', { hasText: 'A photo' }).click();
    await p.getByTestId('mv2-photo-input').setInputFiles({ name: 'work.png', mimeType: 'image/png', buffer: photo() });
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.getByLabel('Project name').fill(`Points ${stamp}`);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/, { timeout: 60000 });
    const photoProject = idOf(p.url());
    await p.getByTestId('image-layers').waitFor(); await skipTour(p);

    // 2. 관람 포인트: 끌어 그리기 · "+ 추가" · 글 · 키보드
    await p.getByTestId('viewpoints-open').click();
    await p.getByTestId('points-editor').waitFor();
    expect(await p.getByTestId('vp-convert-open').isDisabled(), 'make another format is on with no points');
    const img = p.locator('[data-testid=vp-photo] > img');
    await img.waitFor();
    await p.waitForTimeout(500);
    const box = await img.boundingBox();
    await p.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.15); await p.mouse.down();
    await p.mouse.move(box.x + box.width * 0.35, box.y + box.height * 0.55, { steps: 8 }); await p.mouse.up();
    await p.getByTestId('vp-item-1').waitFor();
    await p.getByTestId('vp-title').fill('Trunk');
    await p.getByTestId('vp-description').fill('The trunk bends on a chain.');
    await p.getByTestId('vp-add').click();
    await p.getByTestId('vp-item-2').waitFor();
    await p.getByTestId('vp-title').fill('Gears');
    await p.getByTestId('vp-description').fill('The gears turn with the legs.');
    const drawn = await saved(p, photoProject, (s) => titles(s) === 'Trunk|Gears' && s.viewpoints[1].description.startsWith('The gears'), 'two points');
    expect(Math.abs(drawn.viewpoints[0].source.cx - 0.225) < 0.05 && Math.abs(drawn.viewpoints[0].source.cy - 0.35) < 0.05 && drawn.viewpoints[0].source.zoom > 1.2, `the drawn area was not kept: ${JSON.stringify(drawn.viewpoints[0].source)}`);
    await p.getByTestId('vp-pin-2').focus(); await p.keyboard.press('Shift+ArrowRight');
    const moved = await saved(p, photoProject, (s) => Math.abs(s.viewpoints[1].source.cx - drawn.viewpoints[1].source.cx - 0.1) < 0.011, 'arrow keys move the area');

    // 3. 순서 바꾸기
    await p.getByTestId('vp-item-1').locator('.lf-vp-item__name').click();
    await p.getByTestId('vp-down-1').click();
    const swapped = await saved(p, photoProject, (s) => titles(s) === 'Gears|Trunk', 'swapped order');
    expect(JSON.stringify(swapped.viewpoints[0].source) === JSON.stringify(moved.viewpoints[1].source), 'the focus did not travel with its point');
    await axe(p, 'dark · points editor');

    // 4. 카드뉴스 만들기
    await p.getByTestId('vp-convert-open').click();
    await p.getByTestId('vp-convert').waitFor();
    await axe(p, 'dark · make another format');
    expect((await p.getByRole('dialog').innerText()).includes('Scenes to bring · 3 selected'), 'the whole view and two points are not all selected');
    await radio(p, 'web').click();
    expect(await p.getByTestId('vp-convert-go').isDisabled(), 'the web tour button is on before it is connected');
    await radio(p, 'card-news').click();
    await p.getByTestId('vp-convert-go').click();
    await p.waitForURL((u) => !u.href.includes(photoProject), { timeout: 60000 });
    await p.getByTestId('points-editor').waitFor({ timeout: 60000 });
    const card = idOf(p.url());
    const cardSnap = await saved(p, card, (s) => s.viewpointFormat === 'card-news', 'the card news copy');
    expect(focus(cardSnap) === focus(swapped), `card news lost order, words or focus: ${focus(cardSnap)}`);
    expect(await p.locator('[data-testid^="vp-card-"]').count() === 3, 'card news does not have the whole view and one card per point');

    // 5. 카드 3장 · ZIP
    await p.getByTestId('vp-preview').click();
    await p.getByTestId('card-download').waitFor();
    expect(await p.locator('[data-testid^="card-page-"]').count() === 3, 'the preview does not have 3 cards');
    await p.waitForFunction(() => { const c = document.querySelector('[data-testid=card-page-2] canvas'); return !!c && c.getContext('2d').getImageData(c.width / 2, c.height / 3, 1, 1).data[3] === 255; }, null, { timeout: 30000 });
    await axe(p, 'dark · cards');
    const [file] = await Promise.all([p.waitForEvent('download'), p.getByTestId('card-download').click()]);
    expect(file.suggestedFilename().endsWith('.zip'), `the cards are not a ZIP: ${file.suggestedFilename()}`);
    await p.keyboard.press('Escape');

    // 6. 카드뉴스 → 영상 (두 번 눌러도 하나)
    await p.getByTestId('vp-convert-open').click();
    await p.getByTestId('vp-convert-go').dblclick();
    await p.waitForURL((u) => !u.href.includes(card), { timeout: 60000 });
    const video = idOf(p.url());
    const videoSnap = await saved(p, video, (s) => s.viewpointFormat === 'tour-video', 'the video copy');
    expect(focus(videoSnap) === focus(cardSnap), `the video lost order, words or focus: ${focus(videoSnap)}`);
    await p.waitForTimeout(1500);
    expect(sqlRun(`select count(*) from media_projects where source_project_id = '${card}'`) === '1', 'two clicks made two copies');

    // 7. 영상 글을 고쳐도 카드뉴스는 그대로
    const cardBefore = JSON.stringify(snapshot(card));
    await p.goto(`${editUrl(video)}?points=1`, { waitUntil: 'networkidle' }); await skipTour(p);
    await p.getByTestId('points-editor').waitFor();
    await p.getByTestId('vp-title').fill('Video gears');
    await saved(p, video, (s) => titles(s) === 'Video gears|Trunk', 'the video title');
    expect(JSON.stringify(snapshot(card)) === cardBefore, 'editing the video changed the card news');
    expect(await p.getByTestId('vp-source').count() === 0, 'an unchanged original is reported as changed');

    // 8. 원본을 고치면: 비교하고 고른 것만 다시 가져온다
    await p.goto(editUrl(card), { waitUntil: 'networkidle' }); await skipTour(p);
    await p.getByTestId('vp-item-2').locator('.lf-vp-item__name').click();
    await p.getByTestId('vp-title').fill('Long trunk');
    await saved(p, card, (s) => titles(s) === 'Gears|Long trunk', 'the card title');
    await p.goto(`${editUrl(video)}?points=1`, { waitUntil: 'networkidle' }); await skipTour(p);
    await p.getByTestId('vp-source-open').click();
    await p.locator('.lf-vp-dialog label', { hasText: 'Long trunk' }).click();
    // 가져오면 화면을 새로 연다 — 그 열기가 끝나야 다음으로 (겹치면 다음 이동이 끊긴다)
    await Promise.all([p.waitForEvent('load'), p.getByTestId('vp-reimport').click()]);
    await saved(p, video, (s) => titles(s) === 'Video gears|Long trunk', 'only the checked point came in');

    // 9. ko · ja
    for (const [lang, word] of [['ko', '다른 형식 만들기'], ['ja', '別の形式を作る']]) {
      await p.context().addCookies([{ name: 'lefa_lang', value: lang, url: base }]);
      await p.goto(editUrl(card), { waitUntil: 'networkidle' });
      await p.getByTestId('points-editor').waitFor();
      const text = await p.getByTestId('vp-convert-open').innerText();
      if (lang === 'ko') expect(text.includes(word), `ko button: ${text}`);
      else expect(!/[A-Za-z]{4,}/.test(text) && !/[가-힣]/.test(text), `ja button: ${text}`);
    }
    // ko: 관람 포인트 · 다른 형식 만들기(형식마다) · 카드 미리보기에 영어 문장이 남지 않는다 (작가가 쓴 글 · 브랜드 이름은 빼고). 데스크톱과 폰
    const own = [/Video gears|Long trunk|Gears|Trunk|The trunk bends on a chain\.|The gears turn with the legs\./g, new RegExp(`Points ${stamp}( · Card news)?`, 'g'), /LEFA|Media Lab|ZIP|PNG|\.zip/g];
    const english = async (page, label) => {
      let text = await page.evaluate(() => [...document.querySelectorAll('[data-testid=points-editor], [role=dialog]')].map((e) => `${e.innerText} ${[...e.querySelectorAll('[aria-label]')].map((x) => x.getAttribute('aria-label')).join(' ')}`).join(' '));
      for (const re of own) text = text.replace(re, ' ');
      const left = text.match(/[A-Za-z]{3,}(?: [A-Za-z]+)*/g);
      expect(!left, `ko · ${label}: English left: ${left?.slice(0, 8).join(' | ')}`);
    };
    for (const [width, height] of [[1440, 1000], [390, 844]]) {
      const k = await open({ width, height }, 'dark', width < 500 ? { hasTouch: true, isMobile: true } : {});
      await k.context().addCookies([{ name: 'lefa_lang', value: 'ko', url: base }]);
      await k.goto(editUrl(card), { waitUntil: 'networkidle' }); await k.getByTestId('points-editor').waitFor();
      await english(k, `${width} points`);
      await k.getByTestId('vp-convert-open').click(); await k.getByTestId('vp-convert').waitFor();
      await k.waitForTimeout(500); // 사진 크기를 읽은 뒤 잘림 안내가 나온다
      for (const name of ['영상', '웹 투어', '사진', '카드뉴스']) {
        await k.getByRole('dialog').getByText(name, { exact: true }).first().click();
        await english(k, `${width} ${name}`);
      }
      await k.keyboard.press('Escape');
      if (width > 500) { await k.getByTestId('vp-preview').click(); await k.getByTestId('card-download').waitFor(); await english(k, 'cards'); }
      await k.context().close();
    }
    await p.context().clearCookies({ name: 'lefa_lang' });

    // 10. 라이트 테마 axe
    const light = await open({ width: 1440, height: 1000 }, 'light');
    await light.goto(editUrl(card), { waitUntil: 'networkidle' }); await light.getByTestId('points-editor').waitFor();
    await axe(light, 'light · points editor');
    await light.getByTestId('vp-convert-open').click(); await light.getByTestId('vp-convert').waitFor();
    await axe(light, 'light · make another format');

    // 11. 휴대폰 390px
    const m = await open({ width: 390, height: 844 }, 'dark', { hasTouch: true, isMobile: true });
    await m.goto(editUrl(card), { waitUntil: 'networkidle' }); await m.getByTestId('points-editor').waitFor();
    await noSideways(m, 'phone · points');
    await small(m, 'phone · points', /lf-vp|ult-/);
    await axe(m, 'phone · points');
    await m.getByTestId('vp-down-1').click();
    await saved(m, card, (s) => titles(s) === 'Long trunk|Gears', 'phone reorder');
    await m.getByTestId('vp-convert-open').click(); await m.getByTestId('vp-convert').waitFor();
    await noSideways(m, 'phone · make another format');
    await small(m, 'phone · make another format', /lf-vp|ult-/);
    await axe(m, 'phone · make another format');
    const go = await m.getByTestId('vp-convert-go').boundingBox();
    expect(go && go.y + go.height <= 844, 'the create button is below the screen on a phone');

    expect(!a11y.length, `axe: ${a11y.join('\n')}`);
  },
};
