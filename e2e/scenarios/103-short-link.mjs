// 영상 엔딩의 짧은 주소 /r/<slug> (ML-106, MEDIA_LAB_V2): 내 작품(E2E Car — 10번에서 공개)으로 새 프로젝트 → Quick Create 미리보기의 마지막 프레임 주소 줄이
// "View on Lefa" + <이 사이트 호스트>/r/<slug>(6~7자, 헷갈리는 0 · o · 1 · l 없음) → 그 주소는 302(no-store · noindex)로 작품 화면, robots.txt가 /r/을 막는다 →
// 작품을 비공개로 내리면 /r/<slug>는 보통의 Page not found(404, 없는 slug와 같다)이고 다시 불러온 미리보기에서 주소 줄이 사라진다 → 다시 공개하면 같은 slug가 다시 작품으로 →
// 다른 계정은 이 프로젝트를 열 수 없고(404) 작품의 줄은 주인 것 하나뿐 → Page not found 화면 axe(다크 · 라이트) · 휴대폰 390px(넘치지 않음 · 버튼 44px). 끝나면 프로젝트를 지운다
import { execFileSync } from 'node:child_process';
import { AxeBuilder } from '@axe-core/playwright';
import { publishProject } from '../lib.mjs';

const RUN = Date.now().toString(36);
export default {
  name: 'Media Lab short link: the ending shows <host>/r/<slug>, it redirects to the public work, unpublishing makes it a plain not found page and hides the line, republishing brings the same slug back',
  tags: ['media', 'seo', 'a11y', 'mobile'],
  async run({ p, b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/103-${n}.png`, fullPage: true }); };
    const a11y = [];
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const preview = (page) => page.getByTestId('quick-preview');
    const host = new URL(base).host;
    const SHORT = new RegExp(`^${host.replace(/[.]/g, '\\.')}/r/([a-km-np-z2-9]{6,7})$`);
    const sql = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-Atc', q]).toString().trim();

    /** 마지막 프레임의 글자들 (미리보기가 evaluate()한 그대로, 줄 나눈 것) */
    const endingTexts = async (page) => {
      const last = Number(await page.locator('.lf-mq-transport__scrub').getAttribute('max'));
      await page.locator('.lf-mq-transport__scrub').evaluate((el, v) => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true }));
      }, last);
      await page.waitForFunction((n) => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-frame') === String(n), last, { timeout: 15000 });
      return page.locator('.lf-mq-preview__texts li').evaluateAll((els) => els.map((e) => [...e.querySelectorAll('.lf-mle-txt-lines > div')].map((d) => d.textContent)));
    };
    /** 주소 줄의 주소 (없으면 null) */
    const addressLine = async (page) => {
      const lines = (await endingTexts(page)).find((l) => l[0] === 'View on Lefa');
      return lines ? lines.slice(1).join('') : null;
    };

    // 1. 프로젝트: E2E Car · Showcase · 9:16 → Quick Create
    await p.goto(`${base}/studio/media/new`);
    await h1(p).filter({ hasText: 'What do you want to start from?' }).waitFor();
    await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.getByRole('radio', { name: /^Showcase/ }).check({ force: true });
    await p.getByRole('button', { name: 'Continue' }).click();
    await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
    await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
    const title = `E2E Car · Short link ${RUN}`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/check$/);
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const quickUrl = `${base}/studio/media/projects/${id}/quick`;
    const openQuick = async () => {
      await p.goto(quickUrl); await h1(p).filter({ hasText: title }).waitFor();
      await preview(p).waitFor();
      await p.locator('.lf-mq-preview__cover').waitFor({ state: 'detached', timeout: 60000 });
    };
    await openQuick();

    // 2. 엔딩의 주소 줄은 짧은 주소
    const address = await addressLine(p);
    expect(address && SHORT.test(address), `the ending's address line reads ${address}`);
    const slug = SHORT.exec(address)[1];
    await shot(p, 'ending');

    // 3. 302 (저장하지 않음 · 색인하지 않음) → 작품 화면. robots.txt가 /r/을 막는다
    const anon = await b.newContext({ viewport: { width: 1280, height: 900 } }); const a = ready(await anon.newPage());
    const res = await anon.request.get(`${base}/r/${slug}`, { maxRedirects: 0 });
    expect(res.status() === 302, `/r/${slug} answered ${res.status()}`);
    const location = res.headers().location ?? '';
    const workId = /^\/projects\/([0-9a-f-]{36})$/.exec(location)?.[1];
    expect(!!workId, `/r/${slug} goes to ${location}`);
    expect(res.headers()['cache-control'] === 'no-store', `the redirect is cacheable: ${res.headers()['cache-control']}`);
    expect(/noindex/.test(res.headers()['x-robots-tag'] ?? ''), 'the redirect has no X-Robots-Tag noindex');
    expect(!res.headers()['set-cookie'], 'the redirect sets a cookie');
    await a.goto(`http://${address}`);
    await a.waitForURL(`${base}/projects/${workId}`); await h1(a).filter({ hasText: 'E2E Car' }).first().waitFor({ timeout: 15000 });
    expect((await (await anon.request.get(`${base}/robots.txt`)).text()).includes('Disallow: /r/'), 'robots.txt does not keep crawlers out of /r/');
    // 작품 하나에 줄 하나, 주인의 것 (다시 불러와도 늘지 않는다)
    await openQuick();
    expect(await addressLine(p) === address, 'the address changed on reload');
    expect(sql(`select count(*) || ':' || bool_and(s.owner_id = w.owner_id) from short_links s join projects w on w.id = s.work_id where s.work_id = '${workId}'`) === '1:true', 'the work does not have exactly one short link owned by its owner');

    // 4. 작품을 비공개로 → /r/<slug>는 없는 slug와 같은 404, 미리보기의 주소 줄이 사라진다
    const workUrl = `${base}/studio/projects/${workId}?tab=publish`;
    const pick = (group, name) => p.getByRole('radiogroup', { name: group }).locator('label.ult-choice').filter({ has: p.getByRole('radio', { name, exact: true }) }).click();
    await p.goto(workUrl);
    await p.getByRole('radiogroup', { name: 'Who can see it' }).waitFor({ timeout: 10000 });
    await pick('Who can see it', 'Private');
    await p.getByRole('radiogroup', { name: 'When you publish' }).waitFor({ timeout: 10000 });
    try {
      const gone = await a.goto(`${base}/r/${slug}`);
      expect(gone?.status() === 404, `/r/${slug} answered ${gone?.status()} after unpublishing`);
      await a.getByText('Page not found').first().waitFor({ timeout: 10000 });
      expect(!(await a.locator('body').innerText()).includes('E2E Car'), 'the not found page names the work');
      const unknown = await a.goto(`${base}/r/zzzzzz`);
      expect(unknown?.status() === 404, `an unknown slug answered ${unknown?.status()}`);
      await a.getByText('Page not found').first().waitFor({ timeout: 10000 });
      await a.goto(`${base}/r/${slug}`); await a.getByText('Page not found').first().waitFor();
      await axe(a, 'dark not found');
      await shot(a, 'not-found');
      const light = await b.newContext({ viewport: { width: 1280, height: 900 } });
      await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
      const l = ready(await light.newPage());
      await l.goto(`${base}/r/${slug}`); await l.getByText('Page not found').first().waitFor();
      await axe(l, 'light not found');
      await light.close();
      const phone = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const m = ready(await phone.newPage());
      await m.goto(`${base}/r/${slug}`); await m.getByText('Page not found').first().waitFor(); await settle(m);
      const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(over <= 1, `the not found page is ${over}px wider than the phone`);
      const btn = await m.getByRole('link', { name: 'Go to Explore' }).evaluate((e) => e.getBoundingClientRect().height);
      expect(btn >= 44, `"Go to Explore" is ${btn}px tall on the phone`);
      await axe(m, 'phone not found');
      await phone.close();
      // 다시 불러온 미리보기: 주소 줄이 없다
      await openQuick();
      expect(await addressLine(p) === null, 'the address line is still in the ending after unpublishing');
    } finally {
      await p.goto(workUrl);
      await p.getByRole('radiogroup', { name: 'When you publish' }).waitFor({ timeout: 10000 });
      await pick('When you publish', 'Public');
      await publishProject(p);
    }

    // 5. 다시 공개 → 같은 slug가 다시 작품으로, 미리보기의 줄도 같은 주소
    const back = await anon.request.get(`${base}/r/${slug}`, { maxRedirects: 0 });
    expect(back.status() === 302 && back.headers().location === `/projects/${workId}`, `after republishing /r/${slug} answered ${back.status()} → ${back.headers().location}`);
    await openQuick();
    expect(await addressLine(p) === address, 'a different address after republishing');
    await anon.close();

    // 6. 다른 계정은 이 프로젝트를 열 수 없고(404), 작품의 줄은 그대로 주인의 것 하나
    const other = await b.newContext({ viewport: { width: 1440, height: 900 } }); const q = ready(await other.newPage());
    await q.goto(`${base}/login`); await q.fill('input[name=email]', 'samples@lefa.local'); await q.fill('input[name=password]', 'lefa-demo-1');
    await Promise.all([q.waitForURL((u) => !u.pathname.startsWith('/login')), q.click('button[type=submit]')]);
    await q.goto(quickUrl); await q.getByText('Page not found').first().waitFor({ timeout: 10000 });
    await q.goto(`${base}/studio/media/projects/${id}/edit`); await q.getByText('Page not found').first().waitFor({ timeout: 10000 });
    await other.close();
    expect(sql(`select count(*) || ':' || bool_and(s.owner_id = w.owner_id) from short_links s join projects w on w.id = s.work_id where s.work_id = '${workId}'`) === '1:true', 'another account changed the work’s short links');

    // 7. 정리
    await p.goto(`${base}/studio/media/projects/${id}`); await h1(p).filter({ hasText: title }).waitFor();
    await p.getByRole('button', { name: 'Delete' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
    await p.waitForURL(/\/studio\/media$/);

    expect(!a11y.length, `accessibility problems:\n${a11y.join('\n')}`);
  },
};
