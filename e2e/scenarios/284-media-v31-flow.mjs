// Media Lab v3.1 핵심 흐름 (갈래를 이은 것): 사진 한 장 → 관람 포인트 두 개 → 순서 바꿈 → 영상으로 변환 → 그 영상 작업에서 웹 투어 게시 → 비로그인 열람.
// 이어서 "새로 만들기"의 웹 투어 → 포인트 → 완료가 웹 투어 만들기를 여는지, 제작 흐름 이벤트가 계정 없이 남는지, ko 화면에 영어가 없는지, axe(라이트 · 다크) · 390px.
// 이 시나리오만의 새 계정(e2e-*@lefa.local)과 작품을 만든다
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { AxeBuilder } from '@axe-core/playwright';
import { findSmallTargets } from '../lib.mjs';

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4); data.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
/** 가로 사진 (네 칸이 다른 색) */
function photo(w = 1200, h = 750) {
  const rows = [];
  for (let y = 0; y < h; y++) { const row = Buffer.alloc(1 + w * 3); for (let x = 0; x < w; x++) { const rgb = x < w / 2 ? (y < h / 2 ? [200, 130, 70] : [70, 130, 200]) : (y < h / 2 ? [90, 170, 90] : [180, 180, 180]); row.set(rgb, 1 + x * 3); } rows.push(row); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
}

export default {
  name: 'Media Lab v3.1 core flow: photo, two viewing points, reorder, video, publish web tour, visitor view; web tour from New project; anonymous flow events; ko, axe, phone 390px',
  tags: ['media', 'studio', 'a11y', 'mobile', 'viewpoints'],
  async run({ b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const sql = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const stamp = Date.now();
    const cookie = randomBytes(24).toString('base64url');
    const userId = sql(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-flow-${stamp}@lefa.local', 'x', now()) returning id),
      pr as (insert into profiles (user_id, display_name, handle) select id, 'Mira Brick', 'e2e_flow_${stamp.toString(36)}' from u returning user_id),
      s as (insert into sessions (id, user_id, expires_at) select '${createHash('sha256').update(cookie).digest('hex')}', user_id, now() + interval '1 hour' from pr returning user_id)
      select user_id from s`);
    const workTitle = `Lighthouse ${stamp}`;
    const permissions = JSON.stringify({ viewModel: 'everyone', viewParts: 'everyone', sourceFile: 'not_shared', allowDownloads: false, allowComments: true, allow3dComments: true, license: 'All rights reserved' });
    const workId = sql(`insert into projects (owner_id, slug, title, permissions, status, published_at) values ('${userId}', 'e2e-flow-${stamp}', '${workTitle}', '${permissions}'::jsonb, 'published', now()) returning id`);
    const eventsFrom = Number(sql('select coalesce(max(id), 0) from analytics_events'));

    const open = async (viewport, theme, { anon = false, lang = null, ...extra } = {}) => {
      const ctx = await b.newContext({ viewport, colorScheme: theme, ...extra });
      await ctx.addCookies([{ name: 'lefa_theme', value: theme, url: base }, ...(anon ? [] : [{ name: 'lefa_session', value: cookie, url: base }]), ...(lang ? [{ name: 'lefa_lang', value: lang, url: base }] : [])]);
      return ready(await ctx.newPage());
    };
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().filter((x) => x.effect?.getComputedTiming().iterations !== Infinity).map((x) => x.finished.catch(() => undefined))));
    const skipTour = async (page) => { for (let i = 0; i < 3; i++) { const t = page.getByRole('button', { name: 'Skip tour' }); if (await t.count()) { await t.first().click().catch(() => undefined); await page.waitForTimeout(400); } } };
    const a11y = [];
    const axe = async (page, label, include) => {
      await page.waitForTimeout(500);
      await settle(page);
      let builder = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']);
      if (include) builder = builder.include(include);
      const r = await builder.analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const phoneOk = async (page, label, scope) => {
      await settle(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1, `${label}: the page scrolls sideways`);
      const list = (await page.evaluate(findSmallTargets)).filter((s) => !s.inline && scope.test(s.sel + s.name));
      expect(!list.length, `${label}: targets under 44px: ${list.slice(0, 6).map((s) => `${s.sel} ${s.name} ${s.w}×${s.h}`).join(', ')}`);
    };
    const shot = async (page, name) => { if (process.env.E2E_SHOTS === '1') { await settle(page); await page.screenshot({ path: `${artifacts}/284-${name}.png`, fullPage: true }); } };
    const snapshot = (id) => JSON.parse(sql(`select coalesce(snapshot::text, 'null') from media_projects where id = '${id}'`));
    const saved = async (page, id, pred, label) => {
      for (let i = 0; i < 80; i++) { const s = snapshot(id); if (s && pred(s)) return s; await page.waitForTimeout(500); }
      throw new Error(`${label}: the saved project does not have it — ${JSON.stringify(snapshot(id)?.viewpoints)}`);
    };
    const titles = (s) => (s.viewpoints ?? []).map((v) => v.title).join('|');
    const idOf = (url) => /projects\/([0-9a-f-]{36})/.exec(url)[1];
    const editUrl = (id) => `${base}/studio/media/projects/${id}/edit`;
    const twoPoints = async (page, id) => {
      await page.getByTestId('points-editor').waitFor();
      for (const [n, title, text] of [[1, 'Trunk', 'The trunk bends on a chain.'], [2, 'Gears', 'The gears turn with the legs.']]) {
        await page.getByTestId('vp-add').click();
        await page.getByTestId(`vp-item-${n}`).waitFor();
        await page.getByTestId('vp-title').fill(title);
        await page.getByTestId('vp-description').fill(text);
      }
      return saved(page, id, (s) => titles(s) === 'Trunk|Gears' && s.viewpoints[1].description.startsWith('The gears'), 'two points');
    };

    // 1. 사진 한 장 → 작업
    const p = await open({ width: 1440, height: 900 }, 'dark');
    await p.goto(`${base}/studio/media/new?kind=image`, { waitUntil: 'networkidle' }); await skipTour(p);
    await p.locator('label.lf-mwiz__card', { hasText: 'A photo' }).click();
    await p.getByTestId('mv2-photo-input').setInputFiles({ name: 'private-name.png', mimeType: 'image/png', buffer: photo() });
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.getByLabel('Project name').fill(`Flow ${stamp}`);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/, { timeout: 60000 });
    const photoProject = idOf(p.url());
    await p.getByTestId('image-layers').waitFor(); await skipTour(p);

    // 2. 포인트 두 개 → 순서 바꿈
    await p.getByTestId('viewpoints-open').click();
    await twoPoints(p, photoProject);
    await p.getByTestId('vp-item-1').locator('.lf-vp-item__name').click();
    await p.getByTestId('vp-down-1').click();
    await saved(p, photoProject, (s) => titles(s) === 'Gears|Trunk', 'swapped order');

    // 3. 영상으로 변환
    await p.getByTestId('vp-convert-open').click();
    await p.getByTestId('vp-convert').waitFor();
    await p.locator('label', { has: p.getByTestId('vp-format-video') }).click();
    await p.getByTestId('vp-convert-go').click();
    await p.waitForURL((u) => !u.href.includes(photoProject), { timeout: 60000 });
    const video = idOf(p.url());
    await saved(p, video, (s) => s.viewpointFormat === 'tour-video' && titles(s) === 'Gears|Trunk', 'the video copy');

    // 4. 그 영상 작업에서 웹 투어: 작품을 골라 연결 → 미리보기 → 게시
    await p.goto(`${editUrl(video)}?points=1`, { waitUntil: 'networkidle' }); await skipTour(p);
    await p.getByTestId('vp-convert-open').click();
    await p.getByTestId('vp-convert').waitFor();
    await p.locator('label', { has: p.getByTestId('vp-format-web') }).click();
    await p.getByTestId('vp-tour-work').selectOption(workId);
    await axe(p, 'dark · web tour choice'); await shot(p, '1440-convert-web');
    const anon = await open({ width: 1440, height: 900 }, 'light', { anon: true });
    const visit = async (page) => { await page.goto(`${base}/projects/${workId}`); await page.waitForSelector('html[data-hydrated]', { state: 'attached', timeout: 20000 }); };
    await p.getByTestId('vp-convert-go').click();
    await p.waitForURL((u) => u.pathname === `/studio/projects/${workId}/tour`, { timeout: 30000 });
    await p.getByRole('heading', { level: 1, name: 'Check before you publish' }).waitFor();
    await visit(anon);
    expect((await anon.getByTestId('web-tour').count()) === 0, 'a tour shows before publishing');
    await axe(p, 'dark · tour preview', '.lf-wtpub'); await shot(p, '1440-preview');
    await p.getByRole('button', { name: 'Publish tour' }).click();
    await p.getByRole('button', { name: 'Unpublish', exact: true }).waitFor({ timeout: 20000 });

    // 5. 비로그인 열람: 순서 · 글 그대로, 공개용 사본
    const walk = async (page, label) => {
      await visit(page);
      const tour = page.getByTestId('web-tour');
      await tour.getByText('The gears turn with the legs.').waitFor();
      const src = await tour.locator('.lf-wtour__img').getAttribute('src');
      expect(src.includes('/tour-'), `${label}: the public photo is not a tour copy: ${src}`);
      await shot(page, `${label}-public`);
      await tour.getByRole('button', { name: 'Start tour' }).click();
      const seen = [];
      for (let i = 0; i < 3; i++) {
        if (i) await (page.viewportSize().width < 500 ? page.getByRole('dialog') : tour).getByRole('button', { name: 'Next', exact: true }).click();
        seen.push(await (page.viewportSize().width < 500 ? page.getByRole('dialog') : tour).locator('[aria-current="step"] b').innerText());
      }
      return seen.join('|');
    };
    expect(await walk(anon, '1440') === 'Whole view|Gears|Trunk', 'the visitor does not see the points in the saved order');
    await axe(anon, 'light · public tour', '[data-testid="web-tour"]');
    const darkAnon = await open({ width: 1440, height: 900 }, 'dark', { anon: true });
    await visit(darkAnon); await darkAnon.getByTestId('web-tour').getByRole('button', { name: 'Start tour' }).click();
    await axe(darkAnon, 'dark · public tour', '[data-testid="web-tour"]');
    const phone = await open({ width: 390, height: 844 }, 'light', { anon: true, hasTouch: true, isMobile: true });
    await visit(phone);
    await phoneOk(phone, 'phone · public tour', /lf-wtour/);
    await walk(phone, '390');
    await shot(phone, '390-public-open');

    // 6. "새로 만들기"의 웹 투어 → 포인트 → 완료가 웹 투어 만들기를 연다
    await p.goto(`${base}/studio/media/new`, { waitUntil: 'networkidle' }); await skipTour(p);
    await p.locator('label.lf-mwiz__card', { hasText: 'Photos and videos' }).click();
    await p.locator('input[type=file][multiple]').first().setInputFiles({ name: 'private-second.png', mimeType: 'image/png', buffer: photo() });
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.getByTestId('mv2-step2').waitFor();
    await shot(p, '1440-new');
    await p.locator('[data-testid=mv2-example][data-format=tour]').click();
    await p.waitForURL(/\/edit\?points=1&tour=1/, { timeout: 60000 });
    const fromNew = idOf(p.url());
    await p.getByTestId('points-editor').waitFor(); await skipTour(p);
    await twoPoints(p, fromNew);
    await shot(p, '1440-points');
    await p.getByTestId('points-editor').getByRole('button', { name: 'Done', exact: true }).click();
    await p.getByTestId('vp-convert').waitFor();
    expect(await p.getByTestId('vp-format-web').isChecked(), 'Done did not open the web tour step');

    // 7. 제작 흐름 이벤트: 계정 · 작업 없이 종류 · 자료 · 형식만. 파일 이름 · 설명은 없다
    const rows = JSON.parse(sql(`select coalesce(json_agg(e), '[]') from (select kind, material, format, detail, elapsed_ms, owner_id, target_id from analytics_events where id > ${eventsFrom} and kind in ('assets_selected','preview_ready','point_added','format_copied','export_finished','export_failed','publish_confirmed')) e`));
    // 헤드리스 브라우저의 일은 세지 않는다 (다른 이벤트와 같다) — GPU 새 헤드리스에서도 마찬가지라 남은 줄이 있을 때만 본다
    for (const r of rows) expect(!r.owner_id && !r.target_id, `a flow event is tied to an account or project: ${JSON.stringify(r)}`);
    expect(!/private-|chain|Gears/.test(JSON.stringify(rows)), 'a flow event kept text');

    // 8. 한국어: 영어가 남지 않는다 (작가가 쓴 글 · 브랜드 이름은 빼고). 데스크톱과 폰
    const own = [/The trunk bends on a chain\.|The gears turn with the legs\.|Gears|Trunk|Mira Brick/g, new RegExp(`(Flow|Lighthouse) ${stamp}( · [^\\n]+)?`, 'g'), /LEFA|Media Lab|ZIP|PNG|JPG|MP4|work\.png/g,
      ...sql(`select title from media_projects where owner_id = '${userId}'`).split('\n').filter(Boolean).map((t) => ({ [Symbol.replace]: (s, r) => s.split(t).join(r) }))];
    const english = async (page, label, sel) => {
      let text = await page.evaluate((q) => [...document.querySelectorAll(q)].map((e) => `${e.innerText} ${[...e.querySelectorAll('[aria-label]')].map((x) => x.getAttribute('aria-label')).join(' ')}`).join(' '), sel);
      expect(text.trim(), `ko · ${label}: nothing to read at ${sel}`);
      for (const re of own) text = text.replace(re, ' ');
      const left = text.match(/[A-Za-z]{3,}(?: [A-Za-z]+)*/g);
      expect(!left, `ko · ${label}: English left: ${left?.slice(0, 8).join(' | ')}`);
    };
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      const mobile = width < 500 ? { hasTouch: true, isMobile: true } : {};
      const k = await open({ width, height }, 'light', { lang: 'ko', ...mobile });
      await k.goto(`${editUrl(video)}?points=1`, { waitUntil: 'networkidle' }); await skipTour(k); await k.getByTestId('points-editor').waitFor();
      await english(k, `${width} points`, '[data-testid=points-editor]');
      await shot(k, `${width}-ko-points`);
      if (width < 500) { await phoneOk(k, 'phone · points', /lf-vp|ult-/); await axe(k, 'phone light · points'); }
      await k.getByTestId('vp-convert-open').click(); await k.getByTestId('vp-convert').waitFor();
      // 폰은 형식이 한 줄 고르기(SegmentedControl)
      await (width < 500 ? k.getByRole('dialog').getByText('웹 투어', { exact: true }).first() : k.locator('label', { has: k.getByTestId('vp-format-web') })).click();
      await k.getByTestId('vp-tour-work').waitFor();
      await english(k, `${width} web tour choice`, '[role=dialog]');
      await shot(k, `${width}-ko-convert-web`);
      if (width < 500) { await phoneOk(k, 'phone · web tour choice', /lf-vp|ult-/); await axe(k, 'phone light · web tour choice'); }
      await k.goto(`${base}/studio/projects/${workId}/tour`, { waitUntil: 'networkidle' }); await k.locator('.lf-wtpub').waitFor();
      await english(k, `${width} tour preview`, '.lf-wtpub');
      await shot(k, `${width}-ko-preview`);
      const v = await open({ width, height }, 'light', { anon: true, lang: 'ko', ...mobile });
      await visit(v);
      await english(v, `${width} public tour`, '[data-testid=web-tour]');
      await shot(v, `${width}-ko-public`);
      await k.goto(`${base}/studio/media/new`, { waitUntil: 'networkidle' }); await skipTour(k);
      await k.locator('label.lf-mwiz__card').filter({ has: k.locator('input[value=photos]') }).click();
      await k.locator('input[type=file][multiple]').first().setInputFiles({ name: 'work.png', mimeType: 'image/png', buffer: photo() });
      await k.getByRole('button', { name: '계속', exact: true }).click();
      await k.getByTestId('mv2-step2').waitFor();
      await english(k, `${width} new`, '[data-testid=mv2-step2]');
      await shot(k, `${width}-ko-new`);
      await k.context().close(); await v.context().close();
    }

    expect(!a11y.length, `axe: ${a11y.join('\n')}`);
  },
};
