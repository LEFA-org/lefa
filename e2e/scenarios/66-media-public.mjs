// Media Lab v2 공개 화면 (MLP01 ~ 03 · IA-01 ~ 03): 로그인 없이 소개 → 템플릿 목록 → 목적 필터 → 템플릿 상세, 버튼이 가는 곳(가입 뒤 새 미디어 · 샘플 체험),
// 그림이 실제 파일이고 재생 표시가 없다(진짜 영상이 없다), 없는 템플릿은 404, sitemap, 한국어, axe(다크 · 라이트, 심각 · 치명 0), 휴대폰 390px에서 가로로 넘치지 않는다.
// 꺼진 모습: E2E_MEDIA_V2=0 pnpm e2e:isolated --only 66-media-public (옛 소개 그대로, 템플릿 화면은 404, sitemap에 없음)
import { AxeBuilder } from '@axe-core/playwright';

const SLUGS = ['cinematic-reveal', 'satisfying-build', 'instructions-promo-light', 'technical-showcase-light'];
const NAMES = ['Cinematic Reveal', 'Satisfying Build', 'Instructions Promo Light', 'Technical Showcase Light'];
const PAGES = ['/tools/media', '/tools/media/templates', '/tools/media/templates/cinematic-reveal'];

export default {
  name: 'Media Lab v2 public pages: intro, templates with a purpose filter, a template, signed out',
  tags: ['media', 'seo', 'a11y'],
  async run({ b, base, expect, artifacts, ready }) {
    const on = process.env.E2E_MEDIA_V2 !== '0';
    const origin = new URL(base).origin;
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/66-${n}.png`, fullPage: true }); };
    const a11y = [];
    const axe = async (page, label) => {
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const h1 = async (page) => (await page.getByRole('heading', { level: 1 }).innerText()).replace(/\s+/g, ' ').trim();
    // 화면 안에서 옮겨 가면 주소가 먼저 바뀐다 — 제목이 바뀔 때까지 기다린다
    const heading = (page, name) => page.getByRole('heading', { level: 1, name, exact: true }).waitFor({ timeout: 15000 }).then(() => true, () => false);
    const href = (loc) => loc.getAttribute('href');
    const sitemap = async (page) => page.evaluate(async () => (await fetch('/sitemap.xml')).text());

    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.addCookies([{ name: 'lefa_theme', value: 'dark', url: base }]);
    const a = ready(await ctx.newPage());
    const errors = []; a.on('pageerror', (e) => errors.push(e.message));
    try {
      if (!on) {
        await a.goto(`${base}/tools/media`);
        expect(await h1(a) === 'Turn your build into posts and videos.', `with the switch off /tools/media shows “${await h1(a)}”`);
        for (const path of PAGES.slice(1)) { const r = await a.goto(`${base}${path}`); expect(r?.status() === 404, `${path} answered ${r?.status()} with the switch off`); }
        expect(!(await sitemap(a)).includes('/tools/media'), 'the sitemap lists Media Lab pages with the switch off');
        return;
      }

      // 1. 소개 (MLP01)
      const res = await a.goto(`${base}/tools/media`, { waitUntil: 'networkidle' });
      expect(res?.status() === 200, `/tools/media answered ${res?.status()}`);
      expect(await h1(a) === 'Turn your MOC into a reel.', `the intro headline is “${await h1(a)}”`);
      const create = await href(a.getByRole('link', { name: 'Create video' }).first());
      expect(create === `/signup?next=${encodeURIComponent('/studio/media/new')}`, `Create video goes to ${create}`);
      expect(await href(a.getByRole('link', { name: 'Try the sample' })) === '/tools/media/try', 'Try the sample does not open the sample try-out');
      for (const h of ['Four ways to show a build', 'Upload, customise, export', 'Quick Create', 'Advanced editor', 'Before you start', 'Ready to make your first one?']) {
        expect(await a.getByRole('heading', { name: h, exact: true }).count() === 1, `no “${h}” section`);
      }
      for (const n of NAMES) expect(await a.getByRole('heading', { name: n, exact: true }).count() === 1, `the intro has no ${n} card`);
      expect(/Free plan limits: \d+ videos and \d+ images a month/.test(await a.getByTestId('media-free-limits').innerText()), 'no free limits line');
      // 그림은 실제 파일이다 (깨진 그림이 없다), 영상이 없으니 재생 표시도 없다, 가짜 숫자가 없다
      await a.locator('main img').evaluateAll((xs) => Promise.all(xs.map((x) => { x.loading = 'eager'; return x.decode().catch(() => {}); }))); // 아래쪽 그림은 lazy라 화면에 닿기 전엔 안 읽는다
      const imgs = await a.locator('main img').evaluateAll((xs) => xs.map((x) => ({ src: x.getAttribute('src'), ok: x.complete && x.naturalWidth > 0 })));
      expect(imgs.length >= 7 && imgs.every((x) => x.ok && x.src.startsWith('/media-lab/')), `the pictures did not all load: ${JSON.stringify(imgs.filter((x) => !x.ok))}`);
      expect(await a.locator('main .lf-mlp__card [class*="play"], main .lf-mlp__stack [class*="play"]').count() === 0, 'a still image carries a play badge');
      const text = await a.locator('main').innerText();
      for (const bad of [/\d+\s*(views|likes|followers)/i, /coming soon/i]) expect(!bad.test(text), `the intro shows ${bad}`);
      expect(await a.locator('meta[name="robots"][content*="noindex"]').count() === 0, 'the intro is noindex');
      await axe(a, 'dark /tools/media'); await shot(a, 'intro-dark');

      // 2. 템플릿 목록 (MLP02) → 목적 필터
      await a.getByRole('link', { name: 'See all templates' }).click(); await a.waitForURL(/\/tools\/media\/templates$/);
      expect(await heading(a, 'Pick a place to start'), `the templates headline is “${await h1(a)}”`);
      const cards = a.getByTestId('media-templates').locator('article');
      expect(await cards.count() === 8, `${await cards.count()} template cards`); // 기본 4종 + 디렉터 레시피 4종 (영상 연출 3.2)
      const filters = a.getByRole('navigation', { name: 'Filter by purpose' });
      expect(await filters.getByRole('link', { name: 'All', exact: true }).getAttribute('aria-current') === 'true', 'All is not marked');
      await filters.getByRole('link', { name: 'Build', exact: true }).click(); await a.waitForURL(/purpose=build/);
      await a.waitForFunction(() => document.querySelectorAll('[data-testid=media-templates] article').length === 2);
      expect(await cards.first().getByRole('heading').innerText() === 'Satisfying Build', 'the Build filter does not show Satisfying Build');
      expect(await cards.nth(1).getByRole('heading').innerText() === 'Assembly Preview', 'the Build filter does not show Assembly Preview');
      expect(await filters.getByRole('link', { name: 'Build', exact: true }).getAttribute('aria-current') === 'true', 'the Build chip is not marked');
      await filters.getByRole('link', { name: 'Technical', exact: true }).click(); await a.waitForURL(/purpose=technical/);
      await a.waitForFunction(() => document.querySelector('[data-testid=media-templates] article h2')?.textContent === 'Technical Showcase Light');
      await filters.getByRole('link', { name: 'All', exact: true }).click(); await a.waitForURL(/\/templates$/);
      await a.waitForFunction(() => document.querySelectorAll('[data-testid=media-templates] article').length === 8);
      const use = await href(a.getByRole('link', { name: 'Use template: Instructions Promo Light' }));
      expect(use === `/signup?next=${encodeURIComponent('/studio/media/new?template=instructions-promo-light')}`, `Use template goes to ${use}`);
      // 주소로 바로 열어도 필터가 걸려 있다 (서버가 그린 첫 화면)
      await a.goto(`${base}/tools/media/templates?purpose=instructions`);
      expect(await cards.count() === 1 && await cards.first().getByRole('heading').innerText() === 'Instructions Promo Light', 'opening ?purpose=instructions does not filter');
      await a.goto(`${base}/tools/media/templates`, { waitUntil: 'networkidle' });
      await axe(a, 'dark /tools/media/templates'); await shot(a, 'templates-dark');

      // 3. 템플릿 상세 (MLP03)
      await a.getByRole('heading', { name: 'Cinematic Reveal' }).getByRole('link').click(); await a.waitForURL(/\/templates\/cinematic-reveal$/);
      expect(await heading(a, 'Cinematic Reveal'), `the template page headline is “${await h1(a)}”`);
      const scenes = a.getByRole('region', { name: 'Scenes' }).locator('li');
      expect(await scenes.count() === 3 && (await scenes.first().innerText()).includes('Orbit'), 'the scenes are not listed');
      expect((await a.getByRole('region', { name: 'What it needs' }).innerText()).includes('Music isn’t included'), 'the music note is missing');
      expect((await a.getByRole('list', { name: 'Output' }).innerText()).includes('9:16'), 'no output sizes');
      const useThis = await href(a.getByRole('link', { name: 'Use this template' }));
      expect(useThis === `/signup?next=${encodeURIComponent('/studio/media/new?template=cinematic-reveal')}`, `Use this template goes to ${useThis}`);
      expect(await href(a.getByRole('link', { name: 'Try it with the sample' })) === '/tools/media/try', 'Try it with the sample does not open the try-out');
      expect(await a.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Templates' }).count() === 1, 'no way back to the templates');
      expect(/Cinematic Reveal/.test(await a.title()), `the page title is ${await a.title()}`);
      await axe(a, 'dark /tools/media/templates/cinematic-reveal'); await shot(a, 'detail-dark');
      // 샘플 체험이 실제로 열린다
      await a.getByRole('link', { name: 'Try it with the sample' }).click(); await a.waitForURL(/\/tools\/media\/try/);
      await a.getByTestId('sample-tries').waitFor({ timeout: 30000 }).catch(() => a.getByText('No sample builds right now').waitFor());

      // 없는 템플릿은 404, sitemap에 공개 화면이 모두 있다
      const missing = await a.goto(`${base}/tools/media/templates/no-such-template`);
      expect(missing?.status() === 404, `an unknown template answered ${missing?.status()}`);
      const xml = await sitemap(a);
      for (const p of ['/tools/media', '/tools/media/templates', ...SLUGS.map((s) => `/tools/media/templates/${s}`)]) expect(xml.includes(`<loc>${origin}${p}</loc>`), `the sitemap misses ${p}`);
      expect(!errors.length, `page errors: ${errors.join(' | ')}`);
    } finally { await ctx.close(); }

    // 4. 라이트 테마
    const light = await b.newContext({ viewport: { width: 1440, height: 900 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    for (const path of PAGES) { await l.goto(`${base}${path}`, { waitUntil: 'networkidle' }); await axe(l, `light ${path}`); }
    await shot(l, 'detail-light');
    await light.close();

    // 5. 한국어 (브라우저 언어)
    const ko = await b.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 } }); const k = ready(await ko.newPage());
    await k.goto(`${base}/tools/media/templates`);
    expect(await h1(k) === '시작할 곳을 고르세요', `the Korean templates headline is “${await h1(k)}”`);
    await k.goto(`${base}/tools/media`);
    expect(await h1(k) === '내 MOC를 릴스로.', `the Korean intro headline is “${await h1(k)}”`);
    await ko.close();

    // 6. 휴대폰 (390px): 가로로 넘치지 않는다, 필터와 버튼이 보인다
    const phone = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    const over = {};
    for (const path of PAGES) {
      await m.goto(`${base}${path}`, { waitUntil: 'networkidle' });
      over[path] = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      await shot(m, `phone-${path.split('/').pop()}`);
    }
    expect(await m.getByRole('link', { name: 'Use this template' }).isVisible(), 'Use this template is hidden on a phone');
    await m.goto(`${base}/tools/media/templates`);
    expect(await m.getByRole('navigation', { name: 'Filter by purpose' }).getByRole('link', { name: 'Technical', exact: true }).isVisible(), 'the purpose filter is cut off on a phone');
    await phone.close();
    for (const [path, px] of Object.entries(over)) expect(px <= 1, `${path} is ${px}px wider than the phone`);
    expect(!a11y.length, `accessibility problems:\n${a11y.join('\n')}`);
  },
};
