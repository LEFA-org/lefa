// 전시 포스터 (창작자 공간, 시안 7-20 · 7-21): 전시 편집 → "전시 포스터 만들기" → 양식 · 크기 · 넣을 내용 → 받은 PNG · PDF의 크기가 실제 종이 크기(A3 · A2, 200DPI)이고
// QR이 읽혀 관람 페이지를 연다 → 비공개 작품은 데이터에 오지 않는다 → 공개 전 전시는 QR · 내려받기가 없다 → axe 라이트 · 다크 · 390px · 44px.
// 시드 계정(jun — 공개 작품 넷)에 전시 둘과 비공개 작품 하나를 심어 쓰고 끝나면 지운다
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { AxeBuilder } from '@axe-core/playwright';
import { findSmallTargets, ready } from '../lib.mjs';

const require = createRequire(import.meta.url);
const jsQR = require('jsqr');

export default {
  name: 'Creator space: exhibition poster — three layouts, real A3 and A2 files with a QR code that scans, public works only, axe, 390px',
  tags: ['creator-space', 'studio', 'a11y', 'mobile'],
  async run({ b, base, expect, artifacts }) {
    if (process.env.E2E_CREATOR_SPACE === '0') return;
    const sql = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const userId = sql(`select id from users where email = 'jun@lefa.local'`);
    const secret = sql(`insert into projects (owner_id, title, slug, status, visibility, permissions, cover_media_id, published_cover_media_id, published_at)
      select owner_id, 'E2E poster secret', 'e2e-poster-${Date.now()}', 'published', 'private', permissions, published_cover_media_id, published_cover_media_id, now()
      from projects where owner_id = '${userId}' and published_cover_media_id is not null limit 1 returning id`);
    const show = (title, visibility) => sql(`insert into exhibitions (owner_id, title, visibility, mode, role, intro, venue, starts_on, ends_on)
      values ('${userId}', '${title}', '${visibility}', 'page', 'Solo exhibitor', 'Moving machine animals. Scan the code to read how each one works.', 'Seoul Seongsu · Small Warehouse Gallery 1F', '2026-10-03', '2026-10-18') returning id`);
    const id = show('E2E Clockwork zoo', 'public');
    const closed = show('E2E Not yet open', 'private');
    sql(`insert into exhibits (exhibition_id, project_id, position, label_text)
      select '${id}', p.id, row_number() over (order by p.published_at), '' from projects p where p.owner_id = '${userId}' and p.status = 'published' and p.visibility = 'public' and p.origin is null`);
    sql(`insert into exhibits (exhibition_id, project_id, position, label_text) values ('${id}', '${secret}', 0, '')`);

    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    const p = ready(await ctx.newPage());
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    const loaded = [];
    p.on('response', (r) => { if (r.url().includes('/api/load/studio-portfolio-labels')) loaded.push(r.text().catch(() => '')); });
    try {
      await p.goto(`${base}/login`); await p.fill('input[name=email]', 'jun@lefa.local'); await p.fill('input[name=password]', 'lefa-demo-1');
      await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/login')), p.click('button[type=submit]')]);

      const canvas = p.locator('.lf-qrl__stage canvas');
      const drawn = async () => {
        await p.locator('.lf-qrl__stage canvas[data-ready]').waitFor({ timeout: 20000 });
        await p.waitForFunction(() => [...document.querySelectorAll('.lf-poster__card canvas')].every((c) => c.dataset.ready), null, { timeout: 20000 });
      };
      const settle = () => p.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => null))));
      const pixels = () => canvas.evaluate((c) => c.toDataURL());
      /** 미리보기가 바뀔 때까지 */
      const changed = async (before) => { await p.waitForFunction((old) => { const c = document.querySelector('.lf-qrl__stage canvas'); return c?.dataset.ready && c.toDataURL() !== old; }, before, { timeout: 20000 }); };
      const download = async (name) => {
        const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.getByRole('button', { name }).click()]);
        const bytes = readFileSync(await d.path());
        if (process.env.E2E_SHOTS === '1') writeFileSync(`${artifacts}/314-${d.suggestedFilename()}`, bytes);
        return { file: d.suggestedFilename(), bytes };
      };
      /** 그림을 브라우저에서 풀어 크기를 재고, QR이 있는 오른쪽 아래만 절반 크기로 읽는다 */
      const scan = async (bytes, type) => {
        const img = await p.evaluate(async ({ data, type }) => {
          const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(data), (ch) => ch.charCodeAt(0))], { type }));
          const sx = bitmap.width / 2, sy = bitmap.height * 0.65, w = Math.floor((bitmap.width - sx) / 2), h = Math.floor((bitmap.height - sy) / 2);
          const c = new OffscreenCanvas(w, h), g = c.getContext('2d');
          g.drawImage(bitmap, sx, sy, bitmap.width - sx, bitmap.height - sy, 0, 0, w, h);
          return { size: [bitmap.width, bitmap.height], w, h, px: Array.from(g.getImageData(0, 0, w, h).data) };
        }, { data: bytes.toString('base64'), type });
        return { size: img.size.join('×'), text: jsQR(Uint8ClampedArray.from(img.px), img.w, img.h)?.data };
      };
      /** PDF의 쪽 크기(pt)와 바탕 그림(JPEG) · 벡터 QR */
      const openPdf = (pdf) => {
        const text = pdf.toString('latin1');
        const [, w, h] = /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(text);
        const len = Number(/\/DCTDecode \/Length (\d+)/.exec(text)[1]);
        const at = text.indexOf('stream\n', text.indexOf('/DCTDecode')) + 7;
        return { page: `${w}×${h}`, jpeg: pdf.subarray(at, at + len), vector: text.includes('\n1 g ') && text.includes('/PrintScaling /None') };
      };

      // ── 전시 편집에서 들어온다
      await p.goto(`${base}/studio/portfolio/exhibitions/${id}`);
      await p.getByRole('link', { name: 'Make an exhibition poster' }).click();
      await p.waitForURL((u) => u.search.includes('kind=poster') && u.search.includes(id));
      await p.getByRole('heading', { name: 'Make exhibition prints', level: 1 }).waitFor();
      await p.getByText('Opens without signing in').waitFor();
      await drawn();
      await p.getByText('A3 preview').waitFor();
      const url = await canvas.getAttribute('data-url');
      expect(new RegExp(`^${base}/r/[a-z2-9]{6,7}$`).test(url), `not a short address: ${url}`);
      expect((await canvas.getAttribute('data-template')) === 'photo', 'the big photo layout is not the default');
      if (process.env.E2E_SHOTS === '1') await p.screenshot({ path: `${artifacts}/314-photo-1440.png`, fullPage: true });

      // ── A3 · A2 파일: 실제 크기, QR이 읽힌다
      const png = await download('Download PNG');
      expect(/^lefa-poster-[a-z2-9]+-a3-297x420mm\.png$/.test(png.file), png.file);
      const shot = await scan(png.bytes, 'image/png');
      expect(shot.size === '2339×3307' && shot.text === url, `A3 PNG ${shot.size} reads ${shot.text}, want ${url}`);
      const a3 = openPdf((await download('Download PDF')).bytes);
      const a3shot = await scan(a3.jpeg, 'image/jpeg');
      expect(a3.page === '841.890×1190.551' && a3.vector && a3shot.text === url, `A3 PDF ${a3.page} ${a3.vector} ${a3shot.text}`);
      await p.getByRole('radio', { name: /^A2/ }).or(p.getByRole('button', { name: /^A2/ })).first().click();
      await p.getByText('A2 preview').waitFor();
      await drawn();
      const big = await download('Download PDF');
      expect(/-a2-420x594mm\.pdf$/.test(big.file), big.file);
      const a2 = openPdf(big.bytes);
      const a2shot = await scan(a2.jpeg, 'image/jpeg');
      expect(a2.page === '1190.551×1683.780' && a2shot.size === '3307×4677' && a2shot.text === url, `A2 PDF ${a2.page} ${a2shot.size} ${a2shot.text}`);

      // ── 양식 · 넣을 내용
      for (const [name, template] of [['Work collection', 'grid'], ['Mostly text', 'text'], ['Big photo', 'photo']]) {
        const before = await pixels();
        await p.locator('.lf-poster__card', { hasText: name }).click();
        await changed(before);
        expect((await canvas.getAttribute('data-template')) === template, `${name} did not pick ${template}`);
        if (process.env.E2E_SHOTS === '1') await canvas.screenshot({ path: `${artifacts}/314-preview-${template}.png` });
      }
      for (const name of ['Place and dates', 'Short introduction', 'Short address']) {
        const before = await pixels();
        await p.locator('.lf-poster__checks label', { hasText: name }).click();
        await changed(before);
      }

      // ── 방문자에게: QR의 주소가 관람 페이지를 연다. 비공개 작품은 데이터에 오지 않는다
      const anon = await b.newContext(); const q = ready(await anon.newPage());
      const res = await q.goto(url);
      expect(res.status() === 200 && new URL(q.url()).pathname === `/exhibitions/${id}`, `the code went to ${q.url()} (${res.status()})`);
      await anon.close();
      const data = (await Promise.all(loaded)).join('');
      expect(data.includes('E2E Clockwork zoo') && !data.includes('E2E poster secret') && !data.includes(secret), 'the private work leaks into the poster');

      // ── 접근성 · 휴대폰
      const audit = async (label) => {
        await settle();
        const r = await new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa']).analyze();
        expect(r.violations.length === 0, `axe ${label}: ${r.violations.map((v) => `${v.id} ${v.nodes[0]?.target}`).join(', ')}`);
      };
      for (const theme of ['light', 'dark']) {
        for (const [width, height] of [[1440, 900], [390, 844]]) {
          await p.emulateMedia({ colorScheme: theme });
          await p.setViewportSize({ width, height });
          await p.goto(`${base}/studio/portfolio/labels?kind=poster&id=${id}`);
          await drawn();
          await audit(`${theme} ${width}`);
          const over = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
          expect(over <= 0, `${width}px scrolls sideways by ${over}`);
          if (width === 390) {
            const small = (await p.evaluate(findSmallTargets)).filter((x) => !x.inline);
            expect(small.length === 0, `small targets: ${JSON.stringify(small)}`);
          }
          if (process.env.E2E_SHOTS === '1') await p.screenshot({ path: `${artifacts}/314-${theme}-${width}.png`, fullPage: true });
        }
      }

      // ── 한국어: 날짜 · 개인전 줄
      sql(`update exhibitions set title = '태엽 동물원', intro = '움직이는 기계 동물을 만나요. QR을 비추면 작품 이야기가 열려요.', venue = '서울 성수 · 작은창고 갤러리 1층' where id = '${id}'`);
      await ctx.addCookies([{ name: 'lefa_lang', value: 'ko', url: base }]);
      await p.setViewportSize({ width: 1440, height: 900 });
      await p.emulateMedia({ colorScheme: 'dark' });
      await p.goto(`${base}/studio/portfolio/labels?kind=poster&id=${id}`);
      await p.getByRole('heading', { name: '전시 인쇄물 만들기', level: 1 }).waitFor();
      await drawn();
      if (process.env.E2E_SHOTS === '1') {
        await p.screenshot({ path: `${artifacts}/314-ko-1440.png`, fullPage: true });
        await p.locator('.lf-poster__card', { hasText: '글자 중심' }).click();
        await p.waitForTimeout(500); await drawn();
        await canvas.screenshot({ path: `${artifacts}/314-ko-text.png` });
      }
      await ctx.clearCookies({ name: 'lefa_lang' });

      // ── 공개 전 전시 · 작품 없는 전시: 미리보기만, 사진 양식은 꺼진다. 남의 것 · 없는 id는 404
      await p.goto(`${base}/studio/portfolio/labels?kind=poster&id=${closed}`);
      await p.getByText('Not open to visitors yet').waitFor();
      await drawn();
      expect(await canvas.getAttribute('data-url') === null, 'a private exhibition got a short address');
      expect(await canvas.getAttribute('data-template') === 'text', 'an exhibition without works still offers a photo');
      expect(await p.locator('.lf-poster__card input:disabled').count() === 2, 'photo layouts are not disabled');
      expect(await p.getByRole('button', { name: 'Download PDF' }).count() === 0, 'a private exhibition can be downloaded');
      await audit('closed');
      await p.goto(`${base}/studio/portfolio/labels?kind=poster&id=00000000-0000-4000-8000-000000000000`);
      await p.getByText('Page not found').first().waitFor();

      expect(errors.length === 0, `page errors: ${errors.join(' | ')}`);
    } finally {
      await ctx.close();
      sql(`delete from short_links where target_kind = 'exhibition' and target_id in ('${id}', '${closed}')`);
      sql(`delete from exhibitions where id in ('${id}', '${closed}')`);
      sql(`delete from projects where id = '${secret}'`);
    }
  },
};
