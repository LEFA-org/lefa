// Studio IA v2 S8 · 인수 테스트 9 · 10 (스펙 §9): 플래그 조합 · 구형 북마크 · 렌더 실패 · 한도 소진 · 권한 상실에서 막다른 링크나 남의 자료가 보이지 않고,
// 작업 URL을 열고 새로고침해도 프로젝트 · 내보내기 작업 · 결과 · 사용량이 늘지 않는다.
// 플래그 조합은 같은 시나리오를 환경만 바꿔 세 번 돌린다 (조합마다 다른 것을 확인한다):
//   둘 다 켬 (기본):                    pnpm -s e2e:isolated --only 167-ia-acceptance
//   Media 켬 · v2 끔:                   E2E_MEDIA_V2=0 pnpm -s e2e:isolated --only 167-ia-acceptance
//   Media 끔 (MEDIA_LAB=0):             E2E_MEDIA_LAB=0 pnpm -s e2e:isolated --only 167-ia-acceptance
// "막다른 링크" = 화면의 본문(main)에 있는 같은 출처 링크를 실제로 열어 "Page not found" · 오류 화면이 아닌 것. 이 시나리오만의 새 계정 둘(e2e-*@lefa.local — 끝나면 e2e:cleanup이 지운다)
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { deflateSync } from 'node:zlib';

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
import { waitUnpublished } from '../lib.mjs';

export default {
  name: 'Studio IA v2 S8 acceptance: flag combinations, old bookmarks, failed render, used-up limit and lost access leave no dead-end links or foreign titles, and reloading an entry address makes and spends nothing',
  tags: ['media', 'studio', 'ia', 'routes'],
  async run({ b, base, expect, ready }) {
    const lab = process.env.E2E_MEDIA_LAB !== '0';
    const v2 = lab && process.env.E2E_MEDIA_V2 !== '0';
    const mode = !lab ? 'media off' : v2 ? 'media + v2 on' : 'media on, v2 off';
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const stamp = Date.now();
    const perms = '{"viewModel":"everyone","viewParts":"everyone","sourceFile":"not_shared","allowDownloads":false,"allowComments":true,"allow3dComments":true,"license":"All rights reserved"}';
    const store = (key, data) => { const f = join(process.env.STORAGE_DIR ?? '.storage', key); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, data); };
    const account = (tag) => {
      const cookie = randomBytes(24).toString('base64url');
      const id = sqlRun(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-acc-${tag}-${stamp}@lefa.local', 'x', now()) returning id),
        pr as (insert into profiles (user_id, display_name, handle) select id, 'Acceptance ${tag}', 'e2e_ac${tag}_${stamp.toString(36)}' from u returning user_id),
        s as (insert into sessions (id, user_id, expires_at) select '${createHash('sha256').update(cookie).digest('hex')}', user_id, now() + interval '1 hour' from pr returning user_id)
        select user_id from s`);
      return { id, cookie };
    };
    const me = account('a'); const other = account('b');
    const mkWork = (owner, title, slug) => sqlRun(`insert into projects (owner_id, slug, title, status, visibility, kind, permissions, published_at) values ('${owner}', '${slug}', '${title}', 'published', 'public', 'showcase', '${perms}', now()) returning id`);
    const mkPhoto = (owner, n, color) => { const key = `media/e2e-acc-${RUN}-${n}.png`; const data = png(color); store(key, data); return sqlRun(`insert into media (owner_id, kind, storage_key, mime, bytes, width, height) values ('${owner}', 'image', '${key}', 'image/png', ${data.length}, 320, 240) returning id`); };
    const title = `Lighthouse Keeper ${RUN}`; const otherTitle = `Secret Windmill ${RUN}`; const otherJobTitle = `Windmill promo ${RUN}`;
    const work = mkWork(me.id, title, `e2e-acc-${RUN}`); const otherWork = mkWork(other.id, otherTitle, `e2e-acc-b-${RUN}`);
    const photos = [[214, 90, 49], [66, 133, 244], [76, 154, 82]].map((c, i) => mkPhoto(me.id, `a${i}`, c));
    photos.forEach((m, i) => sqlRun(`insert into project_media (project_id, media_id, position) values ('${work}', '${m}', ${i})`));
    sqlRun(`update projects set cover_media_id = '${photos[0]}', published_cover_media_id = '${photos[0]}' where id = '${work}'`);
    sqlRun(`insert into project_media_published (project_id, media_id, position) select project_id, media_id, position from project_media where project_id = '${work}'`);
    const theirs = mkPhoto(other.id, 'b0', [171, 71, 188]);
    sqlRun(`insert into project_media (project_id, media_id, position) values ('${otherWork}', '${theirs}', 0)`);
    sqlRun(`update projects set cover_media_id = '${theirs}' where id = '${otherWork}'`);
    const fake = '00000000-0000-4000-8000-000000000000';
    // 남의 Media Lab 작업 (작품에 이어진, 렌더 실패 기록이 있는 것)
    let otherMp = null; let otherJob = null;
    if (lab) {
      otherMp = sqlRun(`insert into media_projects (owner_id, title, aspect, duration_s, template, source_kind, work_id) values ('${other.id}', '${otherJobTitle}', '1:1', 10, 'blank', 'work', '${otherWork}') returning id`);
      otherJob = sqlRun(`insert into media_jobs (user_id, kind, format, aspect, token_hash, status, error, media_project_id, finished_at, settings) values ('${other.id}', 'image', 'png', '1:1', 'e2e-167-b-${RUN}', 'failed', 'Render failed', '${otherMp}', now(), '{"v2":{"quality":"1080p","fps":30,"frames":1,"seconds":0,"projectRevision":1,"frame":null}}') returning id`);
    }
    let cw = work; // 지금 세는 작품
    const counts = () => sqlRun(`select (select count(*) from media_projects where owner_id = '${me.id}') || '/' || (select count(*) from media_jobs where user_id = '${me.id}') || '/' || (select count(*) from media_outputs where owner_id = '${me.id}') || '/' || (select count(*) from media where owner_id = '${me.id}') || '/' || (select count(*) from project_media where project_id = '${cw}') || '/' || (select count(*) from entitlements where user_id = '${me.id}')`);

    const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 } });
    await ctx.addCookies([{ name: 'lefa_session', value: me.cookie, url: base }, { name: 'lefa_theme', value: 'dark', url: base }]);
    const p = ready(await ctx.newPage());
    const side = ready(await ctx.newPage());
    const requests = []; p.on('request', (r) => requests.push(r.url()));
    // 오류 화면: 404 · 화면을 못 불러옴 · 오류 경계의 제목 (실패한 작업의 "Something went wrong" 같은 본문 글은 오류 화면이 아니다)
    // 단, 우리가 만든 실패한 작업의 화면은 제목으로 "Something went wrong"을 말하는 정상 화면이다
    const failedIds = [];
    const errorOf = async (page) => (/Page not found|This page didn’t load/.exec(await page.locator('body').innerText())?.[0]
      ?? (!failedIds.some((id) => page.url().includes(id)) && ((await page.getByRole('heading', { name: /Something went wrong/ }).count()) || (await page.getByTestId('media-error').count())) ? 'error screen' : null));
    const open = async (page, path) => { await page.goto(`${base}${path}`, { waitUntil: 'networkidle' }); await page.locator('main, h1').first().waitFor({ timeout: 20000 }); };
    const leaks = async (page, label) => {
      const html = await page.content();
      for (const secret of [otherTitle, otherJobTitle, theirs, otherMp, otherJob].filter(Boolean)) expect(!html.includes(secret), `${label}: shows something of someone else’s (${secret})`);
    };
    /** 본문(main)의 같은 출처 링크와 Media Lab으로 들어가는 단추(Edit in Media Lab · Make a promo)를 실제로 열어 본다 — 404 · 오류 화면이거나 빈 화면이면 막다른 길 */
    const deadEnds = async (page, label) => {
      const here = new URL(page.url());
      const hrefs = await page.evaluate(() => [...new Set([...document.querySelectorAll('main a[href]')].map((a) => a.href))]);
      const todo = hrefs.map((h) => new URL(h)).filter((u) => u.origin === here.origin && !/^\/(api|files|media)\//.test(u.pathname) && u.pathname + u.search !== here.pathname + here.search).slice(0, 12);
      const landed = async (where) => {
        await side.locator('main, h1').first().waitFor({ timeout: 20000 }); // 요소가 없는 빈 화면은 통과시키지 않는다
        const err = await errorOf(side);
        expect(!err, `${label}: ${where} is a dead end (${err}): ${err ? (await side.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 260) : ''}`);
        await leaks(side, `${label} → ${where}`);
      };
      for (const u of todo) { await side.goto(u.toString(), { waitUntil: 'networkidle' }); await landed(`the link ${u.pathname}${u.search}`); }
      const names = await page.evaluate(() => [...new Set([...document.querySelectorAll('main button')].filter((b) => b.offsetParent).map((b) => (b.textContent ?? '').trim()).filter((t) => /^(Edit in Media Lab|Make a promo)$/.test(t)))]);
      for (const name of names) {
        await side.goto(page.url(), { waitUntil: 'networkidle' }); await side.locator('main').first().waitFor({ timeout: 20000 });
        await side.getByRole('button', { name, exact: true }).first().click();
        // 같은 사진의 작업이 있으면 이어서/새로 묻는다 — 새로 시작을 고른다 (열기만, 만들지 않는다)
        const ask = side.getByRole('button', { name: 'Start a new edit' });
        await Promise.race([side.waitForURL((x) => x.pathname === '/studio/media/new', { timeout: 20000 }), ask.waitFor({ timeout: 20000 })]);
        if (await ask.isVisible()) await ask.click();
        await side.waitForURL((x) => x.pathname === '/studio/media/new', { timeout: 20000 });
        await side.waitForLoadState('networkidle');
        await landed(`the “${name}” button`);
      }
    };
    // 막힌 직접 주소: Media 켬 · v2 끔은 늘 쓰던 404, Media 끔(MEDIA_LAB=0)은 "Media Lab is coming soon" 안내 + Studio로 돌아가기 (둘 다 내용 없이, 막다른 길 없이)
    const blocked = async (path, label) => {
      await open(p, path);
      const text = await p.locator('body').innerText();
      // 옛 /export · /quick 주소는 MEDIA_LAB=0에서도 늘 쓰던 404 (링크가 없는 옛 북마크 — 이 PR에서 바꾸지 않는다)
      const soon = /Media Lab is coming soon/.test(text) || (/\/(export|quick)$/.test(path) && /Page not found/.test(text));
      expect(lab ? /Page not found/.test(text) : soon, `${label}: ${path} should be ${lab ? 'a 404' : 'the coming-soon notice'} in this mode: ${text.replace(/\s+/g, ' ').slice(0, 160)}`);
      if (!lab && /Media Lab is coming soon/.test(text)) expect(await p.getByTestId('media-coming-soon').getByRole('link', { name: 'Back to Studio' }).getAttribute('href') === '/studio', `${label}: the coming-soon notice has no way back`);
      await leaks(p, label);
    };
    const showcase = `/studio/projects/${work}?tab=showcase`;
    const start = counts();

    // 모드 공통: 일반 작품 흐름은 플래그와 상관없이 그대로 (스펙 §8.2) — 사진 고르기 · 대표 지정은 편집 쪽에만 쓴다
    await open(p, showcase);
    const row = (id) => p.locator(`.lf-sc__row[data-id="${id}"]`);
    await row(photos[1]).locator('.lf-sc__pick').click();
    if (!v2) {
      expect(await p.getByRole('button', { name: 'Edit in Media Lab' }).count() === 0, `${mode}: Edit in Media Lab shows`);
      expect(await p.getByTestId('work-media-jobs').count() === 0, `${mode}: the edit jobs card shows`);
    }
    await p.getByRole('button', { name: 'Set as cover' }).click();
    await waitUnpublished(p);
    expect(sqlRun(`select cover_media_id || ' ' || published_cover_media_id from projects where id = '${work}'`) === `${photos[1]} ${photos[0]}`, `${mode}: the cover change reached the public side or didn’t save`);
    await open(p, `/studio/projects/${work}?tab=publish`);
    if (!v2) expect(await p.getByRole('button', { name: 'Make a promo' }).count() === 0, `${mode}: Make a promo shows`);
    expect(await p.locator('.lf-se__headtools, .lf-wk__head').getByRole('link', { name: 'Make a video' }).count() === 0, `${mode}: the work header still has “Make a video”`);
    if (!lab) {
      // MEDIA_LAB=0: 사이드바에 Media Lab 링크가 없고, 작품 화면은 미디어 로더를 부르지 않는다
      expect(await p.locator('.lf-studio__nav').getByRole('link', { name: 'Media Lab' }).count() === 0, 'media off: the sidebar links to Media Lab');
      expect(!requests.some((u) => /\/api\/load\/studio-media/.test(u)), `media off: the work editor read Media Lab data (${requests.filter((u) => /studio-media/.test(u)).join(', ')})`);
    }
    await deadEnds(p, `${mode} · work publish tab`);

    if (!lab) {
      // 직접 주소: 기존 서버 차단 정책 그대로 — "coming soon" 안내 (MEDIA_LAB=0)
      for (const path of ['/studio/media', '/studio/media/new', `/studio/media/new?source=work&work=${work}&intent=cover&origin=showcase`, `/studio/media/new?work=${work}`, `/studio/media?work=${work}`, `/studio/media/projects/${fake}`, `/studio/media/projects/${fake}/export`, `/studio/media/projects/${fake}/quick`]) await blocked(path, 'media off');
      await deadEnds(p, 'media off · 404');
      expect(counts() === start, `media off: opening addresses changed the account: ${start} → ${counts()}`);
      await ctx.close(); return;
    }

    if (!v2) {
      // Media 켬 · v2 끔: v2 전용 경로는 기존 404, 명시적 v2 진입은 지원 불가 안내 + 작품 복귀, 옛 북마크는 옛 편집기
      for (const path of [`/studio/media/projects/${fake}`, `/studio/media/projects/${fake}/edit`, `/studio/media/projects/${fake}/export`, `/studio/media/projects/${fake}/quick`]) await blocked(path, 'v2 off');
      const intentUrl = `/studio/media/new?source=work&work=${work}&intent=cover&origin=showcase&media=${photos[1]}`;
      await open(p, intentUrl);
      const note = p.getByTestId('media-entry-unavailable'); await note.waitFor();
      expect(await note.getByRole('link', { name: 'Back to your work', exact: true }).getAttribute('href') === `/studio/projects/${work}?tab=showcase`, 'v2 off: the notice has no way back to the work');
      await deadEnds(p, 'v2 off · notice');
      await open(p, `/studio/media/new?work=${work}`); // 옛 북마크 — flow · intent 없음
      expect(!(await errorOf(p)), 'v2 off: an old bookmark (?work=) is a dead end');
      await deadEnds(p, 'v2 off · old bookmark');
      await open(p, `/studio/media/new`); await deadEnds(p, 'v2 off · /studio/media/new');
      await open(p, '/studio/media'); await deadEnds(p, 'v2 off · /studio/media');
      await open(p, `/studio/media/new?source=work&work=${otherWork}&intent=cover&origin=showcase&media=${theirs}`); await leaks(p, 'v2 off · someone else’s work');
      expect(counts() === start, `v2 off: opening addresses changed the account: ${start} → ${counts()}`);
      await ctx.close(); return;
    }

    // ── Media와 v2 켬 ──
    // 0. 개발 서버(Vite)가 처음 여는 화면의 의존성을 다시 묶으면 페이지를 새로 고친다 — 이 시나리오가 여는 화면을 두 바퀴 먼저 연다 (만드는 것은 없다)
    for (let round = 0; round < 2; round++) for (const path of ['/studio/media/new', '/studio/media', `/studio/media/projects/${fake}/edit`, `/studio/media/projects/${fake}/exports/${fake}`]) await p.goto(`${base}${path}`, { waitUntil: 'networkidle' });
    const before = counts();

    // 1. 구형 북마크: flow · intent 없는 주소는 지금처럼 열리고, 막다른 길이 없고, 만들어지는 것이 없다
    for (const path of [`/studio/media/new?work=${work}`, `/studio/media/new?source=work&work=${work}`, '/studio/media/new', '/studio/media', `/studio/media?work=${work}`, `/studio/media/projects/${fake}/export`, `/studio/media/projects/${fake}/quick`]) {
      await p.goto(`${base}${path}`, { waitUntil: 'networkidle' }); await p.locator('main, h1').first().waitFor({ timeout: 20000 });
      await leaks(p, `old bookmark ${path}`); await deadEnds(p, `old bookmark ${path}`);
    }
    expect(counts() === before, `old bookmarks made or spent something: ${before} → ${counts()}`);

    // 2. 작품에서 들어와 프로젝트를 만든다 (이 버튼만이 만든다). 옛 /export · /quick 주소는 편집기로 간다
    const entryUrl = `${base}/studio/media/new?source=work&work=${work}&intent=cover&origin=showcase&media=${photos[1]}`;
    await p.goto(entryUrl, { waitUntil: 'networkidle' });
    await p.getByTestId('media-entry-source').waitFor({ timeout: 20000 });
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/(edit|check|quick)/, { timeout: 30000 });
    const mp = /projects\/([0-9a-f-]{36})\//.exec(p.url())[1];
    for (const [old, to] of [['export', /\/edit\?.*export=1/], ['quick', /\/edit(\?|$)/]]) {
      await p.goto(`${base}/studio/media/projects/${mp}/${old}`); await p.waitForURL((u) => to.test(u.pathname + u.search), { timeout: 20000 });
      expect(!(await errorOf(p)), `old /${old} address ends on an error`);
    }

    // 3. 렌더 실패: 실패한 작업의 결과 화면은 적용을 내놓지 않고, 작품 · 프로젝트로 돌아가는 길이 있다
    const failed = sqlRun(`insert into media_jobs (user_id, kind, format, aspect, token_hash, status, error, media_project_id, finished_at, settings) values ('${me.id}', 'image', 'png', '1:1', 'e2e-167-a-${RUN}', 'failed', 'Render failed', '${mp}', now(), '{"v2":{"quality":"1080p","fps":30,"frames":1,"seconds":0,"projectRevision":1,"frame":null}}') returning id`);
    failedIds.push(failed);
    await p.goto(`${base}/studio/media/projects/${mp}/exports/${failed}`, { waitUntil: 'networkidle' }); await p.locator('main, h1').first().waitFor({ timeout: 20000 });
    // 실패한 작업 화면은 "Failed · Something went wrong"이라고 말하는 정상 화면이다 — 404 · 화면 오류가 아닌지만 본다
    { const txt = await p.locator('body').innerText(); expect(/Failed/.test(txt) && !/Page not found|This page didn’t load/.test(txt), `the failed render page is an error page: ${txt.replace(/\s+/g, ' ').slice(0, 300)}`); }
    expect(await p.getByTestId('apply-panel').count() === 0, 'a failed render offers to apply');
    expect(await p.getByTestId('job-back-work').getAttribute('href') === `/studio/projects/${work}?tab=showcase&from=media&mp=${mp}`, 'the failed render page has no way back to the work');
    await deadEnds(p, 'failed render');
    await p.goto(`${base}/studio/projects/${work}?tab=showcase&from=media&mp=${mp}`, { waitUntil: 'networkidle' }); await p.getByTestId('work-media-jobs').waitFor();
    await deadEnds(p, 'work page after a failed render');

    // 4. 한도 소진: 이번 달 이미지를 다 만든 계정 — 목록은 알리고, 이미 있는 것 · 작품으로 가는 길은 그대로
    const used = sqlRun(`with i as (insert into media_jobs (user_id, kind, format, aspect, token_hash, status, finished_at) select '${me.id}', 'image', 'png', '1:1', 'e2e-167-q-${RUN}-' || g, 'ready', now() from generate_series(1, 200) g returning 1) select count(*) from i`);
    expect(used === '200', 'the limit fixture was not made');
    await p.goto(`${base}/studio/media`, { waitUntil: 'networkidle' });
    // v2 목록은 한 달 사용량 칸에 "Images this month 200 of 20"처럼 보인다 (알림 띠는 옛 목록의 것)
    await p.getByText(/Images this month/).first().waitFor({ timeout: 20000 });
    const meter = /Images this month\s+(\d+) of (\d+)/.exec(await p.locator('main').innerText());
    expect(!!meter && Number(meter[1]) >= Number(meter[2]), `the list doesn’t show the image limit as used up: ${meter?.[0]}`);
    await deadEnds(p, 'used-up limit · /studio/media');
    await p.goto(entryUrl, { waitUntil: 'networkidle' }); await p.getByTestId('media-entry-source').waitFor({ timeout: 20000 }); // 열기만 하는 화면은 한도에 막히지 않는다
    expect(!(await errorOf(p)), 'the entry address is an error page when the limit is used up');
    const afterQuota = counts();
    sqlRun(`delete from media_jobs where user_id = '${me.id}' and token_hash like 'e2e-167-q-${RUN}-%'`);

    // 5. 권한 상실: 남의 작품 · 프로젝트 · 결과 · 사진은 이름도 내용도 보이지 않고 막다른 길 없이 내 화면으로 돌아온다
    for (const path of [`/studio/projects/${otherWork}`, `/studio/media/projects/${otherMp}`, `/studio/media/projects/${otherMp}/edit`, `/studio/media/projects/${otherMp}/export`, `/studio/media/projects/${otherMp}/quick`, `/studio/media/projects/${otherMp}/exports`, `/studio/media/projects/${otherMp}/exports/${otherJob}`, `/studio/media/projects/${mp}/exports/${otherJob}`,
      `/studio/media/new?source=work&work=${otherWork}&intent=cover&origin=showcase&media=${theirs}`, `/studio/media/new?work=${otherWork}`, `/studio/media?work=${otherWork}`]) {
      await p.goto(`${base}${path}`, { waitUntil: 'networkidle' }); await p.locator('main, h1, body').first().waitFor({ timeout: 20000 });
      await leaks(p, `someone else’s ${path}`);
      await deadEnds(p, `someone else’s ${path}`);
    }
    // 내 프로젝트가 이어진 작품이 없어지면(작품 삭제) 프로젝트는 독립 작업으로 남고, 지워진 작품으로 가는 링크가 없다
    sqlRun(`delete from projects where id = '${work}'`);
    for (const path of [`/studio/media/projects/${mp}`, `/studio/media/projects/${mp}/exports/${failed}`, `/studio/media?work=${work}`, `/studio/media/new?work=${work}`, `/studio/media/new?source=work&work=${work}&intent=cover&origin=showcase`]) {
      await p.goto(`${base}${path}`, { waitUntil: 'networkidle' }); await p.locator('main, h1, body').first().waitFor({ timeout: 20000 });
      if (path.startsWith('/studio/media/projects/')) expect(await p.locator(`a[href*="${work}"]`).count() === 0, `${path} still links to the deleted work`);
      await deadEnds(p, `after the work is gone ${path}`);
    }

    // 6. 새로고침: 진입 주소는 열기 · 새로고침 · 뒤로/앞으로만으로 아무것도 만들거나 쓰지 않는다
    const work2 = mkWork(me.id, `${title} two`, `e2e-acc-2-${RUN}`);
    const photo2 = mkPhoto(me.id, 'c0', [244, 180, 0]); sqlRun(`insert into project_media (project_id, media_id, position) values ('${work2}', '${photo2}', 0)`);
    const url2 = `${base}/studio/media/new?source=work&work=${work2}&intent=cover&origin=showcase&media=${photo2}`;
    cw = work2;
    const quiet = counts();
    await p.goto(url2, { waitUntil: 'networkidle' }); await p.getByTestId('media-entry-source').waitFor({ timeout: 20000 });
    for (let i = 0; i < 3; i++) { await p.reload({ waitUntil: 'networkidle' }); await p.getByTestId('media-entry-source').waitFor({ timeout: 20000 }); }
    await p.goto(`${base}/studio/media`, { waitUntil: 'networkidle' }); await p.goBack({ waitUntil: 'networkidle' }); await p.getByTestId('media-entry-source').waitFor({ timeout: 20000 });
    await p.goForward({ waitUntil: 'networkidle' }); await p.goBack({ waitUntil: 'networkidle' }); await p.reload({ waitUntil: 'networkidle' });
    expect(counts() === quiet, `reloading the entry address made or spent something: ${quiet} → ${counts()} (after the used-up check it was ${afterQuota})`);

    // 7. 독립 작업 (인수 테스트 7): 작품 없이 만들어 둔 작업을 나중에 연결해도 작품이 새로 생기거나 바뀌지 않는다
    const worksBefore = sqlRun(`select count(*) || ' ' || coalesce(string_agg(id::text || status, ',' order by id), '') from projects where owner_id = '${me.id}'`);
    const solo = sqlRun(`insert into media_projects (owner_id, title, aspect, duration_s, template, source_kind) values ('${me.id}', 'Standalone ${RUN}', '1:1', 10, 'blank', 'upload') returning id`);
    await p.goto(`${base}/studio/media/projects/${solo}`, { waitUntil: 'networkidle' });
    await p.getByRole('button', { name: 'Link to a work' }).click();
    await p.getByText('Work linked').first().waitFor({ timeout: 10000 });
    expect(sqlRun(`select work_id from media_projects where id = '${solo}'`) === work2, 'the standalone job was not linked to the chosen work');
    expect(sqlRun(`select count(*) || ' ' || coalesce(string_agg(id::text || status, ',' order by id), '') from projects where owner_id = '${me.id}'`) === worksBefore, 'linking a standalone job created or changed a work');

    await ctx.close();
  },
};
