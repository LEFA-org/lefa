// Studio IA v2 S7 · Media Lab 왕복 (D22 C1 ~ C5 · A6): 작품(공개)의 사진·3D 탭에서 사진 하나를 골라 "Edit in Media Lab" → 새 작업 Setup에 그 사진이 이미 골라져 있다(다시 올리지 않는다) →
// 취소(뒤로 가기)하면 탭 · 고른 사진이 돌아오고 작품은 그대로 → 다시 들어가 Create project → 편집기 위 막대 "← 작품 이름" → 스틸 PNG를 만든다 → 결과 화면에서 저장 전에는 Apply가 꺼져 있다 →
// Save to my account → Add to gallery → 다시 적용해도 사진은 하나 → Use as cover = 맨 앞 + 표지(공개본은 그대로, Publish changes 안내) → Open in Showcase가 결과를 고른다 →
// 편집 작업 줄 · 이어서/새로 대화상자 → Continue editing → ← 작품이 고른 자료를 되살린다. axe(다크 · 라이트, 애니메이션이 끝난 뒤) · 키보드(라디오 ←/→) · 휴대폰 390px(가로 넘침 없음 · 44px).
// E2E_MEDIA_V2=0으로 돌리면: 작품 화면에 Edit in Media Lab · 편집 작업 줄 · Make a promo가 없고 사진 · 표지는 그대로 동작한다.
// 이 시나리오만의 새 계정(e2e-*@lefa.local — 끝나면 e2e:cleanup이 지운다) · 이 파일이 그리는 PNG로 돈다
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { AxeBuilder } from '@axe-core/playwright';
import { findSmallTargets } from '../lib.mjs';
import { openExport, startExport } from '../export-panel.mjs';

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
  name: 'Studio IA v2 S7: Media Lab round trip (edit from a work with the photo picked, cancel restores, back to the work, save, apply twice = one photo, cover first, public side untouched), v2-off, phone',
  tags: ['media', 'studio', 'a11y', 'mobile', 'ia'],
  async run({ b, base, expect, ready }) {
    const v2 = process.env.E2E_MEDIA_V2 !== '0';
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const stamp = Date.now();
    const perms = '{"viewModel":"everyone","viewParts":"everyone","sourceFile":"not_shared","allowDownloads":false,"allowComments":true,"allow3dComments":true,"license":"All rights reserved"}';
    const store = (key, data) => { const f = join(process.env.STORAGE_DIR ?? '.storage', key); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, data); };
    const cookie = randomBytes(24).toString('base64url');
    const me = sqlRun(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-trip-${stamp}@lefa.local', 'x', now()) returning id),
      pr as (insert into profiles (user_id, display_name, handle) select id, 'Round Trip', 'e2e_trip_${stamp.toString(36)}' from u returning user_id),
      s as (insert into sessions (id, user_id, expires_at) select '${createHash('sha256').update(cookie).digest('hex')}', user_id, now() + interval '1 hour' from pr returning user_id)
      select user_id from s`);
    const title = `Steam Elephant ${RUN}`;
    const work = sqlRun(`insert into projects (owner_id, slug, title, status, visibility, kind, permissions, published_at) values ('${me}', 'e2e-trip-${RUN}', '${title}', 'published', 'public', 'showcase', '${perms}', now()) returning id`);
    const photos = [[214, 90, 49], [66, 133, 244], [76, 154, 82]].map((c, i) => {
      const key = `media/e2e-trip-${RUN}-${i}.png`; const data = png(c); store(key, data);
      return sqlRun(`insert into media (owner_id, kind, storage_key, mime, bytes, width, height) values ('${me}', 'image', '${key}', 'image/png', ${data.length}, 320, 240) returning id`);
    });
    photos.forEach((m, i) => sqlRun(`insert into project_media (project_id, media_id, position) values ('${work}', '${m}', ${i})`));
    sqlRun(`update projects set cover_media_id = '${photos[0]}', published_cover_media_id = '${photos[0]}' where id = '${work}'`);
    sqlRun(`insert into project_media_published (project_id, media_id, position) select project_id, media_id, position from project_media where project_id = '${work}'`);
    const gallery = () => sqlRun(`select string_agg(media_id::text, ',' order by position) from project_media where project_id = '${work}'`);
    const published = () => sqlRun(`select string_agg(media_id::text, ',' order by position) || ' ' || (select published_cover_media_id from projects where id = '${work}') from project_media_published where project_id = '${work}'`);
    const before = { gallery: gallery(), published: published() };

    const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 } });
    await ctx.addCookies([{ name: 'lefa_session', value: cookie, url: base }, { name: 'lefa_theme', value: 'dark', url: base }]);
    const p = ready(await ctx.newPage());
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
    const showcase = `${base}/studio/projects/${work}?tab=showcase`;
    const row = (page, id) => page.locator(`.lf-sc__row[data-id="${id}"]`);
    const selected = (page) => page.evaluate(() => document.querySelector('.lf-sc__row[data-selected]')?.getAttribute('data-id') ?? null);

    if (!v2) {
      // Media Lab v2가 꺼져 있으면 작품 화면은 미디어에 기대지 않는다: 버튼 · 줄이 없고 사진 고르기 · 표지는 그대로
      await p.goto(showcase, { waitUntil: 'networkidle' });
      await row(p, photos[1]).locator('.lf-sc__pick').click();
      expect(await p.getByRole('button', { name: 'Edit in Media Lab' }).count() === 0, 'Edit in Media Lab shows with v2 off');
      expect(await p.getByTestId('work-media-jobs').count() === 0, 'the edit jobs card shows with v2 off');
      await p.getByRole('button', { name: 'Set as cover' }).click();
      await p.getByText('Changes not published yet').waitFor();
      await p.goto(`${base}/studio/projects/${work}?tab=publish`, { waitUntil: 'networkidle' });
      expect(await p.getByRole('button', { name: 'Make a promo' }).count() === 0, 'Make a promo shows with v2 off');
      expect(!a11y.length, `axe: ${a11y.join('; ')}`);
      await ctx.close();
      return;
    }

    // 0. 개발 서버(Vite)가 처음 여는 화면의 의존성을 다시 묶으면 페이지를 새로 고친다 — 이 시나리오가 여는 화면을 두 바퀴 먼저 연다 (만드는 것은 없다)
    const fake = '00000000-0000-4000-8000-000000000000';
    for (let round = 0; round < 2; round++) for (const path of [`/studio/projects/${work}?tab=showcase`, '/studio/media/new', `/studio/media/projects/${fake}/edit`, `/studio/media/projects/${fake}/exports/${fake}`]) await p.goto(`${base}${path}`, { waitUntil: 'networkidle' });

    // 0b. 링크 줄이 틀려 저장이 막히면 미디어 랩을 열지 않는다: 그 줄로 옮겨 가고 "열지 않았어요" 안내 → 버리면 그대로
    await p.goto(`${base}/studio/projects/${work}?tab=links`, { waitUntil: 'networkidle' });
    await p.getByRole('button', { name: 'Add a link' }).click();
    await p.locator('#se-panel-links input[data-link-url]').first().fill('not a link');
    await p.getByRole('tab', { name: 'Photos', exact: true }).click();
    await row(p, photos[1]).locator('.lf-sc__pick').click();
    await p.getByTestId('sc-media-lab').click();
    await p.getByTestId('media-leave-failed').waitFor();
    await p.waitForURL(/tab=links/, { timeout: 5000 }).catch(() => {});
    expect(new URL(p.url()).pathname === `/studio/projects/${work}` && new URL(p.url()).searchParams.get('tab') === 'links', `a bad link row still left the page: ${p.url()}`);
    await p.getByTestId('media-leave-failed').getByRole('button', { name: 'Stay here' }).click();
    await p.getByRole('button', { name: 'Discard', exact: true }).click();
    expect(await p.getByTestId('media-leave-failed').count() === 0 && sqlRun(`select count(*) from media_projects where owner_id = '${me}'`) === '0', 'the blocked try left something behind');

    // 1. 사진 2를 고르고 조금 내린 뒤 Edit in Media Lab → Setup에 그 사진 한 장 (다시 올리지 않는다) · 돌아올 자리가 남는다
    await p.goto(showcase, { waitUntil: 'networkidle' });
    expect(await p.getByTestId('work-media-jobs').count() === 0, 'the edit jobs card shows with no jobs');
    await row(p, photos[1]).locator('.lf-sc__pick').click();
    const y = await p.evaluate(() => { scrollTo({ top: 120 }); return Math.round(scrollY); }); // 짧은 화면이면 0일 수 있다
    const files = sqlRun(`select count(*) from media where owner_id = '${me}'`);
    await p.getByTestId('sc-media-lab').click();
    await p.waitForURL(/\/studio\/media\/new\?/);
    expect(new URL(p.url()).searchParams.get('media') === photos[1] && new URL(p.url()).searchParams.get('intent') === 'gallery', `entry address: ${p.url()}`);
    await p.getByTestId('media-entry-source').waitFor({ timeout: 20000 });
    expect((await p.getByTestId('media-entry-photos').innerText()).trim() === '1 photo you picked', `picked: ${await p.getByTestId('media-entry-photos').innerText()}`);
    const saved = await p.evaluate((w) => JSON.parse(sessionStorage.getItem(`lefa:work-return:${w}`) ?? 'null'), work);
    expect(saved?.tab === 'showcase' && saved?.sel === photos[1] && saved?.y === y, `return state: ${JSON.stringify(saved)}`);

    // 2. 취소(뒤로 가기): 탭 · 고른 사진이 돌아오고, 작품도 사진도 그대로
    await p.goBack({ waitUntil: 'networkidle' });
    await p.waitForURL(/tab=showcase/);
    await p.waitForFunction((id) => document.querySelector('.lf-sc__row[data-selected]')?.getAttribute('data-id') === id, photos[1], { timeout: 10000 });
    expect(gallery() === before.gallery && sqlRun(`select count(*) from media where owner_id = '${me}'`) === files, 'cancelling changed the work or uploaded something');
    expect(await p.evaluate((w) => sessionStorage.getItem(`lefa:work-return:${w}`), work) === null, 'the return state is kept after restoring');

    // 3. 다시 들어가 Create project → 편집기 위 막대 ← 작품 이름 (들어온 탭 + 이 작업)
    await row(p, photos[1]).locator('.lf-sc__pick').click();
    await p.getByTestId('sc-media-lab').click();
    await p.getByTestId('media-entry-source').waitFor({ timeout: 20000 });
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]+\/(edit|check|quick)/, { timeout: 30000 });
    const mp = /projects\/([0-9a-f-]+)\//.exec(p.url())[1];
    expect(sqlRun(`select string_agg(media_id::text, ',') from media_project_assets where project_id = '${mp}' and kind <> 'model'`) === photos[1], 'the job has other photos');
    await p.goto(`${base}/studio/media/projects/${mp}/edit`, { waitUntil: 'networkidle' });
    const back = p.getByTestId('editor-back'); await back.waitFor({ timeout: 30000 });
    expect((await back.innerText()).trim() === title && (await back.getAttribute('aria-label')) === `Back to ${title}`, `editor back: ${await back.innerText()} / ${await back.getAttribute('aria-label')}`);
    expect(await back.getAttribute('href') === `/studio/projects/${work}?tab=showcase&from=media&mp=${mp}`, `editor back href: ${await back.getAttribute('href')}`);
    expect(gallery() === before.gallery, 'opening the editor changed the gallery');

    // 4. 스틸 PNG → 패널의 "Use it in …" → 결과 화면. 저장 전에는 Apply가 꺼져 있다
    await openExport(p, base, `/studio/media/projects/${mp}`);
    // 갤러리 진입은 이미지 프로젝트(이미지 모드)라 종류 고르기가 없고 Still image만 — 영상 프로젝트일 때만 고른다
    if (await p.getByRole('radio', { name: 'Still image' }).count()) await p.getByRole('radio', { name: 'Still image' }).click(); else await p.getByTestId('export-image-only').waitFor();
    await p.getByRole('radio', { name: 'PNG' }).click();
    const job = await startExport(p);
    await p.getByTestId('export-panel').getByTestId('export-status').getByText('Ready').waitFor({ timeout: 300000 });
    await p.getByTestId('apply-open-page').click();
    await p.waitForURL(new RegExp(`/exports/${job}`));
    const panel = p.getByTestId('apply-panel'); await panel.waitFor({ timeout: 30000 });
    await panel.getByRole('heading', { name: `Use it in ${title}` }).waitFor();
    expect(await p.getByTestId('apply-run').isDisabled(), 'Apply is on before the result is saved');
    expect(await p.getByTestId('output-save').count() === 0, 'two Save buttons on the result page');
    expect(await p.getByTestId('job-back-work').getAttribute('href') === `/studio/projects/${work}?tab=showcase&from=media&mp=${mp}`, 'the result page back link');
    await axe(p, 'dark · result not saved');
    await p.getByTestId('apply-save').click();
    await p.getByTestId('apply-saved').waitFor({ timeout: 30000 });

    // 5. Add to gallery (라디오는 키보드로 고른다) → 사진 하나 → 다시 적용해도 하나
    expect(await panel.getByRole('radio', { name: /Add to gallery/ }).isChecked(), 'intent=gallery should start on Add to gallery');
    await panel.getByRole('radio', { name: /Add to gallery/ }).focus();
    await p.keyboard.press('ArrowLeft');
    expect(await panel.getByRole('radio', { name: /Use as cover/ }).isChecked(), 'arrow keys don’t move between the choices');
    await p.keyboard.press('ArrowRight');
    await p.getByTestId('apply-run').click();
    await p.getByTestId('apply-done').waitFor({ timeout: 15000 });
    const added = gallery().split(',');
    expect(added.length === 4 && added.slice(0, 3).join(',') === before.gallery, `gallery after Add: ${added}`);
    const result = added[3];
    await p.reload({ waitUntil: 'networkidle' }); await p.getByTestId('apply-done').waitFor({ timeout: 30000 });
    expect(await p.getByRole('button', { name: 'Added to gallery' }).isDisabled(), 'Added to gallery should be off');
    const twice = await p.evaluate(async ([o, w]) => {
      const call = () => fetch('/api/rpc/media-outputs/applyOutput', { method: 'POST', headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' }, body: JSON.stringify({ json: [o, w, 'gallery'] }) }).then((r) => r.status);
      return Promise.all([call(), call()]);
    }, [sqlRun(`select id from media_outputs where job_id = '${job}'`), work]);
    expect(twice.every((s) => s === 200), `applying again answered ${twice}`);
    expect(gallery().split(',').length === 4, `applying twice added another photo: ${gallery()}`);
    await p.getByText('This work is public. Visitors see the change after you press Publish changes on the work.').waitFor();

    // 6. Use as cover = 맨 앞 + 표지. 공개본은 그대로
    await panel.getByText('Use as cover').click();
    await panel.getByText('After you apply').waitFor();
    await p.getByTestId('apply-run').click();
    await panel.getByText(`This is the cover of ${title}`).waitFor({ timeout: 15000 });
    expect(gallery() === [result, ...before.gallery.split(',')].join(','), `gallery after Use as cover: ${gallery()}`);
    expect(sqlRun(`select cover_media_id from projects where id = '${work}'`) === result, 'the result is not the cover');
    expect(published() === before.published, `the public side changed: ${published()}`);
    expect(sqlRun(`select count(*) from media where owner_id = '${me}' and output_id is not null`) === '1', 'one result made more than one photo');
    await axe(p, 'dark · result applied');
    await ctx.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]); await p.reload({ waitUntil: 'networkidle' }); await panel.waitFor();
    await axe(p, 'light · result applied');
    await ctx.addCookies([{ name: 'lefa_theme', value: 'dark', url: base }]);

    // 7. Open in Showcase → 결과를 고른 채로 · 편집 작업 줄(이 작업 표시) · 공개 대기 변경
    await p.getByTestId('apply-open').click();
    await p.waitForURL(new RegExp(`/studio/projects/${work}\\?tab=showcase&from=media&mp=${mp}&item=${result}`));
    await p.waitForFunction((id) => document.querySelector('.lf-sc__row[data-selected]')?.getAttribute('data-id') === id, result, { timeout: 10000 });
    const jobs = p.getByTestId('work-media-jobs'); await jobs.waitFor();
    expect(await jobs.locator('.lf-wjobs__row[data-current]').count() === 1, 'the job we came back from isn’t marked');
    await p.getByText('Changes not published yet').waitFor();
    await axe(p, 'dark · showcase with edit jobs');

    // 8. 그 작업이 담은 사진(사진 2)으로 다시 Edit in Media Lab → 이어서/새로 대화상자 → Continue editing → ← 작품이 고른 사진을 되살린다
    await row(p, photos[1]).locator('.lf-sc__pick').click();
    await p.getByTestId('sc-media-lab').click();
    const dlg = p.getByRole('dialog'); await dlg.waitFor();
    await dlg.getByRole('heading', { name: 'Photo 3 already has an edit job' }).waitFor(); // 표지로 쓴 결과가 1번이라 사진 2는 이제 3번
    await settle(p); await axe(p, 'dark · continue or new');
    await dlg.getByRole('button', { name: 'Continue editing' }).click();
    await p.waitForURL(new RegExp(`/studio/media/projects/${mp}/edit`));
    await p.getByTestId('editor-back').click();
    await p.waitForURL(new RegExp(`/studio/projects/${work}\\?tab=showcase&from=media&mp=${mp}`));
    await p.waitForFunction((id) => document.querySelector('.lf-sc__row[data-selected]')?.getAttribute('data-id') === id, photos[1], { timeout: 10000 });
    expect(await selected(p) === photos[1], 'going back from the editor lost the selection');
    // 다른 사진(작업이 없는 사진)은 묻지 않고 새 작업으로 간다
    await row(p, photos[2]).locator('.lf-sc__pick').click();
    await p.getByTestId('sc-media-lab').click();
    await p.waitForURL(/\/studio\/media\/new\?/);
    expect(new URL(p.url()).searchParams.get('media') === photos[2], `entry for another photo: ${p.url()}`);
    expect(sqlRun(`select count(*) from media_projects where owner_id = '${me}'`) === '1', 'continuing made another edit job');

    // 9. 결과를 지울 때: 작품에 쓰인 수를 알리고, 작품의 사진은 그대로
    await p.goto(`${base}/studio/media/projects/${mp}/exports/${job}`, { waitUntil: 'networkidle' });
    await p.getByTestId('output-used').filter({ hasText: 'Used in 1 work' }).waitFor({ timeout: 30000 });
    await p.getByTestId('output-delete').click();
    await p.getByRole('dialog').getByText('They keep their own copy').waitFor();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await p.getByText('Deleted from your account').first().waitFor({ timeout: 10000 });
    expect(gallery().split(',')[0] === result, 'deleting the saved copy took the photo off the work');

    // 9b. 홍보물(intent=promo)에서 온 작업: 결과 화면은 고른 것 없이 열린다 — 저장해도 Apply는 꺼져 있고, 직접 고르면 켜진다 (스펙 §5.1-5). 적용하지는 않는다
    const galleryNow = gallery();
    await p.goto(`${base}/studio/media/new?source=work&work=${work}&intent=promo&origin=showcase&media=${photos[2]}`, { waitUntil: 'networkidle' });
    await p.getByTestId('media-entry-source').waitFor({ timeout: 20000 });
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]+\/(edit|check|quick)/, { timeout: 30000 });
    const mpPromo = /projects\/([0-9a-f-]+)\//.exec(p.url())[1];
    await openExport(p, base, `/studio/media/projects/${mpPromo}`);
    await p.getByRole('radio', { name: 'Still image' }).click();
    await p.getByRole('radio', { name: 'PNG' }).click();
    const promoJob = await startExport(p);
    await p.getByTestId('export-panel').getByTestId('export-status').getByText('Ready').waitFor({ timeout: 300000 });
    await p.getByTestId('apply-open-page').click();
    await p.waitForURL(new RegExp(`/exports/${promoJob}`));
    const promoPanel = p.getByTestId('apply-panel'); await promoPanel.waitFor({ timeout: 30000 });
    await p.getByTestId('apply-save').click(); await p.getByTestId('apply-saved').waitFor({ timeout: 30000 });
    const choices = promoPanel.getByRole('radio');
    expect(await choices.count() === 2, `the promo result offers ${await choices.count()} choices`);
    for (let i = 0; i < 2; i++) expect(!(await choices.nth(i).isChecked()), 'a promo result starts with something chosen');
    expect(await p.getByTestId('apply-run').isDisabled(), 'Apply is on before the owner chooses for a promo');
    await promoPanel.getByRole('radio', { name: /Add to gallery/ }).check({ force: true });
    expect(!(await p.getByTestId('apply-run').isDisabled()), 'Apply stays off after the owner chose');
    expect(gallery() === galleryNow, 'a promo result reached the work before the owner applied it');

    // 10. 휴대폰 390px: 결과 화면 · 사진·3D 탭 — 가로 넘침 없음, 누르는 칸 44px
    const phone = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await phone.addCookies([{ name: 'lefa_session', value: cookie, url: base }, { name: 'lefa_theme', value: 'dark', url: base }]);
    const q = ready(await phone.newPage());
    await q.goto(`${base}/studio/media/projects/${mp}/exports/${job}`, { waitUntil: 'networkidle' }); await q.getByTestId('apply-panel').waitFor({ timeout: 30000 });
    await noSideways(q, 'phone result'); await small(q, 'phone result', /apl|apply/);
    await q.goto(`${showcase}&from=media&mp=${mp}`, { waitUntil: 'networkidle' }); await q.getByTestId('work-media-jobs').waitFor();
    await noSideways(q, 'phone showcase'); await small(q, 'phone showcase', /wjobs|sc-media-lab|Media Lab|promo|See all|Continue/);
    await axe(q, 'phone · showcase');
    await phone.close();

    expect(!a11y.length, `axe: ${a11y.join('; ')}`);
    await ctx.close();
  },
};
