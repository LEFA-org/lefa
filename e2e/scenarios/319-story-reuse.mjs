// 저장한 3D 장면으로 영상 · 카드 · 사진 만들기 (D06, STORY_3D_ENABLED) · 작품 화면의 "이 작품이 담긴 시리즈" (R09, CREATOR_SPACE_ENABLED).
// Media Lab의 작품 필터 화면(/studio/media?work=)과 스토리의 관람 순서 화면(시안 43 · 54)에서 연다. 장면은 저장 액션으로 심는다.
// 시드의 Gingerbread House 버전을 빌려 쓰는 임시 작품(samples 계정)과 시리즈를 만들고 끝에 지운다. E2E_SHOTS=1이면 한국어 화면을 찍어 둔다
import { execFileSync } from 'node:child_process';
import { AxeBuilder } from '@axe-core/playwright';

export default {
  name: 'Make media from saved 3D scenes (copy, order, long titles, cards, phone, axe) and the series a work is in',
  tags: ['creator', '3d', 'media', 'a11y', 'mobile'],
  async run({ b, base, expect, ready, artifacts }) {
    const off = process.env.E2E_CREATOR_SPACE === '0';
    const sql = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const source = sql(`select p.id from projects p join users u on u.id = p.owner_id where u.email = 'samples@lefa.local' and p.title = 'Gingerbread House'`);
    expect(source, 'the seed has no Gingerbread House sample');
    const clean = () => {
      sql(`delete from series where title like 'E2E reuse %'`);
      sql(`delete from media_projects where work_id in (select id from projects where slug like 'e2e-reuse-%')`);
      sql(`delete from projects where slug like 'e2e-reuse-%'`);
    };
    clean();
    const id = sql(`insert into projects (owner_id, title, description, slug, kind, status, visibility, published_at, permissions, rights, showcase, category, tags, cover_media_id, published_cover_media_id)
      select owner_id, '과자 집', '뒤가 열린 과자 집이에요.', 'e2e-reuse-' || gen_random_uuid(), 'buildable', 'published', 'public', now(), permissions, rights, showcase, category, '{}', cover_media_id, published_cover_media_id from projects where id = '${source}' returning id`);
    const rev = sql(`insert into revisions (project_id, number, label, source, source_file_key, source_file_name, status, package_key, capabilities, part_count, published_at, camera)
      select '${id}', 1, label, source, source_file_key, source_file_name, status, package_key, capabilities, part_count, now(), camera from revisions where id = (select current_revision_id from projects where id = '${source}') returning id`);
    sql(`update projects set current_revision_id = '${rev}' where id = '${id}'`);
    sql(`insert into project_media (project_id, media_id, position) select '${id}', media_id, position from project_media where project_id = '${source}'`);
    sql(`insert into project_media_published (project_id, media_id, position) select '${id}', media_id, position from project_media_published where project_id = '${source}'`);
    const others = sql(`select id from projects p where owner_id = (select owner_id from projects where id = '${source}') and status = 'published' and visibility = 'public' and hidden_at is null and id <> '${id}' order by created_at limit 2`).split('\n');
    const series = (title, visibility, works) => {
      const s = sql(`insert into series (owner_id, title, visibility) select owner_id, '${title}', '${visibility}' from projects where id = '${id}' returning id`);
      works.forEach((w, i) => sql(`insert into series_works (series_id, project_id, position) values ('${s}', '${w}', ${i})`));
      return s;
    };
    const winter = series('E2E reuse 겨울 마을', 'public', [others[0], id, others[1]]);
    series('E2E reuse 과자로 지은 집', 'public', [id, others[0]]);
    series('E2E reuse 비밀 모음', 'private', [id]);

    const contexts = [];
    const open = async (opts = {}, { login = false, ko = false } = {}) => {
      const c = await b.newContext({ viewport: { width: 1440, height: 900 }, ...opts });
      contexts.push(c);
      if (ko) await c.addCookies([{ name: 'lefa_lang', value: 'ko', url: base }]);
      const page = await ready(await c.newPage());
      page.on('pageerror', (e) => { throw new Error(`page error: ${e.message}`); });
      if (login) {
        await page.goto(`${base}/login`); await page.fill('input[name=email]', 'samples@lefa.local'); await page.fill('input[name=password]', 'lefa-demo-1');
        await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login')), page.click('button[type=submit]')]);
      }
      return page;
    };
    const settle = async (page) => {
      await page.waitForTimeout(500);
      await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))));
    };
    const axe = async (page, label, include) => {
      await settle(page);
      let run = new AxeBuilder({ page }); if (include) run = run.include(include);
      const { violations } = await run.analyze();
      const bad = violations.filter((v) => ['serious', 'critical'].includes(v.impact));
      expect(!bad.length, `axe ${label}: ${JSON.stringify(bad.map((v) => [v.id, v.nodes.slice(0, 3).map((n) => n.target.join(' '))]))}`);
    };
    /** 가로 스크롤이 없고, scope 안의 누르는 것이 44px 이상 */
    const phoneFits = async (page, scope, label) => {
      await settle(page);
      const r = await page.evaluate((sel) => ({
        over: document.documentElement.scrollWidth - window.innerWidth,
        small: [...document.querySelectorAll(sel)].flatMap((root) => [...root.querySelectorAll('a[href], button, label:has(input), input:not([type=checkbox]):not([type=radio]), [role="radio"]')])
          .filter((el) => { const box = el.getBoundingClientRect(); return box.width && box.height && (box.height < 43.5 || box.width < 43.5); })
          .map((el) => `${el.tagName} ${el.className} ${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 24)} ${Math.round(el.getBoundingClientRect().width)}x${Math.round(el.getBoundingClientRect().height)}`),
      }), scope);
      expect(r.over <= 0, `${label}: horizontal scroll ${r.over}px`);
      expect(!r.small.length, `${label}: touch targets under 44px: ${r.small.join(' | ')}`);
    };
    const shots = process.env.E2E_SHOTS === '1';
    const shot = async (page, name, o = {}) => { if (shots) { await settle(page); await page.screenshot({ path: `${artifacts}/319-${name}.png`, ...o }); } };

    try {
      const anon = await open({ colorScheme: 'light' });
      const work = `${base}/projects/${id}`;

      // ── R09: 이 작품이 담긴 시리즈 (공개한 것만)
      await anon.goto(work);
      const list = anon.getByTestId('work-series');
      if (off) { expect(!(await list.count()), 'flag off: the series section is there'); return; }
      await list.waitFor();
      expect((await list.locator('li').count()) === 2, 'two public series');
      const text = await list.innerText();
      expect(/Series this work is in/.test(text) && /E2E reuse 겨울 마을\s+Work 2 of 3/.test(text) && /Work 1 of 2/.test(text), `series text: ${text}`);
      expect(!(await anon.content()).includes('비밀 모음'), 'a private series leaked');
      await axe(anon, 'series light');
      const dark = await open({ colorScheme: 'dark' });
      await dark.goto(work); await dark.getByTestId('work-series').waitFor(); await axe(dark, 'series dark');
      const small = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
      await small.goto(work); await small.getByTestId('work-series').waitFor(); await phoneFits(small, '[data-testid="work-series"]', 'series phone');
      // 시리즈에서 들어오면 목록 대신 이전 · 다음
      await anon.goto(`${work}?series=${winter}`); await anon.locator('.lf-seriesnav').waitFor();
      expect(!(await list.count()), 'the list shows together with previous and next');
      await anon.goto(work); await list.locator('li a').first().click();
      await anon.waitForURL((u) => u.pathname.endsWith(`/series/${winter}`));

      // ── D06: 장면을 심는다
      const owner = await open({ colorScheme: 'light' }, { login: true });
      if (process.env.E2E_STORY_3D === '0') {
        await owner.goto(`${base}/studio/media?work=${id}`); await owner.getByRole('heading', { name: 'Media Lab' }).waitFor();
        expect(!(await owner.getByTestId('story-reuse-open').count()), 'flag off: the button is there');
        return;
      }
      await owner.goto(`${work}?tab=3d`);
      const canvas = owner.locator('canvas').first(); await canvas.waitFor({ timeout: 60_000 });
      await owner.waitForTimeout(4000);
      // 장면 캡처: 3D 화면을 조금씩 돌려 찍는다 (편집 화면이 할 일)
      const captured = [];
      for (let i = 0; i < 4; i++) {
        captured.push((await canvas.screenshot()).toString('base64'));
        const box = await canvas.boundingBox();
        await owner.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await owner.mouse.down();
        await owner.mouse.move(box.x + box.width / 2 + 170, box.y + box.height / 2 + 10, { steps: 8 }); await owner.mouse.up();
        await owner.waitForTimeout(800);
      }
      const rpc = (mod, fn, args) => owner.evaluate(async ([mod, fn, args]) => {
        const r = await fetch(`/api/rpc/${mod}/${fn}`, { method: 'POST', headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' }, body: JSON.stringify({ json: args }) });
        return (await r.json()).json?.data;
      }, [mod, fn, args]);
      const upload = (png) => owner.evaluate(async ([workId, png]) => {
        // 캡처 한도(긴 변 1600px) 안으로
        const img = await createImageBitmap(new Blob([Uint8Array.from(atob(png), (c) => c.charCodeAt(0))], { type: 'image/png' }));
        const k = Math.min(1, 1600 / Math.max(img.width, img.height));
        const c = new OffscreenCanvas(Math.round(img.width * k), Math.round(img.height * k)); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        const body = new FormData();
        body.set('__args', JSON.stringify({ json: [workId, { __form: 0 }] }));
        body.set('__0:file', new File([await c.convertToBlob({ type: 'image/png' })], 'scene.png', { type: 'image/png' }));
        const r = await fetch('/api/rpc/story-space/uploadSceneCapture', { method: 'POST', headers: { 'x-lefa-rpc': '1' }, body });
        return (await r.json()).json?.data?.file?.id;
      }, [id, png]);
      const camera = { position: [400, 300, 400], target: [0, 0, 0], fov: 40, roll: 0, ortho: null };
      const long = '뒤로 돌면 층마다 꾸며 둔 방이 그대로 열리는 과자 집의 안쪽';
      const scenes = [
        { title: long, description: '앞에서는 과자로 지은 집인데, 뒤에는 벽이 없어요. 층마다 꾸며 둔 방을 그대로 들여다볼 수 있어요.' },
        { title: '문 앞에 놓인 작은 선물들', description: '흔들 목마와 유아차, 기차와 트럭, 선물 상자가 마당에 모여 있어요.' },
        { title: '집 옆에는 트리 한 그루', description: '초록 가지를 층층이 겹치고 장식을 달았어요.' },
        { title: '아직 다듬는 장면', description: '비공개로 둔 장면이에요.', hidden: true },
      ];
      const points = [];
      for (const [i, s] of scenes.entries()) {
        const mediaId = await upload(captured[i]);
        expect(mediaId, `capture upload ${i}`);
        points.push({ id: crypto.randomUUID(), category: 'detail', title: s.title, description: s.description, alt: s.title.slice(0, 60), hidden: !!s.hidden, source: { revisionId: rev, partIds: [] }, view: camera, style: { color: null, outline: true, dim: 0.6 }, capture: { mediaId, revisionId: rev }, use: 'live' });
      }
      const saved = await rpc('stories', 'saveStory', [id, { blocks: [], points, tour: { enabled: true, start: camera, steps: points.slice(0, 3).map((p) => ({ pointId: p.id, holdMs: 6000, transitionMs: 800 })) }, display3d: 'live', space: 1 }, 0]);
      expect(saved?.ok, `saveStory: ${JSON.stringify(saved)}`);
      const draft = sql(`select draft from work_stories where work_id = '${id}'`);

      const media = `${base}/studio/media?work=${id}`;
      await owner.goto(media);
      const openButton = owner.getByTestId('story-reuse-open');
      await openButton.click();
      const dialog = owner.getByTestId('story-reuse'); await dialog.waitFor();
      const go = owner.getByTestId('story-reuse-go');
      const count = owner.getByTestId('story-reuse-count');
      expect((await count.innerText()).includes('3 selected'), await count.innerText());
      const row = (i) => owner.getByTestId(`story-reuse-scene-${i}`);
      expect((await row(3).innerText()).includes('Private scene'), 'the private scene is not marked');
      expect(!(await row(3).locator('input[type=checkbox]').isChecked()), 'the private scene is chosen');
      // 긴 제목은 작가가 줄여야 만들 수 있다
      expect(await go.isDisabled(), 'a long title is accepted');
      await axe(owner, 'dialog light', '[role="dialog"]');
      await owner.getByTestId('story-reuse-title-0').fill('뒤에서 보는 과자 집');
      expect(await go.isEnabled(), 'the shortened title is refused');
      // 순서를 바꾼다
      await row(0).getByRole('button', { name: /down/ }).click();
      expect((await row(0).innerText()).includes('문 앞') && (await row(1).innerText()).includes('Number 2'), 'the order did not change');
      // 카드는 4:5 · 1:1만. 영상은 세 가지
      const shapes = async () => (await owner.getByRole('dialog').locator('[aria-label="Aspect ratio"] > *').allInnerTexts()).map((x) => x.trim()).filter(Boolean).join(' ');
      expect((await shapes()) === '9:16 1:1 16:9', `detail video aspect choices: ${await shapes()}`);
      await owner.locator('label:has([data-testid="story-reuse-format-cards"])').click();
      expect((await shapes()) === '4:5 1:1', `card news aspect choices: ${await shapes()}`);
      await owner.locator('label:has([data-testid="story-reuse-format-story"])').click();
      await go.click();
      await owner.waitForURL((u) => /\/studio\/media\/projects\/[0-9a-f-]+\/edit$/.test(u.pathname), { timeout: 30_000 });
      const made = owner.url().split('/').at(-2);
      const [kind, aspect, titles, whole] = sql(`select kind, aspect, (select string_agg(v->>'title', ',' order by n) from jsonb_array_elements(snapshot->'viewpoints') with ordinality x(v, n)), (select bool_and((v->'source'->>'whole')::boolean) from jsonb_array_elements(snapshot->'viewpoints') v) from media_projects where id = '${made}'`).split('|');
      expect(kind === 'video' && aspect === '9:16' && titles === '문 앞에 놓인 작은 선물들,뒤에서 보는 과자 집,집 옆에는 트리 한 그루' && whole === 't', `project: ${kind} ${aspect} ${titles} ${whole}`);
      expect(sql(`select draft from work_stories where work_id = '${id}'`) === draft, 'the story changed');
      await owner.waitForTimeout(3000);
      await shot(owner, 'editor-story-video');

      // 카드뉴스
      await owner.goto(media); await openButton.click(); await dialog.waitFor();
      await owner.locator('label:has([data-testid="story-reuse-format-cards"])').click();
      await owner.getByTestId('story-reuse-title-0').fill('뒤에서 보는 과자 집');
      await go.click();
      await owner.waitForURL((u) => /\/edit$/.test(u.pathname), { timeout: 30_000 });
      await owner.waitForTimeout(3000);
      await shot(owner, 'editor-cards');
      expect(sql(`select count(*) from media_projects where work_id = '${id}'`) === '2', 'two copies');

      // ── 관람 순서 화면에서 연다: 고친 순서를 먼저 저장하고, 저장에 실패하면 열지 않는다
      await owner.goto(`${base}/studio/projects/${id}/story`);
      await owner.getByRole('button', { name: 'Set the viewing order' }).click();
      const tour = owner.getByTestId('tour-order'); await tour.waitFor();
      await owner.route('**/api/rpc/stories/saveStory', (route) => route.abort());
      await tour.getByRole('button', { name: 'Move 문 앞에 놓인 작은 선물들 up' }).click();
      const refused = owner.waitForEvent('requestfailed', (r) => r.url().includes('/api/rpc/stories/saveStory'));
      await tour.getByTestId('story-reuse-open').click();
      await refused;
      await owner.getByTestId('story-save-failed').waitFor();
      expect(!(await owner.getByTestId('story-reuse').count()), 'the dialog opened although the save failed');
      await owner.unroute('**/api/rpc/stories/saveStory');
      await tour.getByTestId('story-reuse-open').click();
      await dialog.waitFor();
      expect(sql(`select draft #>> '{tour,steps,0,pointId}' from work_stories where work_id = '${id}'`) === points[1].id, 'the new order was not saved before opening');
      expect((await row(0).innerText()).includes('문 앞'), `the dialog does not follow the saved order: ${await row(0).innerText()}`);
      await shot(owner, 'tour-dialog');
      await owner.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
      await dialog.waitFor({ state: 'detached' });
      await shot(owner, 'tour-header');
      // 뒤의 화면 캡처는 처음 순서(긴 제목이 첫 줄)로
      await tour.getByRole('button', { name: `Move ${long} up` }).click();
      await tour.getByRole('button', { name: 'Save tour draft' }).click();
      for (let i = 0; i < 40 && sql(`select draft #>> '{tour,steps,0,pointId}' from work_stories where work_id = '${id}'`) !== points[0].id; i++) await owner.waitForTimeout(250);
      expect(sql(`select draft #>> '{tour,steps,0,pointId}' from work_stories where work_id = '${id}'`) === points[0].id, 'the order was not restored');

      // 어두운 화면 · 휴대폰
      const night = await open({ colorScheme: 'dark' }, { login: true });
      await night.goto(media); await night.getByTestId('story-reuse-open').click(); await night.getByTestId('story-reuse').waitFor();
      await axe(night, 'dialog dark', '[role="dialog"]');
      const phone = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, { login: true });
      await phone.goto(media); await phone.getByTestId('story-reuse-open').click(); await phone.getByTestId('story-reuse').waitFor();
      await phoneFits(phone, '[role="dialog"]', 'dialog phone');
      const box = await phone.getByRole('dialog').boundingBox();
      expect(box.width >= 389 && box.height >= 840, `the phone dialog is not full screen: ${box.width}x${box.height}`);
      await axe(phone, 'dialog phone', '[role="dialog"]');

      if (shots) {
        sql(`update series s set cover_media_id = (select (draft->'points'->0->'capture'->>'mediaId')::uuid from work_stories where work_id = '${id}') where s.title like 'E2E reuse %'`);
        const shotsFor = async (name, opts) => {
          const p = await open(opts, { login: true, ko: true });
          await p.goto(media); await p.getByTestId('story-reuse-open').waitFor(); await shot(p, `${name}-media`);
          await p.getByTestId('story-reuse-open').click(); await p.getByTestId('story-reuse').waitFor();
          await shot(p, `${name}-dialog`);
          await p.getByTestId('story-reuse-go').scrollIntoViewIfNeeded(); await p.getByTestId('story-reuse-title-0').scrollIntoViewIfNeeded(); await shot(p, `${name}-dialog-scenes`);
          await p.goto(work); await p.getByTestId('work-series').waitFor(); await p.getByTestId('work-series').scrollIntoViewIfNeeded(); await shot(p, `${name}-series`, { fullPage: true });
        };
        await shotsFor('desktop-dark', { colorScheme: 'dark' });
        await shotsFor('desktop-light', { colorScheme: 'light' });
        await shotsFor('phone-dark', { colorScheme: 'dark', viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
      }
    } finally {
      for (const c of contexts) await c.close().catch(() => {});
      clean();
    }
  },
};
