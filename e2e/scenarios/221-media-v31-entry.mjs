// Media Lab v3.1 진입 흐름 (시안 06 · 07 · 08 · M05 · M06): 사진 한 장 → "새로 만들기"(추천 2개: 표지 사진 · 웹 투어(준비 중), 단계 표시 없음) → 모든 형식 · 검색 · 막힌 형식의 이유와 해결 동작 →
// "초안 열기" 한 번으로 이미지 프로젝트. Studio에서 사진을 올린 직후의 제안: 건너뛰기 / "이 사진으로 만들기" → "새로 만들기"(방금 올린 사진) → 릴스 표지 = 9:16 이미지.
// 휴대폰 390px: 카드 2개 + 묶음 여닫기 · 가로 스크롤 없음 · 44px. axe 라이트 · 다크. 이 시나리오만의 새 계정(e2e-*@lefa.local)으로 돈다
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { AxeBuilder } from '@axe-core/playwright';
import { toSource } from '../lib.mjs';

export default {
  name: 'Media Lab v3.1 entry: New media suggests two drafts, all formats with search, one click opens a draft, the Studio upload suggestion, phone',
  tags: ['media', 'studio', 'a11y', 'mobile', 'v31'],
  async run({ b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const stamp = Date.now();
    const photo = readFileSync(new URL('../../apps/web/public/media-lab/example-bricks.jpg', import.meta.url));
    const file = (name) => ({ name, mimeType: 'image/jpeg', buffer: photo });
    const cookie = randomBytes(24).toString('base64url');
    const uid = sqlRun(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-v31-${stamp}@lefa.local', 'x', now()) returning id),
      pr as (insert into profiles (user_id, display_name, handle) select id, 'Entry ${stamp}', 'e2e_v31_${stamp.toString(36)}' from u returning user_id),
      s as (insert into sessions (id, user_id, expires_at) select '${createHash('sha256').update(cookie).digest('hex')}', user_id, now() + interval '1 hour' from pr returning user_id)
      select user_id from s`);
    const workTitle = `Brick Harbour ${stamp}`; const key = `media/e2e-v31-${stamp}.jpg`;
    { const f = join(process.env.STORAGE_DIR ?? '.storage', key); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, photo); }
    const perms = '{"viewModel":"everyone","viewParts":"everyone","sourceFile":"not_shared","allowDownloads":false,"allowComments":true,"allow3dComments":true,"license":"All rights reserved"}';
    const work = sqlRun(`insert into projects (owner_id, slug, title, status, visibility, kind, permissions, published_at) values ('${uid}', 'e2e-v31-${stamp}', '${workTitle}', 'published', 'public', 'showcase', '${perms}', now()) returning id`);
    const media = sqlRun(`insert into media (owner_id, kind, storage_key, mime, bytes, width, height) values ('${uid}', 'image', '${key}', 'image/jpeg', ${photo.length}, 1200, 800) returning id`);
    sqlRun(`insert into project_media (project_id, media_id, position) values ('${work}', '${media}', 0); update projects set cover_media_id = '${media}' where id = '${work}'`);

    const session = [{ name: 'lefa_session', value: cookie, url: base }, { name: 'lefa_theme', value: 'dark', url: base }];
    const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 } });
    await ctx.addCookies(session);
    const p = ready(await ctx.newPage());
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const skipTour = async (page) => { for (let i = 0; i < 3; i++) { const t = page.getByRole('button', { name: 'Skip tour' }); if (await t.count()) { await t.first().click().catch(() => undefined); await page.waitForTimeout(400); } } };
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().filter((x) => x.effect?.getComputedTiming().iterations !== Infinity).map((x) => x.finished.catch(() => undefined))));
    const a11y = [];
    const check = async (page, label, shot, fullPage = true) => {
      await settle(page);
      if (shot) await page.screenshot({ path: join(artifacts, `v31-${shot}.png`), fullPage });
      for (const theme of ['dark', 'light']) {
        await page.evaluate((v) => document.documentElement.setAttribute('data-theme', v), theme); await settle(page);
        const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
        for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label} ${theme}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
      }
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1, `${label}: the page scrolls sideways`);
    };
    // 새 화면 · 제안 카드 안의 누를 것은 모두 44px 이상 (휴대폰 카드의 투명 단추는 카드 전체)
    const small = async (page, label) => {
      const list = await page.locator('.lf-mnewk :is(button, input), .lf-msuggest button').evaluateAll((l) => l.map((x) => [x.textContent.trim() || x.getAttribute('aria-label') || x.tagName, x.getBoundingClientRect().height]).filter(([, h]) => h > 0 && h < 43.5));
      expect(!list.length, `${label}: targets under 44px: ${list.slice(0, 6).join(', ')}`);
    };
    const projectRow = (page) => sqlRun(`select kind || ' ' || aspect from media_projects where id = '${/projects\/([0-9a-f-]{36})/.exec(page.url())[1]}'`);

    // 1. 사진 한 장 → 새로 만들기: 추천 2개, 첫 카드에만 "추천", 웹 투어는 준비 중
    await p.goto(`${base}/studio/media/new`, { waitUntil: 'networkidle' }); await skipTour(p);
    await toSource(h1(p));
    await p.locator('label.lf-mwiz__card', { hasText: 'Photos and videos' }).click();
    await p.locator('input[type=file][multiple]').first().setInputFiles(file('harbour-front.jpg'));
    await p.getByRole('button', { name: 'Continue' }).click();
    await h1(p).filter({ hasText: 'Make something new' }).waitFor();
    expect(await p.locator('.lf-mwiz__steps').count() === 0, 'New media shows the wizard steps');
    expect((await p.getByTestId('mv2-source-card').innerText()).includes('harbour-front.jpg'), 'the source card does not name the photo');
    const picks = p.getByTestId('mv2-example');
    expect((await picks.evaluateAll((l) => l.map((x) => x.dataset.example))).join() === 'cover-photo,web-tour', 'one photo does not suggest a cover photo and a web tour');
    expect(await picks.nth(1).isDisabled(), 'the web tour can be opened before it exists');
    expect(await p.locator('.lf-mrec__reco').count() === 1, 'not exactly one card is recommended');
    await check(p, 'New media', 'd06');

    // 2. 모든 형식 · 검색 · 막힌 형식
    await p.getByTestId('mv2-all-formats').click();
    const catalog = p.getByTestId('mv2-catalog');
    expect(await catalog.locator('.lf-mfmt__group').count() === 4, 'all formats does not have four groups');
    const assembly = catalog.locator('[data-item=assembly]');
    expect(/Needs a 3D model/.test(await assembly.innerText()) && await assembly.getByRole('button', { name: 'Upload a model' }).count() === 1, 'the blocked assembly video has no reason or fix');
    await check(p, 'all formats', 'd07'); await small(p, 'all formats');
    await p.getByRole('searchbox', { name: 'Search formats' }).fill('youtube');
    expect((await catalog.getByTestId('mv2-format').evaluateAll((l) => l.map((x) => x.dataset.item))).join() === 'thumbnail', 'search does not find the thumbnail by YouTube');
    await p.getByRole('searchbox', { name: 'Search formats' }).fill('');

    // 3. "초안 열기" 한 번으로 이미지 프로젝트 (이름 · 화면비를 묻지 않는다)
    await picks.first().click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/, { timeout: 60000 });
    expect(projectRow(p) === 'image 4:5', `the cover draft is ${projectRow(p)}`);

    // 4. Studio: 올린 직후 제안 — 건너뛰면 사라지고 화면은 그대로
    const studio = `${base}/studio/projects/${work}?tab=showcase`;
    const upload = (page, name) => page.locator('#se-panel-showcase input[type=file]').first().setInputFiles(file(name));
    await p.goto(studio, { waitUntil: 'networkidle' }); await skipTour(p);
    await upload(p, 'harbour-side.jpg');
    const card = p.getByTestId('media-suggest-upload'); await card.waitFor({ timeout: 30000 });
    await card.scrollIntoViewIfNeeded();
    await check(p, 'upload suggestion', 'd08');
    await card.getByRole('button', { name: 'Skip' }).click();
    await card.waitFor({ state: 'detached' });
    expect(p.url().startsWith(studio), 'Skip left the work editor');

    // 5. "이 사진으로 만들기" → 새로 만들기 → 릴스 표지 = 9:16 이미지
    await upload(p, 'harbour-back.jpg');
    await card.waitFor({ timeout: 30000 });
    await card.getByRole('button', { name: 'Make something from this photo' }).click();
    await p.waitForURL(/choose=1/, { timeout: 30000 });
    await h1(p).filter({ hasText: 'Make something new' }).waitFor(); await skipTour(p);
    expect((await p.getByTestId('mv2-source-card').innerText()).includes('The photo you just added'), 'the source card does not say it is the new photo');
    await p.getByTestId('mv2-all-formats').click();
    await p.getByTestId('mv2-catalog').locator('[data-item=reel-cover]').click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/, { timeout: 60000 });
    expect(projectRow(p) === 'image 9:16', `the reels cover draft is ${projectRow(p)}`);

    // 6. 휴대폰
    const phone = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await phone.addCookies(session);
    const m = ready(await phone.newPage());
    await m.goto(`${base}/studio/media/new?source=work&work=${work}`, { waitUntil: 'networkidle' }); await skipTour(m);
    await m.getByTestId('mv2-step2').waitFor();
    await check(m, 'phone New media', 'm05'); await small(m, 'phone New media');
    await m.getByTestId('mv2-group-video').click();
    await m.getByTestId('mv2-setup-video').waitFor();
    await check(m, 'phone video formats', 'm05-open'); await small(m, 'phone video formats');
    await m.goto(studio, { waitUntil: 'networkidle' }); await skipTour(m);
    await upload(m, 'harbour-phone.jpg');
    const mc = m.getByTestId('media-suggest-upload'); await mc.waitFor({ timeout: 30000 });
    await mc.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await check(m, 'phone upload suggestion', 'm06', false);
    await phone.close();

    // 7. 한국어: 시안의 글 그대로
    for (const [size, tag] of [[{ width: 1440, height: 1000 }, 'd'], [{ width: 390, height: 844 }, 'm']]) {
      const ko = await b.newContext({ viewport: size, ...(tag === 'm' ? { isMobile: true, hasTouch: true } : {}) });
      await ko.addCookies([...session, { name: 'lefa_lang', value: 'ko', url: base }]);
      const k = ready(await ko.newPage());
      await k.goto(`${base}/studio/media/new?source=photos`, { waitUntil: 'networkidle' }); await k.keyboard.press('Escape');
      await k.locator('input[type=file][multiple]').first().setInputFiles(file('항구_정면.jpg'));
      await k.getByRole('button', { name: '계속' }).click();
      await h1(k).filter({ hasText: '새로 만들기' }).waitFor();
      await k.getByRole('heading', { name: tag === 'd' ? '이 사진이라면 먼저 만들어 보세요' : '먼저 만들어 보세요' }).waitFor();
      await check(k, `ko ${tag} New media`, `${tag === 'd' ? 'd06' : 'm05'}-ko`);
      if (tag === 'd') { await k.getByTestId('mv2-all-formats').click(); await check(k, 'ko all formats', 'd07-ko'); }
      await k.goto(studio, { waitUntil: 'networkidle' });
      await upload(k, `harbour-ko-${tag}.jpg`);
      const card2 = k.getByTestId('media-suggest-upload'); await card2.waitFor({ timeout: 30000 });
      await card2.getByText('방금 올린 사진으로 만들어 볼까요?').waitFor();
      await card2.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await check(k, `ko ${tag} upload suggestion`, `${tag === 'd' ? 'd08' : 'm06'}-ko`, false);
      await ko.close();
    }

    await ctx.close();
    expect(!a11y.length, `axe: ${a11y.join('; ')}`);
  },
};
