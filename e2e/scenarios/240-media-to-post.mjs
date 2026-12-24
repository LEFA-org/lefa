// Media Lab 내보내기 패널 → 글쓰기 (MEDIA_LAB_V2): 내 작품(E2E Car)에 이어진 프로젝트로 스틸 PNG를 만들면 완료 화면에 "Write a post with it"와 단추 셋(진행 · 전시 · 일반)이 보인다 →
// 보관하지 않은 채 "Write a progress post"를 누르면 계정에 먼저 보관하고 새 글 화면이 열린다(종류 = Progress · 작품 = E2E Car · 결과가 이미 붙어 있다 · 글은 아직 없다) → 초안으로 저장하면
// 글에 그 결과가 붙고 → 같은 패널에서 "Write a showcase post"는 같은 결과(media 하나)로 열린다 → 영상 1:1 · 720p로 만들면 같은 단추가 영상을 붙여 연다(일반 글) →
// 작품 없는 프로젝트는 작품 없이 · 샘플 모델이면 단추 대신 이유 안내 · axe(다크 패널 · 새 글 화면 · 라이트 패널) · 휴대폰 390px(아래 시트 · 가로 넘침 없음 · 44px).
// 앞 시나리오가 같은 계정에 프로젝트 · 글을 만들어 두므로 개수는 세지 않고 이 시나리오가 만든 것만 본다. 만든 글 · 결과 사본은 끝에 지운다
import { execFileSync } from 'node:child_process';
import { AxeBuilder } from '@axe-core/playwright';
import { exportReady, exportSettled, openExport, startExport } from '../export-panel.mjs';
import { findSmallTargets, setLengthSeconds, sourceContinue, toSource } from '../lib.mjs';

const RUN = Date.now().toString(36);
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
export default {
  name: 'Media Lab export panel → post: three “Write a … post” buttons open a new post with the result attached (image, video), saved to the account first, no work / sample cases, phone sheet',
  tags: ['media', 'studio', 'a11y', 'mobile'],
  async run({ p, b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') { await settle(page); await page.screenshot({ path: `${artifacts}/240-${n}.png` }); } };
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const a11y = [];
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().filter((x) => x.effect?.getComputedTiming().iterations !== Infinity).map((x) => x.finished.catch(() => undefined))));
    const axe = async (page, label, scope) => {
      await settle(page);
      const r = await (scope ? new AxeBuilder({ page }).include(scope) : new AxeBuilder({ page })).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const panel = (page) => page.getByTestId('export-panel');
    const box = (page) => panel(page).getByTestId('post-start');
    const NAMES = ['Write a progress post', 'Write a showcase post', 'Write a general post'];
    const noSideways = async (page, label) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1, `${label}: the page scrolls sideways`);
    const small = async (page, label) => {
      const list = (await page.evaluate(findSmallTargets)).filter((s) => !s.inline && /post-start|Write a/.test(s.sel + s.name));
      expect(!list.length, `${label}: targets under 44px: ${list.slice(0, 6).map((s) => `${s.sel} ${s.name} ${s.w}×${s.h}`).join(', ')}`);
    };
    const posts = (work) => sqlRun(`select count(*) from posts where project_id = '${work}'`);
    const created = []; // 이 시나리오가 만든 글 (끝에 지운다)

    // 1. 프로젝트: E2E Car(내 작품) · 9:16 · 길이를 짧게 (영상은 6초)
    await p.setViewportSize({ width: 1440, height: 900 });
    await p.goto(`${base}/studio/media/new`);
    await toSource(h1(p));
    await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
    await sourceContinue(p);
    await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
    const title = `E2E Car · Post ${RUN}`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/);
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const project = `/studio/media/projects/${id}`;
    await h1(p).filter({ hasText: title }).waitFor({ timeout: 30000 });
    await setLengthSeconds(p, 6);
    const work = sqlRun(`select work_id from media_projects where id = '${id}'`);
    expect(/^[0-9a-f-]{36}$/.test(work), `the project is not linked to the work: "${work}"`);
    const owner = sqlRun(`select owner_id from projects where id = '${work}'`);
    const before = posts(work);

    // 2. 스틸 PNG → 완료 화면: 단추 셋 · 안내 · 아직 계정에 보관하지 않았다 · 글은 만들지 않았다
    await openExport(p, base, project);
    await panel(p).getByRole('radio', { name: 'Still image' }).click();
    await panel(p).getByRole('radio', { name: 'PNG' }).click();
    await exportSettled(p);
    const stillJob = await startExport(p);
    await exportReady(p);
    await panel(p).getByRole('heading', { name: 'Your image is ready' }).waitFor();
    await box(p).waitFor();
    expect((await box(p).getByRole('heading', { name: 'Write a post with it' }).count()) === 1, 'the post box has no heading');
    const names = await box(p).getByRole('button').allInnerTexts();
    expect(names.map((x) => x.trim()).join(' | ') === NAMES.join(' | '), `post buttons: ${names.join(' | ')}`);
    const note = await box(p).innerText();
    expect(note.includes('Opens a new post with this image attached. Nothing is public until you press Publish.') && note.includes('It saves a copy to your account first.'), `post box text: ${note}`);
    expect(sqlRun(`select count(*) from media_outputs where job_id = '${stillJob}'`) === '0', 'the result was saved before pressing anything');
    await small(p, 'desktop panel');
    await axe(p, 'dark panel · ready image', '[data-testid=export-panel]');
    await shot(p, 'panel-dark');

    // 3. 보관하지 않은 채 "Write a progress post": 먼저 보관 → 새 글 화면 (Progress · 작품 · 결과가 붙은 채) · 글은 아직 없다 · 결과 media 하나
    await panel(p).getByTestId('post-start-progress').click();
    await p.waitForURL(/\/studio\/posts\/new\?/, { timeout: 60000 });
    const u = new URL(p.url());
    const media1 = u.searchParams.get('media');
    expect(u.searchParams.get('kind') === 'progress' && u.searchParams.get('project') === work && /^[0-9a-f-]{36}$/.test(media1 ?? ''), `new post address: ${p.url()}`);
    const out = sqlRun(`select id from media_outputs where job_id = '${stillJob}' and deleted_at is null`);
    expect(/^[0-9a-f-]{36}$/.test(out), 'the result was not saved to the account');
    expect(sqlRun(`select count(*) from media where owner_id = '${owner}' and output_id = '${out}' and id = '${media1}'`) === '1', 'the post does not point at the result’s media');
    const editor = p.locator('form.lf-pe'); await editor.waitFor({ timeout: 30000 });
    expect(await editor.getByRole('radio', { name: 'Progress' }).isChecked().catch(async () => (await editor.locator('[role=radio][aria-checked=true], [aria-pressed=true]').first().innerText()).trim().startsWith('Progress')), 'the type is not Progress');
    expect(await editor.locator('select[name=projectId]').inputValue() === work, 'the linked work is not E2E Car');
    expect(await editor.locator('.lf-pe__media img').count() === 1 && /^\/files\//.test(await editor.locator('.lf-pe__media img').first().getAttribute('src')), 'the result is not attached to the new post');
    expect(posts(work) === before, 'opening the post created a post');
    // Studio는 밝은 · 어두운 테마를 따른다 (Media Lab 편집기와 패널은 늘 어둡다): 두 테마로 axe + 화면
    for (const theme of ['dark', 'light']) {
      await p.context().addCookies([{ name: 'lefa_theme', value: theme, url: base }]);
      await p.reload(); await editor.waitFor({ timeout: 30000 });
      expect(await p.evaluate(() => document.documentElement.getAttribute('data-theme')) === theme, `the new post screen is not ${theme}`);
      expect(await editor.locator('.lf-pe__media img').count() === 1, `the result is gone after reload (${theme})`);
      await axe(p, `${theme} · new post with the result`);
      await shot(p, `post-${theme}`);
    }
    // 초안으로 저장 → 글에 결과가 붙는다 (공개하지 않았다)
    await editor.getByLabel('Text').fill(`Made in Media Lab ${RUN}`);
    await p.getByRole('button', { name: 'Save draft' }).click();
    await p.waitForURL(/\/studio\/posts\?saved=draft/, { timeout: 30000 });
    const post1 = sqlRun(`select id from posts where author_id = '${owner}' and body = 'Made in Media Lab ${RUN}'`);
    created.push(post1);
    expect(sqlRun(`select visibility || ' ' || kind from posts where id = '${post1}'`) === 'draft progress', 'the saved post is not a draft progress post');
    expect(sqlRun(`select media_id from post_media where post_id = '${post1}'`) === media1, 'the saved post does not carry the result');

    // 4. 같은 패널에서 "Write a showcase post": 이미 보관했으니 올리지 않고, 같은 media로 열린다 (결과 하나 = media 하나)
    await p.goto(`${base}${project}/edit?export=1&job=${stillJob}`);
    await exportReady(p, 60000); await box(p).waitFor();
    expect(!(await box(p).innerText()).includes('It saves a copy to your account first.'), 'the “saves a copy first” line shows after saving');
    await panel(p).getByTestId('post-start-showcase').click();
    await p.waitForURL(/\/studio\/posts\/new\?/);
    expect(new URL(p.url()).searchParams.get('kind') === 'showcase' && new URL(p.url()).searchParams.get('media') === media1, `showcase address: ${p.url()}`);
    expect(sqlRun(`select count(*) from media where owner_id = '${owner}' and output_id = '${out}'`) === '1', 'a second media was made for the same result');
    await p.locator('form.lf-pe').waitFor();
    expect(await p.locator('.lf-pe__media img').count() === 1, 'the result is not attached (showcase)');

    // 5. 작품 없는 프로젝트: 작품을 떼면 project 없이 열린다 · 샘플 모델이면 단추 대신 이유
    sqlRun(`update media_projects set work_id = null where id = '${id}'`);
    await p.goto(`${base}${project}/edit?export=1&job=${stillJob}`); await exportReady(p, 60000);
    await panel(p).getByTestId('post-start-general').click();
    await p.waitForURL(/\/studio\/posts\/new\?/);
    expect(new URL(p.url()).searchParams.get('kind') === 'general' && !new URL(p.url()).searchParams.has('project'), `no-work address: ${p.url()}`);
    await p.locator('form.lf-pe').waitFor();
    expect(await p.locator('select[name=projectId]').inputValue() === '', 'a work is linked although the project has none');
    sqlRun(`update media_projects set work_id = '${work}' where id = '${id}'`);
    sqlRun(`update media_projects set source_kind = 'sample' where id = '${id}'`);
    await p.goto(`${base}${project}/edit?export=1&job=${stillJob}`); await exportReady(p, 60000);
    await box(p).waitFor();
    expect(await box(p).getByRole('button').count() === 0, 'the sample result still has post buttons');
    expect((await box(p).innerText()).includes('This was made from a sample model, so it can’t be used in a post.'), 'the sample reason is missing');
    await axe(p, 'dark panel · sample', '[data-testid=export-panel]');
    sqlRun(`update media_projects set source_kind = 'work' where id = '${id}'`);
    // 남의 결과 media는 새 글 화면에 붙지 않는다 · 모르는 종류는 버린다
    await p.goto(`${base}/studio/posts/new?kind=nonsense&media=00000000-0000-4000-8000-000000000000`);
    await p.locator('form.lf-pe').waitFor();
    expect(await p.locator('.lf-pe__media img, .lf-pe__media video').count() === 0, 'an unknown media id was attached');

    // 6. 영상 1:1 · 720p · 24 fps → 같은 단추가 영상을 붙여 연다 (일반 글)
    await openExport(p, base, project);
    await panel(p).getByRole('radio', { name: '1:1' }).click();
    await panel(p).getByRole('radio', { name: '720p' }).click();
    await panel(p).getByRole('radio', { name: '24 fps' }).click();
    const videoJob = await startExport(p);
    await exportReady(p);
    await panel(p).getByRole('heading', { name: 'Your video is ready' }).waitFor();
    await box(p).waitFor();
    expect((await box(p).innerText()).includes('Opens a new post with this video attached.'), 'the post box does not say video');
    await axe(p, 'dark panel · ready video', '[data-testid=export-panel]');
    await shot(p, 'panel-video-dark');
    await panel(p).getByTestId('post-start-general').click();
    await p.waitForURL(/\/studio\/posts\/new\?/, { timeout: 120000 });
    const vmedia = new URL(p.url()).searchParams.get('media');
    expect(sqlRun(`select kind || ' ' || mime from media where id = '${vmedia}' and owner_id = '${owner}'`) === 'video video/mp4', 'the post’s media is not the exported video');
    expect(sqlRun(`select count(*) from media where owner_id = '${owner}' and output_id = (select id from media_outputs where job_id = '${videoJob}')`) === '1', 'the video was copied more than once');
    const editor2 = p.locator('form.lf-pe'); await editor2.waitFor();
    expect(await editor2.locator('.lf-pe__media video').count() === 1, 'the video is not attached to the new post');
    expect(await editor2.locator('select[name=projectId]').inputValue() === work, 'the linked work is missing for the video');
    await editor2.getByLabel('Text').fill(`Video from Media Lab ${RUN}`);
    await p.getByRole('button', { name: 'Save draft' }).click();
    await p.waitForURL(/\/studio\/posts\?saved=draft/, { timeout: 30000 });
    const post2 = sqlRun(`select id from posts where author_id = '${owner}' and body = 'Video from Media Lab ${RUN}'`);
    created.push(post2);
    expect(sqlRun(`select m.kind from post_media pm join media m on m.id = pm.media_id where pm.post_id = '${post2}'`) === 'video', 'the saved post does not carry the video');
    // 작품 갤러리는 여전히 영상을 받지 않는다 (글에 붙인 영상은 갤러리에 들어가지 않았다)
    expect(sqlRun(`select count(*) from project_media where project_id = '${work}' and media_id = '${vmedia}'`) === '0', 'the video went into the work gallery');

    // 7. 라이트 테마의 패널 + 휴대폰 390px
    await p.context().addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    await p.goto(`${base}${project}/edit?export=1&job=${stillJob}`); await exportReady(p, 60000); await box(p).waitFor();
    await axe(p, 'light panel · ready image', '[data-testid=export-panel]');
    const storageState = await p.context().storageState();
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: IPHONE_UA });
    const m = ready(await phone.newPage());
    await m.goto(`${base}${project}/edit?export=1&job=${stillJob}`);
    await exportReady(m, 60000); await box(m).waitFor();
    await box(m).scrollIntoViewIfNeeded(); await settle(m);
    await noSideways(m, 'phone sheet'); await small(m, 'phone sheet');
    await axe(m, 'phone sheet · post box', '[data-testid=export-panel]');
    await shot(m, 'phone-panel');
    await m.getByTestId('post-start-progress').click();
    await m.waitForURL(/\/studio\/posts\/new\?/);
    await m.locator('form.lf-pe').waitFor();
    await noSideways(m, 'phone new post');
    await axe(m, 'phone light · new post with the result');
    await shot(m, 'phone-post-light');
    await phone.close();

    // 8. 치우기: 만든 글 · 이 시나리오의 결과 사본 (media 줄은 계정 삭제 때 함께 사라진다)
    await p.context().addCookies([{ name: 'lefa_theme', value: 'system', url: base }]);
    for (const post of created) sqlRun(`delete from posts where id = '${post}'`);
    sqlRun(`delete from media where owner_id = '${owner}' and output_id in (select id from media_outputs where media_project_id = '${id}')`);
    expect(!a11y.length, `accessibility problems:\n${a11y.join('\n')}`);
  },
};
