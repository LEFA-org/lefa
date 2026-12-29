// 링크 공개 (S1): Studio에서 Link-only를 골라 공개 → 주소로는 누구나 열리고(noindex) Explore · 검색 · sitemap에는 없다 →
// Public으로 바꾸면 나온다 → Private(공개 내리기)와 지운 뒤에는 주소도 404 · noindex (SHW-04),
// 방문자 브라우저가 받아 둔 사진 · 공유 카드도 다시 묻고 막힌다 (R12)
import { fileURLToPath } from 'node:url';
import { confirmDialog, createWork, editorTab, publishProject } from '../lib.mjs';
const photo = fileURLToPath(new URL('../../apps/worker/seed/photos/00.jpg', import.meta.url));
const shot = async (p, n) => { if (process.env.E2E_SHOTS === '1') await p.screenshot({ path: `${process.env.E2E_ARTIFACTS ?? '.e2e-artifacts'}/46-${n}.png` }); };
export default {
  name: 'a link-only project opens by its address but stays out of lists and the sitemap',
  tags: ['studio', 'seo'],
  async run({ p, b, base, ready, expect }) {
    const title = `E2E Link Only ${Date.now().toString(36)}`;
    // 새 작품은 사진·3D 탭에 내린다 (Studio IA v2) — 사진도 거기서 올린다
    await createWork(p, { base, title: title });
    const id = p.url().split('?')[0].split('/').pop(); const page = `${base}/projects/${id}`;
    await p.setInputFiles('input[type=file][accept^="image/jpeg"][multiple]', photo);
    await p.locator('.lf-sc__row[data-cover]').waitFor({ state: 'attached', timeout: 10000 });

    // 공개 전에 Link-only를 고르고 공개한다
    const pick = (group, name) => p.getByRole('radiogroup', { name: group }).locator('label.ult-choice').filter({ has: p.getByRole('radio', { name, exact: true }) }).click();
    const choose = async (group, name) => {
      await pick(group, name);
      await p.getByRole('radiogroup', { name: group }).getByRole('radio', { name, exact: true }).and(p.locator(':checked')).waitFor({ state: 'attached', timeout: 8000 });
    };
    await editorTab(p, 'Publish');
    await choose('When you publish', 'Link-only');
    await publishProject(p);
    await p.getByRole('radiogroup', { name: 'Who can see it' }).waitFor({ timeout: 8000 });
    expect(await p.getByText('Anyone with the link can see this work', { exact: true }).isVisible(), 'the panel does not say who can see it');
    // 꺼진 화면의 Overview "Publishing" 요약에도 그대로 (작업실은 이 요약 대신 게시 확인 화면을 쓴다)
    const facts = p.locator('section[aria-label=Publishing]');
    if (await facts.count()) expect(await facts.getByText('Anyone with the link', { exact: true }).count() === 1, 'the publishing summary does not say who can see it');
    expect(await p.getByText('Link-only', { exact: true }).first().isVisible(), 'no Link-only badge in the editor');
    await p.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(base).origin });
    await p.getByRole('button', { name: 'Copy the link' }).click();
    await p.getByText('Link copied').first().waitFor({ timeout: 5000 });
    expect(await p.evaluate(() => navigator.clipboard.readText()) === page, 'Copy the link copied something else');
    await shot(p, 'editor');
    await p.goto(`${base}/studio/projects?status=published`, { waitUntil: 'networkidle' });
    expect(await p.locator('tr', { hasText: title }).getByText('Link-only', { exact: true }).count() === 1, 'the Studio list has no Link-only badge');

    // 로그인하지 않은 사람: 주소로는 열리고 noindex, 목록 · 검색 · sitemap에는 없다
    const anonCtx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const anon = ready(await anonCtx.newPage());
    const robots = async () => anon.locator('meta[name="robots"]').getAttribute('content').catch(() => null);
    const listed = async () => {
      await anon.goto(`${base}/explore?view=gallery&sort=recent`, { waitUntil: 'networkidle' });
      const inGallery = await anon.getByText(title, { exact: true }).count() > 0;
      await anon.goto(`${base}/search?q=${encodeURIComponent(title)}&tab=projects`, { waitUntil: 'networkidle' });
      const inSearch = await anon.getByText(title, { exact: true }).count() > 0;
      const inSitemap = (await (await anon.request.get(`${base}/sitemap.xml`)).text()).includes(`/projects/${id}<`);
      return { inGallery, inSearch, inSitemap };
    };
    const r = await anon.goto(page);
    expect(r.status() === 200, `the link-only page answered ${r.status()}`);
    await anon.getByRole('heading', { name: title }).waitFor({ timeout: 8000 });
    expect(await robots() === 'noindex', 'the link-only page is indexable');
    await shot(anon, 'visitor');
    expect(JSON.stringify(await listed()) === JSON.stringify({ inGallery: false, inSearch: false, inSitemap: false }), 'link-only work shows up in a list or the sitemap');
    const txt = await (await anon.request.get(`${base}/robots.txt`)).text();
    expect(txt.includes('Sitemap: ') && txt.includes('Disallow: /studio'), 'robots.txt is missing the sitemap or the private paths');

    // Public으로 바꾸면 목록 · 검색 · sitemap에 나오고 색인된다
    await p.goto(`${base}/studio/projects/${id}?tab=publish`);
    await choose('Who can see it', 'Public');
    await p.getByText('Now public').first().waitFor({ timeout: 5000 });
    expect(JSON.stringify(await listed()) === JSON.stringify({ inGallery: true, inSearch: true, inSitemap: true }), 'public work is missing from a list or the sitemap');
    await anon.goto(page);
    expect(await robots() === null, 'the public page says noindex');

    // 방문자 브라우저가 사진과 공유 카드를 받아 둔다 (캐시에 남는다)
    await anon.goto(page, { waitUntil: 'networkidle' });
    const src = await anon.locator('img[src^="/files/media/"]').first().getAttribute('src');
    const card = `/og/projects/${id}.png`;
    const cached = () => anon.evaluate(async ([photo, og]) => {
      const a = await fetch(photo); const b = await fetch(og);
      return { photo: a.status, card: b.headers.get('etag') };
    }, [src, card]);
    const before = await cached();
    expect(before.photo === 200 && !!before.card, `the public photo or card is missing: ${JSON.stringify(before)}`);

    // Private = 공개 내리기: 주소도 없는 것처럼. 지워도 404
    await p.goto(`${base}/studio/projects/${id}?tab=publish`);
    await pick('Who can see it', 'Private'); // 공개를 내리면 고르기가 "When you publish"로 돌아간다
    await p.getByRole('radiogroup', { name: 'When you publish' }).waitFor({ timeout: 8000 });
    const status = async () => (await anon.request.get(page)).status();
    expect(await status() === 404, 'the unpublished page is still there');
    await anon.goto(page);
    expect(await anon.locator('meta[name="robots"][content="noindex"]').count() > 0, 'the 404 page does not say noindex');
    const after = await cached(); // 같은 브라우저 · 같은 주소 — 캐시에 기대지 않고 새 답을 받아야 한다
    expect(after.photo === 404, `the browser still shows the cached photo (${after.photo})`);
    expect(after.card !== before.card, 'the browser still shows the old share card');
    expect(!(await (await anon.request.get(`${base}/sitemap.xml`)).text()).includes(`/projects/${id}<`), 'the sitemap still lists the private work');
    await p.goto(`${base}/studio/projects/${id}?tab=publish`);
    await p.getByRole('region', { name: 'Delete work' }).getByRole('button', { name: 'Delete' }).click();
    await Promise.all([p.waitForURL(/\/studio\/projects\?deleted=1/, { timeout: 10000 }), confirmDialog(p)]);
    expect(await status() === 404, 'the deleted page is still there');
    await anonCtx.close();
  },
};
