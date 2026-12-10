// Media Lab v2 · W3A 브랜드 프리셋 (ML-105 · IA-14 · API-12): 새 계정 → My Media › Brand에서 프리셋 만들기(이름 · 초록 로고 · 색 셋 · 굵기 · 손잡이 · 끝맺는 말) →
// 새 프로젝트 마지막 단계 "Use brand"로 시작 → 편집기 미리보기 마지막 장면에 끝맺는 말 · 손잡이 · 로고 →
// 제목 색을 직접 바꾼 뒤 Scene 패널 "Apply brand" → "Only unchanged text"(바꾼 색은 그대로) · 되돌리기 → "Apply to all text" →
// Quick Create "Show in the video"의 브랜드 줄 → 스틸 PNG(오른쪽 위 초록 로고 · 끝맺는 말의 색) → 프리셋 지우기(프로젝트의 로고는 남는다).
// axe 다크 · 라이트(심각 · 치명 0), 390px 가로 넘침 없음 · 44px 누르는 곳
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { AxeBuilder } from '@axe-core/playwright';
import { openExport, startExport } from '../export-panel.mjs';

export default {
  name: 'Media Lab v2 brand presets: make one, start a project with it, apply it in the editor without overwriting changes, see it in a still, delete it',
  tags: ['media', 'w3a', 'brand', 'a11y'],
  async run({ b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/94-${n}.png` }); };
    const a11y = [];
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined)))); // 끝없이 도는 것(스피너 · 깜박임)은 기다리지 않는다
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const saved = (page) => page.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 15000 });
    const scrub = (page, f) => page.getByTestId('editor-scrub').evaluate((el, v) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true }));
    }, f);
    /** 미리보기에서 이 글이 보이는 글자의 색 (줄마다 나뉘어 있어 빈칸을 빼고 비교) */
    const overlayColor = (page, text) => page.waitForFunction((x) => {
      const flat = (s) => s.replace(/\s+/g, '');
      const el = [...document.querySelectorAll('.lf-mle-preview__overlay')].find((e) => flat(e.textContent ?? '').includes(flat(x)));
      return el ? getComputedStyle(el).color : null;
    }, text, { timeout: 15000 }).then((h) => h.jsonValue());
    const snapTitles = (id) => JSON.parse(sqlRun(`select coalesce(jsonb_agg(c->'textStyle'->>'color' order by (c->>'startFrame')::int), '[]') from media_projects mp,
      jsonb_array_elements(mp.snapshot->'tracks') t, jsonb_array_elements(t->'clips') c where mp.id = '${id}' and c->'text'->>'binding' = 'title'`));

    // 새 계정 (e2e-*@lefa.local — 끝나면 e2e:cleanup이 지운다)
    const cookie = randomBytes(24).toString('base64url'); const stamp = Date.now();
    const uid = sqlRun(`with u as (insert into users (email, password_hash) values ('e2e-w3a-${stamp}@lefa.local', 'x') returning id),
      p as (insert into profiles (user_id, display_name, handle) select id, 'W3A Maker', 'e2e_w3a_${stamp.toString(36)}' from u returning user_id),
      s as (insert into sessions (id, user_id, expires_at) select '${createHash('sha256').update(cookie).digest('hex')}', user_id, now() + interval '1 hour' from p returning user_id) select user_id from s`);
    const open = async (theme, viewport) => {
      const ctx = await b.newContext({ viewport });
      await ctx.addCookies([{ name: 'lefa_session', value: cookie, url: base }, { name: 'lefa_theme', value: theme, url: base }]);
      return ctx;
    };
    const ctx = await open('dark', { width: 1440, height: 900 });
    const q = ready(await ctx.newPage());
    const errors = []; q.on('pageerror', (e) => errors.push(e.message));
    const NAME = `W3A Yellow ${stamp.toString(36)}`; const OUTRO = 'Get the instructions on Lefa'; const HANDLE = '@w3a_maker';

    try {
      // 0. 시험 그림 (초록 로고 · 파란 사진)을 이 브라우저에서 만든다
      await q.goto(`${base}/studio/media/brands`, { waitUntil: 'networkidle' });
      const made = await q.evaluate(async () => {
        const square = async (color) => { const k = document.createElement('canvas'); k.width = k.height = 200; const g = k.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, 200, 200); return Array.from(new Uint8Array(await (await new Promise((r) => k.toBlob(r, 'image/png'))).arrayBuffer())); };
        return { logo: await square('#20c040'), photo: await square('#2040d0') };
      });
      const png = (name, which) => ({ name, mimeType: 'image/png', buffer: Buffer.from(made[which]) });

      // 1. My Media › Brand: 비어 있음 → 새 프리셋
      await h1(q).filter({ hasText: 'Media' }).waitFor();
      expect(await q.getByRole('link', { name: 'Brand', exact: true }).getAttribute('aria-current') === 'page', 'the Brand tab is not current');
      await q.getByText('No brand presets yet').waitFor();
      await axe(q, 'dark brand presets · empty');
      await q.getByTestId('brand-new').click();
      const ed = q.getByTestId('brand-editor'); await ed.waitFor();
      await ed.getByTestId('brand-name').fill(NAME);
      await ed.getByTestId('brand-logo-input').setInputFiles(png('logo.png', 'logo'));
      await ed.locator('.lf-mw3a-logo').waitFor();
      await ed.getByTestId('brand-color-0').fill('#f2c94c');
      await ed.getByTestId('brand-color-1').fill('#7cc4f2');
      await ed.getByRole('button', { name: 'Add a colour' }).click();
      await ed.getByTestId('brand-color-2').fill('#e5674f');
      expect(await ed.getByRole('button', { name: 'Add a colour' }).count() === 0, 'a fourth colour can be added');
      await ed.getByTestId('brand-title-weight').selectOption('500');
      await ed.getByTestId('brand-handle').fill(HANDLE);
      await ed.getByTestId('brand-outro').fill(OUTRO);
      // 미리보기가 고른 값을 보인다
      expect((await ed.locator('.lf-mw3a-preview').innerText()).includes(OUTRO), 'the preview does not show the closing line');
      await axe(q, 'dark brand editor');
      await shot(q, 'editor');
      await ed.getByTestId('brand-save').click();
      await q.getByTestId('brand-card').first().waitFor();
      await ed.waitFor({ state: 'detached' });
      const preset = JSON.parse(sqlRun(`select row_to_json(b) from (select id, name, data, logo_media_id from brand_presets where owner_id = '${uid}') b`));
      expect(preset.name === NAME && preset.logo_media_id, `saved preset: ${JSON.stringify(preset)}`);
      expect(JSON.stringify(preset.data.colors) === '["#f2c94c","#7cc4f2","#e5674f"]' && preset.data.titleWeight === 500 && preset.data.outro === OUTRO && preset.data.handle === HANDLE, `saved data: ${JSON.stringify(preset.data)}`);
      await axe(q, 'dark brand presets · one');

      // 2. 휴대폰 · 라이트: 넘침 없음 · 44px · axe
      {
        const c2 = await open('light', { width: 390, height: 844 }); const m = ready(await c2.newPage());
        try {
          await m.goto(`${base}/studio/media/brands`); await m.getByTestId('brand-card').first().waitFor();
          await m.getByTestId('brand-new').click(); await m.getByTestId('brand-editor').waitFor();
          await settle(m);
          const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
          expect(over <= 0, `the brand page scrolls sideways by ${over}px at 390px`);
          const small = await m.evaluate(() => [...document.querySelectorAll('[data-testid=brand-presets] :is(button, select, input[type=color], .lf-mwiz__drop)')]
            .filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.height < 44 || (e.tagName === 'BUTTON' && r.width < 44)); })
            .map((e) => e.getAttribute('aria-label') || e.textContent?.trim() || e.tagName).slice(0, 5));
          expect(small.length === 0, `touch targets under 44px on the brand page: ${small.join(', ')}`);
          await axe(m, 'light phone brand editor');
          await shot(m, 'phone');
        } finally { await c2.close(); }
      }

      // 3. 새 프로젝트: 사진 하나 · Showcase · 9:16 · 10 s · "Use brand" = 이 프리셋
      await q.goto(`${base}/studio/media/new?source=photos`);
      await h1(q).filter({ hasText: 'What do you want to start from?' }).waitFor();
      await q.locator('.lf-mwiz__drop input[type=file]').first().setInputFiles(png('photo.png', 'photo'));
      await q.getByRole('button', { name: 'Continue' }).click();
      await q.getByRole('radio', { name: /^Showcase/ }).check({ force: true });
      await q.getByRole('button', { name: 'Continue' }).click();
      await h1(q).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
      await q.getByRole('radio', { name: /^9:16/ }).check({ force: true });
      await q.getByRole('radio', { name: '10 s', exact: true }).check({ force: true });
      const pick = q.getByTestId('wizard-brand');
      await pick.getByRole('radio', { name: NAME }).check({ force: true });
      await pick.getByText('Uses its colours, text style, logo and closing line.').waitFor();
      await axe(q, 'dark wizard setup with a brand');
      await q.getByLabel('Project name').fill(`W3A branded ${stamp}`);
      await q.getByRole('button', { name: 'Create project' }).click();
      await q.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/check$/);
      const id = /projects\/([0-9a-f-]{36})/.exec(q.url())[1]; const project = `/studio/media/projects/${id}`;
      expect(sqlRun(`select brand->>'name' from media_projects where id = '${id}'`) === NAME, 'the project did not keep the brand');
      expect(sqlRun(`select count(*) from media_project_assets where project_id = '${id}' and media_id = '${preset.logo_media_id}' and meta->>'role' = 'logo'`) === '1', 'the brand logo is not the project logo');

      // 4. 편집기: 마지막 장면(6 s ~)에 끝맺는 말 · 손잡이 · 로고, 브랜드 색
      await q.goto(`${base}${project}/edit?mode=fine`); await q.getByTestId('editor-preview').waitFor({ timeout: 20000 });
      await scrub(q, 250);
      expect(await overlayColor(q, OUTRO) === 'rgb(229, 103, 79)', 'the closing line is not in the brand’s third colour');
      expect(await overlayColor(q, HANDLE) === 'rgb(124, 196, 242)', 'the handle is not in the brand’s second colour');
      await q.waitForFunction(() => [...document.querySelectorAll('[data-testid=editor-preview] img')].some((i) => i.complete && i.naturalWidth > 0 && /\/files\//.test(i.src)), null, { timeout: 15000 });
      await shot(q, 'editor-branded');

      // 5. 제목 색을 직접 바꾼다 → Apply brand가 묻는다 → "Only unchanged text": 바꾼 색은 그대로
      const inspector = q.locator('.lf-mle-inspector');
      await inspector.getByRole('tab', { name: 'Text' }).click();
      const panel = inspector.getByTestId('panel-text'); await panel.waitFor();
      await panel.getByTestId('text-item').first().click();
      await panel.getByTestId('text-inspector').waitFor();
      await panel.getByTestId('text-inspector').getByLabel('Colour').selectOption('#7cc4f2');
      await saved(q);
      expect(JSON.stringify(snapTitles(id)) === '["#7cc4f2","#f2c94c"]', `titles before: ${JSON.stringify(snapTitles(id))}`);
      await inspector.getByRole('tab', { name: 'Scene' }).click();
      const brandRow = inspector.getByTestId('panel-scene').getByTestId('brand-apply');
      await brandRow.waitFor();
      expect((await brandRow.innerText()).includes(`Uses ${NAME}.`), `the Scene panel does not name the brand in use: ${await brandRow.innerText()}`);
      await axe(q, 'dark editor · Scene panel with Brand');
      await brandRow.getByTestId('brand-apply-button').click();
      const dialog = q.getByRole('dialog', { name: `Apply ${NAME}?` }); await dialog.waitFor();
      expect((await dialog.innerText()).includes('You changed 1 thing that this brand also sets.'), `dialog: ${await dialog.innerText()}`);
      await axe(q, 'dark editor · Apply brand dialog');
      await dialog.getByTestId('brand-only-unchanged').click();
      await dialog.waitFor({ state: 'detached' });
      await saved(q);
      expect(JSON.stringify(snapTitles(id)) === '["#7cc4f2","#f2c94c"]', `“Only unchanged” changed the edited title: ${JSON.stringify(snapTitles(id))}`);
      // 되돌리기 한 단계 → 다시 → "Apply to all text"
      await brandRow.getByTestId('brand-apply-button').click();
      await q.getByRole('dialog', { name: `Apply ${NAME}?` }).getByTestId('brand-apply-all').click();
      await saved(q);
      expect(JSON.stringify(snapTitles(id)) === '["#f2c94c","#f2c94c"]', `“Apply to all text” left a title: ${JSON.stringify(snapTitles(id))}`);
      await q.getByRole('button', { name: 'Undo' }).click();
      await saved(q);
      expect(JSON.stringify(snapTitles(id)) === '["#7cc4f2","#f2c94c"]', `undo did not bring the edited title back: ${JSON.stringify(snapTitles(id))}`);
      await q.getByRole('button', { name: 'Redo' }).click();
      await saved(q);

      // 6. Quick Create: "Make it yours"의 묶음은 하나만 펼친다 — 브랜드 줄(Look)과 사진 줄(Details)을 차례로
      await q.goto(`${base}${project}/quick`);
      const look94 = q.locator('[data-testid="mi-look"]');
      if ((await look94.locator('[data-testid$="-toggle"]').getAttribute('aria-expanded')) !== 'true') await look94.locator('[data-testid$="-toggle"]').click();
      const quickBrand = q.locator('.lf-mi').getByTestId('brand-apply');
      await quickBrand.waitFor();
      expect((await quickBrand.getByTestId('brand-pick').inputValue()) === preset.id, 'Quick Create does not pick the brand in use');
      await axe(q, 'dark quick with brand row');
      // 사진 줄은 Details 묶음 안에 있다
      await q.locator('[data-testid="mi-details-toggle"]').click();
      await q.getByTestId('quick-media').first().waitFor({ timeout: 20000 });

      // 7. 스틸 PNG (마지막 장면 · 8 s): 오른쪽 위 초록 로고 · 엔딩 문구 줄(제목 바로 위)에 끝맺는 말의 벽돌색 글자
      await openExport(q, base, project, 'kind=image&frame=250');
      await q.getByRole('radio', { name: 'PNG' }).click();
      await startExport(q);
      await q.getByTestId('export-status').getByText('Ready').waitFor({ timeout: 300000 });
      const px = await q.getByTestId('export-result').evaluate(async (img) => {
        await img.decode(); const W = img.naturalWidth, H = img.naturalHeight;
        const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
        const at = (x, y) => Array.from(g.getImageData(Math.round(x * W), Math.round(y * H), 1, 1).data.slice(0, 3));
        // 끝맺는 말은 엔딩 문구 줄(안전영역 아래쪽, 제목 바로 위)에: 왼쪽 가운데 띠에서 벽돌색 글자 화소
        const box = g.getImageData(Math.round(0.05 * W), Math.round(0.2 * H), Math.round(0.55 * W), Math.round(0.5 * H)).data;
        let orange = 0; for (let i = 0; i < box.length; i += 4) if (box[i] > 190 && box[i + 1] > 70 && box[i + 1] < 140 && box[i + 2] < 110) orange++;
        return { logo: at(0.74, 0.175), orange };
      });
      expect(px.logo[1] > 150 && px.logo[0] < 90, `no green logo at the top right: ${px.logo}`);
      expect(px.orange > 200, `the closing line is not in the still (${px.orange} brick-red pixels)`);
      await shot(q, 'still');

      // 8. 프리셋 지우기: 확인 → 목록에서 빠진다. 이 프리셋으로 만든 프로젝트의 로고 파일은 남는다
      await q.goto(`${base}/studio/media/brands`); await q.getByTestId('brand-card').first().waitFor();
      await q.getByRole('button', { name: `Delete ${NAME}` }).click();
      const del = q.getByRole('dialog', { name: `Delete ${NAME}?` }); await del.waitFor();
      await axe(q, 'dark delete brand dialog');
      await del.getByTestId('brand-delete-confirm').click();
      await q.getByText('No brand presets yet').waitFor();
      expect(sqlRun(`select count(*) from brand_presets where owner_id = '${uid}'`) === '0', 'the preset row is still there');
      expect(sqlRun(`select count(*) from media where id = '${preset.logo_media_id}'`) === '1', 'deleting the preset removed the logo a project still uses');
      // 프로젝트는 그대로 (편집기가 열리고 끝맺는 말이 보인다)
      await q.goto(`${base}${project}/edit?mode=fine`); await q.getByTestId('editor-preview').waitFor({ timeout: 20000 });
      await scrub(q, 250);
      await overlayColor(q, OUTRO);
      // 프리셋이 없으면 만들기로 안내한다
      await q.locator('.lf-mle-inspector').getByRole('tab', { name: 'Scene' }).click();
      await q.locator('.lf-mle-inspector').getByTestId('brand-apply').getByRole('link', { name: 'Make a brand preset' }).waitFor();

      expect(a11y.length === 0, `accessibility: ${a11y.join(' ; ')}`);
      expect(errors.length === 0, `page errors: ${errors.join(' | ')}`);
    } finally { await ctx.close(); }
  },
};
