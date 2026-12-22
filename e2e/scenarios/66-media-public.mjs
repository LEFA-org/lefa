// Media Lab v2 공개 화면 (MLP01 ~ 03 · IA-01 ~ 03): 로그인 없이 소개 → 템플릿 목록 → 목적 필터 → 템플릿 상세, 버튼이 가는 곳(가입 뒤 새 미디어 · 샘플 체험),
// 그림이 실제 파일이고 재생 표시가 없다(진짜 영상이 없다), 없는 템플릿은 404, sitemap, 한국어, axe(다크 · 라이트, 심각 · 치명 0), 휴대폰 390px에서 가로로 넘치지 않는다.
// 꺼진 모습: E2E_MEDIA_V2=0 pnpm e2e:isolated --only 66-media-public (옛 소개 그대로, 템플릿 화면은 404, sitemap에 없음)
import { AxeBuilder } from '@axe-core/playwright';
import { TPL_V3 } from '../lib.mjs';
// 공개 템플릿 목록의 모습: 템플릿 개편(V3) 꺼짐 = Cinematic Assembly · 쇼케이스 + 레시피 2종, 켬 = 거기에 6종(분해 · 반복 · 조립 · 스토리 · 시네마틱 · 디테일)이 더해진다
// (설명서 홍보 둘 — Instructions Promo · Instructions Teaser — 은 Cinematic Assembly로 대체해 목록에서 뺐다: 예전 11종 → 10종). 목록 맨 앞은 Cinematic Assembly
const CARDS = TPL_V3 ? 12 : 6, BUILD = TPL_V3 ? ['Cinematic Assembly', 'Exploded Assembly', 'Dynamic Assembly', 'Assembly Preview', 'Satisfying Build', 'Build Story'] : ['Cinematic Assembly', 'Exploded Assembly', 'Dynamic Assembly', 'Assembly Preview'];

// 템플릿 통합 A: 기본 템플릿은 쇼케이스 · Cinematic Assembly (Satisfying Build · Technical Showcase Light · 설명서 홍보 둘은 지웠다 — 옛 주소는 옮겨 간 템플릿으로)
const SLUGS = ['cinematic-reveal', 'cinematic-assembly'];
const NAMES = ['Cinematic Showcase', 'Cinematic Assembly'];
const PAGES = ['/tools/media', '/tools/media/templates', '/tools/media/templates/cinematic-reveal'];
// 템플릿 넷의 한국어 · 일본어 이름 (목록 순서 — Cinematic Assembly, 쇼케이스, 모델 투어, 조립 미리보기)
const LOCAL_NAMES = {
  // 템플릿 통합 B: Hero Reveal · Detail Shorts · Gallery Walk = 모델 투어. 설명서 홍보는 Cinematic Assembly(목록 맨 앞)로 대체했다
  ko: ['시네마틱 조립', '퍼져서 조립', '다이내믹 조립', '시네마틱 쇼케이스', '모델 투어', '조립 미리보기'],
  ja: ['シネマティック組み立て', '広がって組み立て', 'ダイナミック組み立て', 'シネマティックショーケース', 'モデルツアー', '組み立てプレビュー'],
};
const TOUR = 4; // LOCAL_NAMES에서 모델 투어의 자리
// 템플릿 개편(V3)이 켜지면 6종이 더해진다 (목록 순서: 분해 · 반복 · 조립 · 스토리 · 시네마틱 · 디테일)
if (TPL_V3) {
  LOCAL_NAMES.ko.push('분해 뷰', '무한 루프', '차곡차곡 조립', '빌드 스토리', '시네마틱', '디테일 에디트');
  LOCAL_NAMES.ja.push('分解ビュー', '無限ループ', 'コツコツ組み立て', 'ビルドストーリー', 'シネマティック', 'ディテールエディット');
}
const TRADEMARK = {
  en: 'LEGO® is a trademark of the LEGO Group, which doesn’t sponsor or endorse Lefa.',
  ko: 'LEGO®는 LEGO Group의 상표이며, LEGO Group은 Lefa를 후원하거나 보증하지 않아요.',
  ja: 'LEGO® は LEGO Group の商標です。LEGO Group は Lefa を後援・推奨していません。',
};

export default {
  name: 'Media Lab v2 public pages: intro, templates with a purpose filter, a template, signed out',
  tags: ['media', 'seo', 'a11y', 'tplmerge'],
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
    const trademark = async (page, lang) => (await page.getByTestId('lego-trademark').innerText()).trim() === TRADEMARK[lang];
    const description = (page) => page.locator('meta[name="description"]').getAttribute('content');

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
      for (const h of ['Four ways to show a build', 'Upload, customise, export', 'Template', 'Advanced editor', 'Before you start', 'Ready to make your first one?']) {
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
      expect(await trademark(a, 'en'), 'the intro has no LEGO trademark line');
      await axe(a, 'dark /tools/media'); await shot(a, 'intro-dark');

      // 2. 템플릿 목록 (MLP02) → 목적 필터
      await a.getByRole('link', { name: 'See all templates' }).click(); await a.waitForURL(/\/tools\/media\/templates$/);
      expect(await heading(a, 'Pick a place to start'), `the templates headline is “${await h1(a)}”`);
      const cards = a.getByTestId('media-templates').locator('article');
      expect(await cards.count() === CARDS, `${await cards.count()} template cards (want ${CARDS})`); // Cinematic Assembly · 쇼케이스 + 디렉터 레시피 2종(모델 투어 · 조립 미리보기), V3는 6종 더 (설명서 홍보 둘은 대체되어 없다)
      const filters = a.getByRole('navigation', { name: 'Filter by purpose' });
      expect(await filters.getByRole('link', { name: 'All', exact: true }).getAttribute('aria-current') === 'true', 'All is not marked');
      await filters.getByRole('link', { name: 'Build', exact: true }).click(); await a.waitForURL(/purpose=build/);
      await a.waitForFunction((n) => document.querySelectorAll('[data-testid=media-templates] article').length === n, BUILD.length);
      expect(JSON.stringify(await cards.getByRole('heading').allInnerTexts()) === JSON.stringify(BUILD), `the Build filter shows ${await cards.getByRole('heading').allInnerTexts()} (want ${BUILD})`);
      expect(await filters.getByRole('link', { name: 'Build', exact: true }).getAttribute('aria-current') === 'true', 'the Build chip is not marked');
      // 'Technical' 칩은 없다 (V3의 분해 보기는 '전체'에서만 보인다). 설명서 홍보를 Cinematic Assembly(빌드)로 대체해 'Instructions' 칩도 뺐다 (media-templates-public MEDIA_TEMPLATE_PURPOSES)
      expect(await filters.getByRole('link', { name: 'Instructions', exact: true }).count() === 0, 'the Instructions chip is still there');
      expect(await filters.getByRole('link', { name: 'Technical', exact: true }).count() === 0, 'the Technical chip is still there');
      await filters.getByRole('link', { name: 'All', exact: true }).click(); await a.waitForURL(/\/templates$/);
      await a.waitForFunction((n) => document.querySelectorAll('[data-testid=media-templates] article').length === n, CARDS);
      const use = await href(a.getByRole('link', { name: 'Use template: Cinematic Assembly' }));
      expect(use === `/signup?next=${encodeURIComponent('/studio/media/new?template=cinematic-assembly')}`, `Use template goes to ${use}`);
      // 지운 설명서 홍보는 목록에 없다 (예전 Instructions Promo · Instructions Teaser 카드)
      expect(await a.getByRole('heading', { name: /^Instructions (Promo|Teaser)$/ }).count() === 0 && await a.getByRole('link', { name: /^Use template: Instructions/ }).count() === 0, 'a retired Instructions template is still on the templates page');
      // 주소로 바로 열어도 필터가 걸려 있다 (서버가 그린 첫 화면) — 예전 ?purpose=instructions 자리는 ?purpose=build
      await a.goto(`${base}/tools/media/templates?purpose=build`);
      expect(await cards.count() === BUILD.length && await cards.first().getByRole('heading').innerText() === 'Cinematic Assembly', 'opening ?purpose=build does not filter');
      await a.goto(`${base}/tools/media/templates`, { waitUntil: 'networkidle' });
      expect(await trademark(a, 'en'), 'the templates page has no LEGO trademark line');
      const desc = await description(a);
      expect(!/LEGO|four/i.test(desc ?? ''), `the templates description says “${desc}”`);
      await axe(a, 'dark /tools/media/templates'); await shot(a, 'templates-dark');

      // 3. 템플릿 상세 (MLP03)
      await a.getByRole('heading', { name: 'Cinematic Showcase' }).getByRole('link').click(); await a.waitForURL(/\/templates\/cinematic-reveal$/);
      expect(await heading(a, 'Cinematic Showcase'), `the template page headline is “${await h1(a)}”`);
      const scenes = a.getByRole('region', { name: 'Scenes' }).locator('li');
      expect(await scenes.count() === 3 && (await scenes.first().innerText()).includes('Opening'), 'the scenes are not listed');
      // 장면 설명은 문장 꼴 (영어도): 이름 · 시간 · 문장
      expect((await scenes.first().innerText()).includes('Turns slowly and shows the work name.'), `the scene line is not a sentence: ${await scenes.first().innerText()}`);
      expect((await a.getByRole('region', { name: 'What it needs' }).innerText()).includes('Music isn’t included'), 'the music note is missing');
      expect((await a.getByRole('list', { name: 'Output' }).innerText()).includes('9:16'), 'no output sizes');
      const useThis = await href(a.getByRole('link', { name: 'Use this template' }));
      expect(useThis === `/signup?next=${encodeURIComponent('/studio/media/new?template=cinematic-reveal')}`, `Use this template goes to ${useThis}`);
      expect(await href(a.getByRole('link', { name: 'Try it with the sample' })) === '/tools/media/try', 'Try it with the sample does not open the try-out');
      expect(await a.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Templates' }).count() === 1, 'no way back to the templates');
      expect(/Cinematic Showcase/.test(await a.title()), `the page title is ${await a.title()}`);
      expect(await trademark(a, 'en'), 'the template page has no LEGO trademark line');
      await axe(a, 'dark /tools/media/templates/cinematic-reveal'); await shot(a, 'detail-dark');
      // Cinematic Assembly 상세: 장면 셋 (Hook · Assembly · Reveal) · 필요한 것 · 가입 뒤 이 템플릿으로 (목록 맨 앞 템플릿 — 모델 프로젝트의 기본)
      await a.goto(`${base}/tools/media/templates/cinematic-assembly`);
      expect(await heading(a, 'Cinematic Assembly'), `the Cinematic Assembly headline is “${await h1(a)}”`);
      const casScenes = await a.getByRole('region', { name: 'Scenes' }).locator('li').allInnerTexts();
      expect(casScenes.length === 3 && ['Hook', 'Assembly', 'Reveal'].every((n, i) => casScenes[i].includes(n)), `the Cinematic Assembly scenes: ${casScenes.join(' | ')}`);
      expect((await a.getByRole('region', { name: 'What it needs' }).innerText()).includes('A 3D model'), 'the Cinematic Assembly needs list has no 3D model');
      const useCas = await href(a.getByRole('link', { name: 'Use this template' }));
      expect(useCas === `/signup?next=${encodeURIComponent('/studio/media/new?template=cinematic-assembly')}`, `Use this template (Cinematic Assembly) goes to ${useCas}`);
      // 지운 설명서 홍보 둘의 옛 주소는 Cinematic Assembly로 옮겨 간다 (301 — 404가 아니다)
      for (const old of ['instructions-promo-light', 'instructions-promo']) {
        const hop = await a.request.get(`${base}/tools/media/templates/${old}`, { maxRedirects: 0 });
        expect(hop.status() === 301 && /\/tools\/media\/templates\/cinematic-assembly$/.test(hop.headers().location ?? ''), `the old ${old} address answered ${hop.status()} → ${hop.headers().location}`);
      }
      await a.goto(`${base}/tools/media/templates/cinematic-reveal`); // 샘플 체험 링크가 있는 상세로 돌아간다
      // 샘플 체험이 실제로 열린다
      await a.getByRole('link', { name: 'Try it with the sample' }).click(); await a.waitForURL(/\/tools\/media\/try/);
      await a.getByTestId('sample-tries').waitFor({ timeout: 30000 }).catch(() => a.getByText('No sample builds right now').waitFor());

      // 없는 템플릿은 404, sitemap에 공개 화면이 모두 있다
      const missing = await a.goto(`${base}/tools/media/templates/no-such-template`);
      expect(missing?.status() === 404, `an unknown template answered ${missing?.status()}`);
      // 지운 템플릿의 옛 주소는 쇼케이스로 옮겨 간다 (템플릿 통합 A — 404가 아니다)
      for (const old of ['satisfying-build', 'technical-showcase-light']) {
        const hop = await a.request.get(`${base}/tools/media/templates/${old}`, { maxRedirects: 0 });
        expect(hop.status() === 301 && /\/tools\/media\/templates\/cinematic-reveal$/.test(hop.headers().location ?? ''), `the old ${old} address answered ${hop.status()} → ${hop.headers().location}`);
        await a.goto(`${base}/tools/media/templates/${old}`); await a.waitForURL(/\/templates\/cinematic-reveal$/);
        expect(await heading(a, 'Cinematic Showcase'), `the old ${old} address shows “${await h1(a)}”`);
      }
      // 템플릿 통합 B: Detail Shorts · Gallery Walk의 옛 주소는 모델 투어로
      for (const old of ['detail-shorts', 'gallery-walk']) {
        const hop = await a.request.get(`${base}/tools/media/templates/${old}`, { maxRedirects: 0 });
        expect(hop.status() === 301 && /\/tools\/media\/templates\/hero-reveal$/.test(hop.headers().location ?? ''), `the old ${old} address answered ${hop.status()} → ${hop.headers().location}`);
      }
      for (const old of ['satisfying-build', 'detail-shorts', 'gallery-walk', 'instructions-promo-light', 'instructions-promo']) expect(!(await sitemap(a)).includes(`/tools/media/templates/${old}</loc>`), `the sitemap still lists the retired ${old}`); // 끝까지 맞춘다: satisfying-build-v2(V3)는 옛 satisfying-build와 다른 주소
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
    expect(await h1(k) === '시작할 템플릿 고르기', `the Korean templates headline is “${await h1(k)}”`);
    await k.goto(`${base}/tools/media`);
    expect(await h1(k) === '내 MOC를 릴스로.', `the Korean intro headline is “${await h1(k)}”`);
    await ko.close();

    // 6. 한국어 · 일본어: 템플릿 이름이 옮겨져 있고(목록 · 상세 · 소개 카드), 세 화면 모두 상표 문구가 그 언어로 있다
    for (const lang of ['ko', 'ja']) {
      const c = await b.newContext({ viewport: { width: 1440, height: 900 } });
      await c.addCookies([{ name: 'lefa_lang', value: lang, url: base }]);
      const x = ready(await c.newPage());
      await x.goto(`${base}/tools/media/templates`, { waitUntil: 'networkidle' });
      const shownNames = await x.getByTestId('media-templates').locator('article h2').allInnerTexts();
      expect(JSON.stringify(shownNames.map((n) => n.trim())) === JSON.stringify(LOCAL_NAMES[lang]), `${lang} template names: ${shownNames.join(', ')}`);
      expect(await trademark(x, lang), `${lang} templates page has no translated trademark line`);
      await x.goto(`${base}/tools/media/templates/hero-reveal`, { waitUntil: 'networkidle' });
      expect(await h1(x) === LOCAL_NAMES[lang][TOUR], `${lang} Model Tour headline is “${await h1(x)}”`);
      expect(await trademark(x, lang), `${lang} template page has no translated trademark line`);
      await x.goto(`${base}/tools/media`, { waitUntil: 'networkidle' });
      for (const n of LOCAL_NAMES[lang]) expect(await x.getByRole('heading', { name: n, exact: true }).count() === 1, `${lang} intro has no ${n} card`);
      expect(await trademark(x, lang), `${lang} intro has no translated trademark line`);
      await c.close();
    }

    // 7. 휴대폰 (390px): 가로로 넘치지 않는다, 필터와 버튼이 보인다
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
    expect(await m.getByRole('navigation', { name: 'Filter by purpose' }).getByRole('link', { name: 'Build', exact: true }).isVisible(), 'the purpose filter is cut off on a phone');
    await phone.close();
    for (const [path, px] of Object.entries(over)) expect(px <= 1, `${path} is ${px}px wider than the phone`);
    expect(!a11y.length, `accessibility problems:\n${a11y.join('\n')}`);
  },
};
