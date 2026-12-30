// 작품 전용 랜딩 · 전시 모드 (/projects/:id/show, CREATOR_SPACE_ENABLED ∧ STORY_3D_ENABLED).
// 스크롤에 따라 장면 · 카메라가 바뀌고, ?point= · 조립 · 직접 돌리기, 전시 모드의 자동 재생 · 일시 정지 · 직접 끌기,
// 캡처만 공개면 /api/revisions 요청 0건, 비공개 장면의 글 없음, 390px · 44px · axe · 움직임 줄이기.
// 시드의 Gingerbread House 버전을 빌려 쓰는 임시 작품(samples 계정)을 만들고 끝에 지운다
import { execFileSync } from 'node:child_process';
import { AxeBuilder } from '@axe-core/playwright';

export default {
  name: 'Work landing and exhibition mode: scroll moves through the scenes, assembly, turning by hand, autoplay with pause, captures only without any model request, private scene text absent, phone, reduced motion, axe',
  tags: ['creator', '3d', 'a11y', 'mobile'],
  async run({ b, base, expect, ready, artifacts }) {
    const sql = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const source = sql(`select p.id from projects p join users u on u.id = p.owner_id where u.email = 'samples@lefa.local' and p.title = 'Gingerbread House'`);
    expect(source, 'the seed has no Gingerbread House sample');
    const title = 'Gingerbread House';
    sql(`delete from projects where slug like 'e2e-show-%'`);
    const id = sql(`insert into projects (owner_id, title, description, slug, kind, status, visibility, published_at, permissions, rights, showcase, category, tags)
      select owner_id, title, 'A gingerbread house with its back open.', 'e2e-show-' || gen_random_uuid(), 'buildable', 'published', 'public', now(), permissions, rights, showcase, category, '{}' from projects where id = '${source}' returning id`);
    const rev = sql(`insert into revisions (project_id, number, label, source, source_file_key, source_file_name, status, package_key, capabilities, part_count, published_at, camera)
      select '${id}', 1, label, source, source_file_key, source_file_name, status, package_key, capabilities, part_count, now(), camera from revisions where id = (select current_revision_id from projects where id = '${source}') returning id`);
    sql(`update projects set current_revision_id = '${rev}' where id = '${id}'`);

    const contexts = [];
    const open = async (opts = {}, login = false) => {
      const c = await b.newContext({ viewport: { width: 1440, height: 900 }, ...opts });
      contexts.push(c);
      const page = await ready(await c.newPage());
      page.on('pageerror', (e) => { throw new Error(`page error: ${e.message}`); });
      if (login) {
        await page.goto(`${base}/login`); await page.fill('input[name=email]', 'samples@lefa.local'); await page.fill('input[name=password]', 'lefa-demo-1');
        await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login')), page.click('button[type=submit]')]);
      }
      return page;
    };
    const show = `${base}/projects/${id}/show`;

    try {
      const anon = await open({ colorScheme: 'light' });
      if (process.env.E2E_STORY_3D === '0' || process.env.E2E_CREATOR_SPACE === '0') {
        const r = await anon.context().request.get(show); // 404 화면은 App이 아니라 data-hydrated를 기다리지 않는다
        expect(r.status() === 404, `flag off: expected 404, got ${r.status()}`);
        await anon.goto(`${base}/projects/${id}`);
        expect(!(await anon.locator(`a[href="/projects/${id}/show"]`).count()), 'flag off: the work page still has the button');
        return;
      }

      // ── 장면을 만든다 (편집 화면은 아직 없어 저장 액션으로)
      const owner = await open({}, true);
      const rpc = (mod, fn, args) => owner.evaluate(async ([mod, fn, args]) => {
        const r = await fetch(`/api/rpc/${mod}/${fn}`, { method: 'POST', headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' }, body: JSON.stringify({ json: args }) });
        return (await r.json()).json?.data;
      }, [mod, fn, args]);
      const upload = (png) => owner.evaluate(async ([workId, png]) => {
        const body = new FormData();
        body.set('__args', JSON.stringify({ json: [workId, { __form: 0 }] }));
        body.set('__0:file', new File([Uint8Array.from(atob(png), (c) => c.charCodeAt(0))], 'scene.png', { type: 'image/png' })); // CSP가 data: 를 fetch로 읽지 못하게 한다
        const r = await fetch('/api/rpc/story-space/uploadSceneCapture', { method: 'POST', headers: { 'x-lefa-rpc': '1' }, body });
        return (await r.json()).json?.data?.file?.id;
      }, [id, png]);

      const pkg = await owner.evaluate(async (rev) => {
        const get = async (f) => (await fetch(`/api/revisions/${rev}/${f}`)).json();
        const [manifest, parts] = await Promise.all([get('manifest.json'), get('parts.json')]);
        const color = new Map(parts.colors.map((c) => [c.code, c.name]));
        return { bounds: manifest.model.bounds, instances: parts.instances.map((i) => ({ id: i.id, color: color.get(i.color) ?? '', y: i.transform[13], z: i.transform[14] })) };
      }, rev);
      const { min, max } = pkg.bounds;
      const centre = min.map((v, i) => (v + max[i]) / 2);
      const size = Math.hypot(...max.map((v, i) => v - min[i]));
      const view = (dir, k = 1) => {
        const n = Math.hypot(...dir); const dist = (size / 2 / Math.tan((40 * Math.PI) / 360)) * 1.05 * k;
        return { position: centre.map((c, i) => c + (dir[i] / n) * dist), target: centre, fov: 40, roll: 0, ortho: null };
      };
      const pick = (re, max = 120) => pkg.instances.filter((i) => re.test(i.color)).slice(0, max).map((i) => i.id);
      // 앞마당: 바닥판 위에 놓인 낮은 부품 중 앞쪽
      const yard = pkg.instances.filter((i) => i.z < min[2] + (max[2] - min[2]) * 0.3 && i.y > min[1] + 4 && !/^(White|Tan|Dark Tan|Reddish Brown)$/.test(i.color)).slice(0, 120).map((i) => i.id);
      const scenes = [
        { key: 'inside', title: '뒤로 돌면 방이 열려요', description: '앞에서는 과자로 지은 집인데, 뒤에는 벽이 없어요. 층마다 꾸며 둔 방을 그대로 들여다볼 수 있어요.', view: view([0.35, 0.5, 1.2], 0.72), partIds: [] },
        { key: 'presents', title: '문 앞에 놓인 작은 선물들', description: '흔들 목마와 유아차, 기차와 트럭, 선물 상자가 마당에 모여 있어요.', view: view([-0.45, 0.5, -1.2], 0.66), partIds: yard, outline: false },
        { key: 'tree', title: '집 옆에는 트리 한 그루', description: '초록 가지를 층층이 겹치고 장식을 달았어요. 꼭대기에는 별이 있어요.', view: view([-1.2, 0.35, -0.55], 0.68), partIds: pick(/Green/) },
      ];
      expect(scenes[1].partIds.length > 0 && scenes[2].partIds.length > 0, 'no parts to highlight in the sample');
      const ids = Object.fromEntries(['inside', 'presents', 'tree', 'secret'].map((k) => [k, crypto.randomUUID()]));
      const placeholder = await owner.evaluate(() => { const c = document.createElement('canvas'); c.width = 800; c.height = 600; const x = c.getContext('2d'); x.fillStyle = '#3a2b28'; x.fillRect(0, 0, 800, 600); return c.toDataURL('image/png').split(',')[1]; });
      const captures = {};
      for (const k of Object.keys(ids)) captures[k] = await upload(placeholder);
      expect(Object.values(captures).every(Boolean), 'capture upload failed');
      const point = (k, s, over = {}) => ({
        id: ids[k], category: 'detail', title: s.title, description: s.description, alt: `${s.title} (picture)`, hidden: false,
        source: { revisionId: rev, partIds: s.partIds }, view: s.view, style: { color: null, outline: s.outline ?? true, dim: 0.75 },
        capture: { mediaId: captures[k], revisionId: rev }, use: 'live', ...over,
      });
      const save = async (version, extra = {}) => {
        const points = [...scenes.map((s) => point(s.key, s)), point('secret', { title: 'E2E secret scene', description: 'E2E secret words', view: view([0, 1, 0.1]), partIds: [] }, { hidden: true })];
        const steps = [...scenes.map((s) => ({ pointId: ids[s.key], holdMs: 2000, transitionMs: 300 })), { pointId: ids.secret, holdMs: 2000, transitionMs: 300 }];
        const saved = await rpc('stories', 'saveStory', [id, { blocks: [], points, tour: { enabled: true, start: view([-0.55, 0.42, -1.2], 0.7), steps }, display3d: 'live', space: 1, ...extra }, version]);
        expect(saved?.ok, `saveStory: ${JSON.stringify(saved)}`);
        const done = await rpc('stories', 'publishStory', [id, saved.version]);
        expect(done?.ok, `publishStory: ${JSON.stringify(done)}`);
        return saved.version;
      };
      let version = await save(0);

      const settle = async (page) => {
        await page.waitForTimeout(700);
        await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity && !a.effect?.target?.matches('.lf-showp__chapters i')).map((a) => a.finished.catch(() => undefined))));
      };
      const root = (page) => page.getByTestId('show-page');
      const exhibit = (page) => page.getByTestId('show-exhibit');
      const stageReady = async (loc) => { await loc.and(loc.page().locator('[data-ready="1"]')).waitFor({ timeout: 60_000 }); };
      const current = (loc) => loc.getAttribute('data-current');
      const until = (page, fn, arg) => page.waitForFunction(fn, arg, { timeout: 20_000 });
      const atStop = (page, value, testid = 'show-page') => until(page, ([t, v]) => document.querySelector(`[data-testid="${t}"]`)?.dataset.current === v, [testid, value]);
      /** 구역의 머무는 범위 가운데(ratio)로 */
      const scrollTo = async (page, selector, ratio = 0.5) => {
        await page.evaluate(([s, r]) => { const el = document.querySelector(s); window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY + Math.max(0, el.offsetHeight - window.innerHeight) * r, behavior: 'instant' }); }, [selector, ratio]);
        await page.waitForTimeout(900);
      };
      const sceneSel = (k) => `[data-scene-id="${ids[k]}"]`;

      // 장면의 캡처를 랜딩의 무대로 진짜로 찍어 다시 게시한다 (편집 화면이 할 일)
      {
        const cam = await open({ viewport: { width: 1200, height: 900 } });
        await cam.goto(show);
        await stageReady(root(cam));
        for (const s of scenes) {
          await scrollTo(cam, sceneSel(s.key));
          await cam.addStyleTag({ content: '.lf-showp main > section, .lf-showp__top, .lf-showp__rail, .lf-fbk-fab, .lf-showp__title { visibility: hidden !important; }' }).then(async (tag) => {
            await cam.waitForTimeout(200);
            // 모델이 놓인 틀만 잘라 담는다 (작가가 찍은 장면처럼 가운데에 오게)
            const clip = scenes.indexOf(s) % 2 ? { x: 516, y: 90, width: 624, height: 720 } : { x: 60, y: 90, width: 648, height: 720 };
            captures[s.key] = await upload((await cam.screenshot({ clip })).toString('base64'));
            await tag.evaluate((el) => el.remove());
          });
          expect(captures[s.key], `capture of ${s.key}`);
        }
        version = await save(version);
        await cam.context().close();
      }

      const a11y = [];
      const axe = async (page, label) => {
        await settle(page);
        const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).include('.lf-showp').analyze();
        for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
      };
      const phoneOk = async (page, label) => {
        await settle(page);
        const r = await page.evaluate(() => ({
          over: document.documentElement.scrollWidth - window.innerWidth,
          small: [...document.querySelectorAll('.lf-showp button, .lf-showp a[href]')]
            .filter((el) => { const s = getComputedStyle(el); return s.visibility !== 'hidden'; })
            .map((el) => ({ box: el.getBoundingClientRect(), text: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30) }))
            .filter((x) => x.box.width > 0 && (x.box.width < 43.5 || x.box.height < 43.5)).map((x) => `${x.text} ${Math.round(x.box.width)}×${Math.round(x.box.height)}`),
        }));
        expect(r.over <= 0, `${label}: horizontal scroll of ${r.over}px`);
        expect(!r.small.length, `${label}: small targets ${r.small.join(', ')}`);
      };
      const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') { await settle(page); await page.screenshot({ path: `${artifacts}/317-${n}.png` }); } };
      const noSecret = async (page, label) => expect(!(await page.content()).includes('E2E secret'), `${label}: the private scene's words are in the page`);

      // ── 1. 랜딩: 작품 화면의 단추 → 첫 화면 → 스크롤 장면
      await anon.goto(`${base}/projects/${id}`);
      await anon.locator(`a[href="/projects/${id}/show"]`).first().click();
      await anon.waitForURL(`**/projects/${id}/show`);
      await stageReady(root(anon));
      await anon.getByRole('heading', { level: 1, name: title }).waitFor();
      expect((await root(anon).getAttribute('data-view')) === '3d', 'the landing did not use 3D');
      await noSecret(anon, 'landing');
      const heroCamera = await root(anon).getAttribute('data-camera');
      await axe(anon, 'hero');
      await anon.keyboard.press('ArrowRight');
      expect((await root(anon).getAttribute('data-manual')) === null, 'arrows turned the title screen');
      const cameras = [heroCamera];
      for (const s of scenes) {
        await scrollTo(anon, sceneSel(s.key));
        await atStop(anon, ids[s.key]);
        cameras.push(await root(anon).getAttribute('data-camera'));
        await anon.getByRole('heading', { level: 2, name: s.title }).waitFor();
      }
      expect(new Set(cameras).size === cameras.length, `the camera did not move with each scene: ${cameras.join(' / ')}`);
      await scrollTo(anon, sceneSel('tree'));
      await axe(anon, 'scene');

      // 조립: 내리면 수가 늘고 올리면 준다
      const count = () => anon.getByTestId('show-build-count').locator('b').textContent().then((x) => Number(x.replace(/\D/g, '')));
      await scrollTo(anon, '.lf-showp__build', 0);
      await atStop(anon, 'build');
      const first = await count();
      await scrollTo(anon, '.lf-showp__build', 1);
      const all = await count();
      expect(first < all, `assembly did not grow: ${first} → ${all}`);
      await scrollTo(anon, '.lf-showp__build', 0.4);
      const half = await count();
      expect(half > first && half < all, `assembly did not follow the scroll: ${first} / ${half} / ${all}`);

      // 직접 돌리기: 단추 · 끌기 → 연출이 멈춘다, 처음 구도로 돌아온다
      await anon.getByRole('button', { name: 'Turn it yourself' }).first().click();
      await atStop(anon, 'free');
      await anon.waitForTimeout(1200);
      const canvas = anon.locator('.lf-showp__canvas canvas');
      const before = await canvas.screenshot();
      await anon.getByRole('button', { name: 'Turn right' }).click();
      await anon.waitForTimeout(600);
      expect((await root(anon).getAttribute('data-manual')) !== null, 'turning by the button did not stop the story');
      expect(!before.equals(await canvas.screenshot()), 'the button did not turn the model');
      await anon.getByRole('button', { name: 'First view' }).click();
      await axe(anon, 'free');
      // 장면 위에서 끌면 멈추고 '연출로 돌아가기'
      await anon.getByRole('navigation', { name: 'Jump to' }).getByRole('button', { name: scenes[0].title }).click();
      await atStop(anon, ids.inside);
      await anon.waitForTimeout(1200);
      const box = await canvas.boundingBox();
      const x = box.x + box.width * 0.3; const y = box.y + box.height * 0.5;
      await anon.mouse.move(x, y); await anon.mouse.down(); await anon.mouse.move(x + 160, y, { steps: 6 }); await anon.mouse.up();
      await anon.getByRole('button', { name: 'You’re turning it. Back to the story' }).click();
      expect((await root(anon).getAttribute('data-manual')) === null, 'the story did not take over again');
      // 마지막: 작가 · 출처 · 감상
      await anon.locator('.lf-showp__author').scrollIntoViewIfNeeded();
      await anon.locator('.lf-showp__author').getByRole('heading', { name: 'Lefa Samples' }).waitFor();
      expect((await anon.locator(`a[href="/projects/${id}#comments"]`).count()) === 1, 'no link to leave thoughts');
      await axe(anon, 'author');

      // ?point= : 그 장면에서 시작 (자동 재생 없음), 없는 id면 처음
      const at = await open();
      await at.goto(`${show}?point=${ids.tree}`);
      await atStop(at, ids.tree);
      await at.waitForTimeout(2600);
      expect((await current(root(at))) === ids.tree, '?point= moved on by itself');
      await at.goto(`${show}?point=nope`);
      await stageReady(root(at));
      expect((await current(root(at))) === 'hero', 'an unknown ?point= did not start from the top');
      await at.context().close();

      // ── 2. 전시 모드: 자동 재생 · 일시 정지 · 이전 다음 · 끌면 멈춤
      await anon.goto(show);
      await anon.getByRole('link', { name: 'Exhibition mode' }).click();
      await anon.waitForURL('**/show?mode=exhibit');
      await stageReady(exhibit(anon));
      await noSecret(anon, 'exhibit');
      await atStop(anon, ids.inside, 'show-exhibit');
      await atStop(anon, ids.presents, 'show-exhibit');
      await atStop(anon, ids.tree, 'show-exhibit');
      await atStop(anon, ids.inside, 'show-exhibit'); // 되풀이
      await anon.getByRole('button', { name: 'Pause' }).click();
      const stopped = await current(exhibit(anon));
      await anon.waitForTimeout(3000);
      expect((await current(exhibit(anon))) === stopped, 'paused, but the scene moved on');
      await anon.getByRole('button', { name: 'Next scene' }).click();
      await atStop(anon, ids.presents, 'show-exhibit');
      await anon.getByRole('button', { name: 'Previous scene' }).click();
      await atStop(anon, ids.inside, 'show-exhibit');
      await anon.getByRole('button', { name: scenes[2].title, exact: true }).click();
      await atStop(anon, ids.tree, 'show-exhibit');
      await axe(anon, 'exhibit');
      await anon.getByRole('button', { name: 'Play' }).click();
      const stage = await anon.locator('.lf-showp__canvas canvas').boundingBox();
      await anon.mouse.move(stage.x + stage.width * 0.65, stage.y + stage.height * 0.4); await anon.mouse.down();
      await anon.mouse.move(stage.x + stage.width * 0.65 + 160, stage.y + stage.height * 0.4, { steps: 6 }); await anon.mouse.up();
      await anon.getByRole('button', { name: 'Keep watching' }).waitFor();
      const held = await current(exhibit(anon));
      await anon.waitForTimeout(3000);
      expect((await current(exhibit(anon))) === held, 'turned by hand, but the scene moved on');
      await anon.getByRole('button', { name: 'Keep watching' }).click();
      await until(anon, (v) => document.querySelector('[data-testid="show-exhibit"]').dataset.current !== v, held);
      await anon.getByRole('link', { name: 'Exit' }).click();
      await anon.waitForURL(`**/projects/${id}/show`);
      await stageReady(root(anon));

      // ── 3. 휴대폰 390px: 가로 스크롤 없음 · 누르는 곳 44px · axe, 세로로 밀면 화면이 넘어간다
      const phone = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
      await phone.goto(show);
      await stageReady(root(phone));
      await phoneOk(phone, 'phone hero');
      // 머리줄 단추의 글이 잘리지 않는다
      for (const width of [390, 360]) {
        await phone.setViewportSize({ width, height: 844 });
        const cut = await phone.evaluate(() => [...document.querySelectorAll('.lf-showp__top .ult-button, .lf-showp__top .ult-button *')]
          .filter((e) => (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') || e.getBoundingClientRect().right > innerWidth + 0.5).map((e) => e.textContent));
        expect(!cut.length, `phone ${width}px: the top bar cuts off ${JSON.stringify(cut)}`);
      }
      await phone.setViewportSize({ width: 390, height: 844 });
      await scrollTo(phone, sceneSel('presents'));
      await phoneOk(phone, 'phone scene');
      await axe(phone, 'phone scene');
      await scrollTo(phone, '.lf-showp__free');
      await phoneOk(phone, 'phone free');
      await phone.locator('.lf-showp__author').scrollIntoViewIfNeeded();
      await phoneOk(phone, 'phone author');
      await phone.goto(`${show}?mode=exhibit`);
      await stageReady(exhibit(phone));
      await phoneOk(phone, 'phone exhibit');
      await axe(phone, 'phone exhibit');
      await phone.context().close();

      // ── 4. 움직임 줄이기: 자동 넘김 · 돌기 없음, 재생 단추 없음
      const calm = await open({ reducedMotion: 'reduce' });
      await calm.goto(`${show}?mode=exhibit`);
      await stageReady(exhibit(calm));
      await calm.waitForTimeout(3000);
      expect((await current(exhibit(calm))) === ids.inside && (await exhibit(calm).getAttribute('data-playing')) === null, 'reduced motion: the exhibition moved by itself');
      expect(!(await calm.getByRole('button', { name: 'Play' }).count()) && !(await calm.getByRole('button', { name: 'Pause' }).count()), 'reduced motion: a play button is offered');
      await calm.getByRole('button', { name: 'Next scene' }).click();
      await atStop(calm, ids.presents, 'show-exhibit');
      // 랜딩도 구역 사이를 흘러가지 않는다: 카메라는 어느 한 구역의 것만
      await calm.goto(show);
      await stageReady(root(calm));
      const camera = () => root(calm).getAttribute('data-camera');
      const atHero = await camera();
      await scrollTo(calm, sceneSel('inside'));
      const atInside = await camera();
      const end = await calm.evaluate(() => window.scrollY);
      for (let i = 1; i < 8; i++) {
        await calm.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), (end * i) / 8);
        await calm.waitForTimeout(150);
        const now = await camera();
        expect(now === atHero || now === atInside, `reduced motion: the camera glides between sections (${now})`);
      }
      await calm.context().close();

      // 4-1. 3D를 읽는 동안: 손가락으로 넘길 수 있고, 빈 무대 대신 그 장면의 캡처
      const slow = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
      let release; const gate = new Promise((r) => { release = r; });
      await slow.route('**/model.glb', async (route) => { await gate; await route.continue(); });
      const picture = `.lf-showp__still[alt="${scenes[1].title} (picture)"]`;
      await slow.goto(show);
      const waiting = slow.locator('.lf-showp__canvas canvas');
      await waiting.waitFor({ state: 'attached' });
      const touch = await waiting.evaluate((el) => getComputedStyle(el).touchAction);
      expect(touch === 'pan-y pinch-zoom', `loading: the stage takes vertical swipes (${touch})`);
      await scrollTo(slow, sceneSel('presents'));
      await slow.locator(picture).waitFor({ timeout: 5000 });
      await slow.goto(`${show}?mode=exhibit&point=${ids.presents}`);
      await slow.locator(picture).waitFor({ timeout: 5000 });
      release();
      await stageReady(exhibit(slow));
      expect(!(await slow.locator(picture).count()), 'loaded: the capture still covers the model');
      await slow.context().close();

      // 4-2. ?point로 들어와 3D가 실패해도 그 장면에 선다
      const broken = await open({ viewport: { width: 390, height: 844 } });
      await broken.route('**/model.glb', async (route) => { await new Promise((r) => setTimeout(r, 1500)); await route.abort(); });
      await broken.goto(`${show}?point=${ids.presents}`);
      await broken.locator('[data-testid="show-page"][data-view="captures"]').waitFor({ timeout: 30_000 });
      await broken.waitForTimeout(900);
      expect((await current(root(broken))) === ids.presents, `?point after a 3D failure: at ${await current(root(broken))}`);
      await broken.context().close();

      // 4-3. 오래 틀어 두는 전시: 화면 꺼짐을 막고, 3D가 끊기면 캡처로 이어 간다
      const long = await open();
      await long.addInitScript(() => { window.__locks = 0; Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => { window.__locks++; return { release: async () => {} }; } } }); });
      await long.goto(`${show}?mode=exhibit`);
      await stageReady(exhibit(long));
      expect((await long.evaluate(() => window.__locks)) > 0, 'exhibition: no screen wake lock');
      await long.locator('.lf-showp__canvas canvas').evaluate((c) => c.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
      await long.locator('[data-testid="show-exhibit"][data-view="captures"]').waitFor({ timeout: 10_000 });
      await long.locator('.lf-showp__still').waitFor();
      await long.context().close();

      // 스크린샷 (한국어)
      if (process.env.E2E_SHOTS === '1') {
        for (const [name, opts] of [['desktop', {}], ['phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }]]) {
          const ko = await open({ locale: 'ko-KR', ...opts });
          await ko.goto(show);
          await stageReady(root(ko));
          await ko.waitForTimeout(1500);
          await shot(ko, `${name}-1-hero`);
          let n = 2;
          for (const s of scenes) { await scrollTo(ko, sceneSel(s.key)); await ko.waitForTimeout(800); await shot(ko, `${name}-${n++}-scene-${s.key}`); }
          await scrollTo(ko, '.lf-showp__build', 0.45); await shot(ko, `${name}-5-build`);
          await scrollTo(ko, '.lf-showp__free'); await shot(ko, `${name}-6-free`);
          await ko.locator('.lf-showp__author').scrollIntoViewIfNeeded(); await ko.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await shot(ko, `${name}-7-author`);
          await ko.goto(`${show}?mode=exhibit&point=${ids.presents}`);
          await stageReady(exhibit(ko));
          await ko.waitForTimeout(1500);
          await shot(ko, `${name}-8-exhibit`);
          await ko.context().close();
        }
      }

      // ── 5. 캡처만 공개: 같은 순서의 캡처와 글, /api/revisions 요청 0건
      await save(version, { display3d: undefined });
      const only = await open();
      const asked = [];
      only.on('request', (r) => { if (r.url().includes('/api/revisions/')) asked.push(r.url()); });
      await only.goto(show);
      await stageReady(root(only));
      expect((await root(only).getAttribute('data-view')) === 'captures', 'captures only: not the captures view');
      expect(!(await only.locator('.lf-showp canvas').count()), 'captures only: a canvas was made');
      for (const s of scenes) await only.getByRole('heading', { level: 2, name: s.title }).scrollIntoViewIfNeeded();
      await only.waitForFunction(() => [...document.querySelectorAll('.lf-showp__scene img')].every((i) => i.complete && i.naturalWidth > 0));
      expect((await only.locator('.lf-showp__scene img').count()) === 3, 'captures only: three captures expected');
      expect(!(await only.getByRole('button', { name: 'Turn it yourself' }).count()) && !(await only.locator('.lf-showp__build, .lf-showp__free').count()), 'captures only: 3D controls are offered');
      await noSecret(only, 'captures only');
      await axe(only, 'captures only');
      await scrollTo(only, sceneSel('presents'), 0); await shot(only, 'captures-only');
      await only.goto(`${show}?mode=exhibit`);
      await stageReady(exhibit(only));
      await atStop(only, ids.presents, 'show-exhibit');
      expect(!asked.length, `captures only: asked for the model ${asked.join(', ')}`);
      await only.context().close();

      // ── 6. 장면이 없는 작품: 첫 화면 · 직접 돌려 보기 · 작가만
      sql(`delete from work_stories where work_id = '${id}'`);
      const bare = await open();
      await bare.goto(show);
      await stageReady(root(bare));
      expect(!(await bare.locator('.lf-showp__scene, .lf-showp__build, .lf-showp__rail').count()) && (await bare.locator('.lf-showp__free').count()) === 1, 'no scenes: unexpected sections');
      await bare.goto(`${show}?mode=exhibit`);
      await stageReady(exhibit(bare));
      expect(!(await bare.locator('.lf-showp__chapters').count()) && !(await bare.getByRole('button', { name: 'Next scene' }).count()), 'no scenes: scene controls are shown');
      const spin = await bare.locator('.lf-showp__canvas canvas').screenshot();
      await bare.waitForTimeout(1500);
      expect(!spin.equals(await bare.locator('.lf-showp__canvas canvas').screenshot()), 'no scenes: the model does not turn slowly');
      await bare.getByRole('button', { name: 'Pause' }).waitFor({ timeout: 5000 });
      await bare.locator('body').press(' ');
      await bare.waitForTimeout(1500);
      const held2 = await bare.locator('.lf-showp__canvas canvas').screenshot();
      await bare.waitForTimeout(1000);
      expect(held2.equals(await bare.locator('.lf-showp__canvas canvas').screenshot()), 'no scenes: Space did not stop the turning');
      await bare.context().close();

      expect(!a11y.length, `axe: ${a11y.join('\n')}`);
    } finally {
      for (const c of contexts) await c.close().catch(() => undefined);
      sql(`delete from work_stories where work_id = '${id}'`);
      sql(`delete from projects where id = '${id}'`);
    }
  },
};
