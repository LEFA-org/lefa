// Studio IA v2 S6 · 작품에서 Media Lab으로 (D22 D1 · D2 · D3): /studio/media/new?source=work&work=W&intent=cover&origin=showcase&media=… 는 Setup부터 열리고
// (Source는 그 작품 · 비율 1:1 · 고른 사진 한 장), 주소를 열거나 새로고침해도 프로젝트 · 내보내기 작업이 생기지 않는다 → "Create project"를 눌러야 고른 사진만 담긴 프로젝트가 생기고
// 들어온 길(intent · origin)이 남는다. 남의 작품 · 남의 사진 · 갤러리 밖 사진 · 모르는 값은 버리고 남의 작품 이름을 보이지 않는다.
// 목록 /studio/media?work=W: 탭 Edit jobs · Results, 작품 필터 칩 · 고르기, 카드의 작품 이름 / Standalone · Continue, Brands 보조 링크. 남의 작품 id로 거르면 무시.
// axe(다크 · 라이트, 애니메이션이 끝난 뒤) · 휴대폰 390px(가로 넘침 없음 · 44px).
// E2E_MEDIA_V2=0으로 돌리면: 같은 주소가 옛 편집기로 가지 않고 "This isn’t available yet" + 작품으로 돌아가기, intent 없는 옛 주소는 그대로.
// 이 시나리오만의 새 계정 둘(e2e-*@lefa.local — 끝나면 e2e:cleanup이 지운다) · 이 파일이 그리는 PNG로 돈다
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { AxeBuilder } from '@axe-core/playwright';
import { findSmallTargets } from '../lib.mjs';

const RUN = Date.now().toString(36);
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4); data.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
/** 한 가지 색으로 칠한 사진 (w × h) */
function png([r, g, bl], w = 320, h = 240) {
  const row = Buffer.alloc(1 + w * 3); for (let x = 0; x < w; x++) { row[1 + x * 3] = r; row[2 + x * 3] = g; row[3 + x * 3] = bl; }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.concat(Array.from({ length: h }, () => row)))), chunk('IEND', Buffer.alloc(0))]);
}

export default {
  name: 'Studio IA v2 S6: Media Lab entry from a work (Setup first, nothing made until Create, only chosen photos, junk dropped), list work filter, v2-off notice, phone',
  tags: ['media', 'studio', 'a11y', 'mobile', 'ia'],
  async run({ b, base, expect, ready }) {
    const v2 = process.env.E2E_MEDIA_V2 !== '0';
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const stamp = Date.now();
    const perms = '{"viewModel":"everyone","viewParts":"everyone","sourceFile":"not_shared","allowDownloads":false,"allowComments":true,"allow3dComments":true,"license":"All rights reserved"}';
    const store = (key, data) => { const f = join(process.env.STORAGE_DIR ?? '.storage', key); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, data); };
    const account = (tag) => {
      const cookie = randomBytes(24).toString('base64url');
      const id = sqlRun(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-entry-${tag}-${stamp}@lefa.local', 'x', now()) returning id),
        pr as (insert into profiles (user_id, display_name, handle) select id, 'Entry ${tag}', 'e2e_en${tag}_${stamp.toString(36)}' from u returning user_id),
        s as (insert into sessions (id, user_id, expires_at) select '${createHash('sha256').update(cookie).digest('hex')}', user_id, now() + interval '1 hour' from pr returning user_id)
        select user_id from s`);
      return { id, cookie };
    };
    const a = account('a'); const other = account('b');
    const mkWork = (owner, title, slug) => sqlRun(`insert into projects (owner_id, slug, title, status, visibility, kind, permissions, published_at) values ('${owner}', '${slug}', '${title}', 'published', 'public', 'showcase', '${perms}', now()) returning id`);
    const mkPhoto = (owner, n, color) => { const key = `media/e2e-entry-${RUN}-${n}.png`; const data = png(color); store(key, data); return sqlRun(`insert into media (owner_id, kind, storage_key, mime, bytes, width, height) values ('${owner}', 'image', '${key}', 'image/png', ${data.length}, 320, 240) returning id`); };
    const workTitle = `Harbour Crane ${RUN}`; const otherTitle = `Hidden Lighthouse ${RUN}`;
    const work = mkWork(a.id, workTitle, `e2e-entry-${RUN}`); const otherWork = mkWork(other.id, otherTitle, `e2e-entry-b-${RUN}`);
    const photos = [[214, 90, 49], [66, 133, 244], [76, 154, 82]].map((c, i) => mkPhoto(a.id, `a${i}`, c));
    photos.forEach((m, i) => sqlRun(`insert into project_media (project_id, media_id, position) values ('${work}', '${m}', ${i})`));
    sqlRun(`update projects set cover_media_id = '${photos[0]}' where id = '${work}'`);
    const loose = mkPhoto(a.id, 'loose', [244, 180, 0]); // 내 사진이지만 이 작품 갤러리에는 없다
    const theirs = mkPhoto(other.id, 'b0', [171, 71, 188]);
    sqlRun(`insert into project_media (project_id, media_id, position) values ('${otherWork}', '${theirs}', 0)`);
    const counts = () => sqlRun(`select (select count(*) from media_projects where owner_id = '${a.id}') || '/' || (select count(*) from media_jobs where user_id = '${a.id}')`);

    const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 } });
    await ctx.addCookies([{ name: 'lefa_session', value: a.cookie, url: base }, { name: 'lefa_theme', value: 'dark', url: base }]);
    const p = ready(await ctx.newPage());
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().filter((x) => x.effect?.getComputedTiming().iterations !== Infinity).map((x) => x.finished.catch(() => undefined))));
    const a11y = [];
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const small = async (page, label, scope) => {
      const list = (await page.evaluate(findSmallTargets)).filter((s) => !s.inline && scope.test(s.sel + s.name));
      expect(!list.length, `${label}: targets under 44px: ${list.slice(0, 6).map((s) => `${s.sel} ${s.name} ${s.w}×${s.h}`).join(', ')}`);
    };
    const noSideways = async (page, label) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1, `${label}: the page scrolls sideways`);
    const entryUrl = (w, extra = '') => `${base}/studio/media/new?source=work&work=${w}&intent=cover&origin=showcase${extra}`;
    const start = counts();

    if (!v2) {
      // Media Lab v2가 꺼져 있으면: 옛 편집기로 가지 않고 알린 뒤 작품으로 (서버가 만든 주소). 아무것도 생기지 않는다
      await p.goto(entryUrl(work, `&media=${photos[1]}`), { waitUntil: 'networkidle' });
      const note = p.getByTestId('media-entry-unavailable'); await note.waitFor();
      await note.getByText('This isn’t available yet').waitFor();
      const back = note.getByRole('link', { name: 'Back to your work', exact: true });
      expect(await back.getAttribute('href') === `/studio/projects/${work}?tab=showcase`, `the way back: ${await back.getAttribute('href')}`);
      expect(await p.locator('.lf-meditor, [data-testid="media-editor"]').count() === 0, 'the old editor opened');
      await axe(p, 'dark · v2 off notice');
      // 남의 작품이면 작품 목록으로 (이름 없이)
      await p.goto(entryUrl(otherWork), { waitUntil: 'networkidle' });
      expect(await p.getByTestId('media-entry-unavailable').getByRole('link', { name: 'Back to your works', exact: true }).getAttribute('href') === '/studio/projects', 'someone else’s work: back to my works');
      expect(!(await p.content()).includes(otherTitle), 'someone else’s work title shows');
      // intent 없는 옛 북마크는 지금처럼 옛 편집(이 작품은 3D 모델이 없어 그 안내)
      await p.goto(`${base}/studio/media/new?source=work&work=${work}`, { waitUntil: 'networkidle' });
      await p.getByText(`${workTitle} has no 3D model yet`).waitFor();
      expect(await p.getByTestId('media-entry-unavailable').count() === 0, 'the old address shows the new notice');
      await p.goto(entryUrl(work), { waitUntil: 'networkidle' });
      await p.getByTestId('media-entry-unavailable').getByRole('link', { name: 'Back to your work', exact: true }).click();
      await p.waitForURL(new RegExp(`/studio/projects/${work}\\?tab=showcase`));
      expect(counts() === start, `the v2-off notice made something: ${start} → ${counts()}`);
      expect(!a11y.length, `axe: ${a11y.join('; ')}`);
      await ctx.close();
      return;
    }

    // 0. 이 시나리오가 여는 화면을 먼저 데운다: 개발 서버(Vite)가 처음 여는 화면의 의존성을 다시 묶으면 페이지를 새로 고쳐, 기다리던 제목 · "Create project" 뒤 이동을 놓친다.
    //    두 바퀴 — 두 번째에는 다시 묶을 것이 없다 (편집기는 없는 프로젝트라 "못 연다" 화면). 만드는 것은 없다
    const warm = ['/studio/media/new', '/studio/media', '/studio/media/projects/00000000-0000-4000-8000-000000000000/edit', '/studio/media/projects/00000000-0000-4000-8000-000000000000/quick'];
    for (let round = 0; round < 2; round++) for (const path of warm) await p.goto(`${base}${path}`, { waitUntil: 'networkidle' });

    // 1. 작품에서 들어온 주소: Setup부터, Source는 그 작품 · 고른 사진 한 장(남의 사진 · 갤러리 밖 · 모르는 값은 버린다) · 비율 1:1. 열거나 새로고침해도 아무것도 생기지 않는다
    const media = [photos[1], 'junk', theirs, loose, photos[1]].join(',');
    await p.goto(entryUrl(work, `&media=${media}&back=https://example.com/&flow=v2`), { waitUntil: 'networkidle' });
    await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor({ timeout: 20000 });
    const src = p.getByTestId('media-entry-source'); await src.waitFor();
    expect((await src.innerText()).includes(`From ${workTitle} · Cover image`), `the source line: ${await src.innerText()}`);
    expect((await p.getByTestId('media-entry-photos').innerText()).trim() === '1 photo you picked', `chosen photos: ${await p.getByTestId('media-entry-photos').innerText()}`);
    expect(await p.getByRole('radio', { name: /1:1/ }).isChecked(), 'the cover starts at 1:1');
    expect(await p.getByLabel('Project name').inputValue() === workTitle, 'the name is the work’s');
    expect(!(await p.content()).includes('example.com'), 'a return address from the URL was used');
    expect(await p.getByTestId('media-entry-back').getAttribute('href') === `/studio/projects/${work}?tab=showcase`, 'the breadcrumb back to the work (server-made)');
    expect(await p.getByRole('link', { name: `Back to ${workTitle}` }).count() === 1, 'the breadcrumb back link is not named after the work');
    await p.reload({ waitUntil: 'networkidle' }); await src.waitFor();
    expect(counts() === start, `opening or reloading the address made something: ${start} → ${counts()}`);
    await axe(p, 'dark · new edit job from a work');

    // 2. 남의 작품 · 모르는 intent: 진입이 아니다 (Source 단계, 이름도 사진도 없다)
    await p.goto(entryUrl(otherWork, `&media=${theirs}`), { waitUntil: 'networkidle' });
    await h1(p).filter({ hasText: 'What do you want to start from?' }).waitFor();
    expect(await p.getByTestId('media-entry-source').count() === 0, 'someone else’s work opened as an entry');
    const html = await p.content(); expect(!html.includes(otherTitle) && !html.includes(theirs), 'someone else’s work or photo leaked');
    await p.goto(`${base}/studio/media/new?source=work&work=${work}&intent=poster`, { waitUntil: 'networkidle' });
    await h1(p).filter({ hasText: 'What do you want to start from?' }).waitFor();
    expect(counts() === start, 'the junk addresses made something');

    // 3. Create project → 고른 사진 하나만 · entry가 남고 · 한도는 쓰지 않는다
    await p.goto(entryUrl(work, `&media=${photos[1]},${loose}`), { waitUntil: 'networkidle' }); await src.waitFor();
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]+\/(edit|check|quick)/, { timeout: 30000 });
    const mp = /projects\/([0-9a-f-]+)\//.exec(p.url())[1];
    const assets = sqlRun(`select string_agg(media_id::text, ',') from media_project_assets where project_id = '${mp}' and kind <> 'model'`);
    expect(assets === photos[1], `the project has other photos: ${assets}`);
    const row = sqlRun(`select entry::text || ' ' || aspect || ' ' || template || ' ' || work_id from media_projects where id = '${mp}'`);
    expect(row === `{"intent": "cover", "origin": "showcase"} 1:1 detail_reveal ${work}`, `the project row: ${row}`);
    expect(counts().endsWith('/0'), `making the project spent the limit: ${counts()}`);

    // 4. 목록: 독립 작업 하나를 더 둔다 → Edit jobs 탭 · Standalone · Continue · Brands 보조 링크, ?work=로 그 작품 것만
    sqlRun(`insert into media_projects (owner_id, title, source_kind, aspect, template) values ('${a.id}', 'Loose reel ${RUN}', 'photos', '9:16', 'blank')`);
    await p.goto(`${base}/studio/media`, { waitUntil: 'networkidle' });
    const tabs = p.getByRole('navigation', { name: 'Media' });
    expect(await tabs.getByRole('link', { name: 'Edit jobs' }).getAttribute('aria-current') === 'page', 'Edit jobs is not the current tab');
    await tabs.getByRole('link', { name: 'Results' }).waitFor();
    expect(await tabs.getByRole('link', { name: 'Brand', exact: true }).count() === 0, 'Brand is still a tab');
    expect(await p.getByRole('link', { name: 'Brands' }).getAttribute('href') === '/studio/media/brands', 'the Brands link');
    const cards = p.locator('.lf-mpcard');
    const card = (title) => cards.filter({ hasText: title });
    await card(`Loose reel ${RUN}`).getByText('Standalone').waitFor();
    await card(workTitle).getByTestId('media-card-from').getByText(workTitle).waitFor();
    expect(/\/studio\/media\/projects\/[0-9a-f-]+\/(quick|edit)$/.test(await card(workTitle).getByRole('link', { name: `Continue editing ${workTitle}` }).getAttribute('href')), 'Continue goes to the editor');
    await axe(p, 'dark · Media Lab list');
    await p.getByTestId('media-work-filter').selectOption(work);
    await p.waitForURL(new RegExp(`work=${work}`));
    await p.getByTestId('media-work-chip').getByText(`Work: ${workTitle}`).waitFor();
    await cards.first().waitFor(); expect(await cards.count() === 1 && await card(workTitle).count() === 1, `the filter shows other projects: ${await cards.count()}`);
    await tabs.getByRole('link', { name: 'Results' }).click(); await p.waitForURL(/tab=exports/);
    expect(p.url().includes(`work=${work}`), 'the work filter was lost on Results');
    await p.getByTestId('media-work-chip').waitFor();
    await axe(p, 'dark · Results filtered by a work');
    await p.getByRole('button', { name: 'Clear work filter' }).click();
    await p.waitForURL((u) => !u.search.includes('work='));
    // 남의 작품 id로 거르면 무시 (이름 없음)
    await p.goto(`${base}/studio/media?work=${otherWork}`, { waitUntil: 'networkidle' });
    expect(await p.getByTestId('media-work-chip').count() === 0 && await cards.count() === 2, 'someone else’s work filtered my list');
    expect(!(await p.content()).includes(otherTitle), 'someone else’s work title shows in the list');

    // 5. 라이트
    const light = await b.newContext({ storageState: await ctx.storageState(), viewport: { width: 1440, height: 1000 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const q = ready(await light.newPage());
    await q.goto(entryUrl(work, `&media=${photos[2]}`), { waitUntil: 'networkidle' }); await q.getByTestId('media-entry-source').waitFor();
    await axe(q, 'light · new edit job from a work');
    await q.goto(`${base}/studio/media?work=${work}`, { waitUntil: 'networkidle' }); await q.getByTestId('media-work-chip').waitFor();
    await axe(q, 'light · Media Lab list filtered');
    await light.close();

    // 6. 휴대폰 390px: 가로 넘침 없음 · 새로 넣은 누르는 칸 44px
    const phone = await b.newContext({ storageState: await ctx.storageState(), viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(entryUrl(work, `&media=${photos[0]}`), { waitUntil: 'networkidle' }); await m.getByTestId('media-entry-source').waitFor(); await settle(m);
    await noSideways(m, 'phone · new edit job'); await small(m, 'phone · new edit job', /lf-mentry|Change|Back to /);
    await m.goto(`${base}/studio/media?work=${work}`, { waitUntil: 'networkidle' }); await m.getByTestId('media-work-chip').waitFor(); await settle(m);
    await noSideways(m, 'phone · Media Lab list'); await small(m, 'phone · Media Lab list', /ult-select__controlWork$|Continue editing|Clear work filter|Brands/);
    await axe(m, 'dark · phone list');
    await phone.close();

    expect(counts().startsWith('2/') && counts().endsWith('/0'), `unexpected projects or jobs: ${counts()}`);
    expect(!a11y.length, `axe: ${a11y.join('; ')}`);
    await ctx.close();
  },
};
