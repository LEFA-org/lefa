// 가입에서 고른 나라가 화면 언어를 정한다: 한국 → 한국어, 그 밖의 나라(미국 · 일본) → 영어 — 브라우저 언어가 무엇이든. (일본어는 잠시 멈춤 — PAUSED_LOCALES, #275)
// 한국어 브라우저로 와서 미국을 고르면 영어로 바뀌고, 나라를 보이지 않기로 하면 지금 언어 그대로다
import { uniqueHandle } from '../lib.mjs';

export default {
  name: 'the country picked at signup sets the screen language: Korea Korean, every other country English (Japanese is paused)',
  tags: ['i18n', 'onboarding'],
  async run({ b, base, expect }) {
    const cases = [
      { browser: 'en-US', country: 'Japan', q: 'Japan', pick: /Japan|日本/, expect: /^en$/, text: /Explore|Creators|Studio/ },
      { browser: 'en-US', country: 'South Korea', q: 'Korea', pick: /Korea|한국|대한민국/, expect: /ko/, text: /둘러보기|스튜디오|작품|탐색/ },
      { browser: 'ko-KR', country: 'United States', q: '미국', pick: /United States|미국/, expect: /en/, text: /Explore|Creators|Studio/ },
    ];
    for (const c of cases) {
      const ctx = await b.newContext({ locale: c.browser, viewport: { width: 1280, height: 900 } }); const p = await ctx.newPage();
      try {
        await p.goto(`${base}/signup`);
        // 가입 화면 자체는 브라우저 언어를 따른다 — 한국어 브라우저면 한국어 문구라 이름 · 약관 칸을 이름 속성으로 찾는다
        await p.fill('input[name=name]', 'Lang Tester'); await p.fill('input[name=email]', `e2e-lang-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@lefa.local`); await p.fill('input[name=password]', 'testing-123');
        await p.locator('input[type=checkbox]').first().check({ force: true }).catch(async () => { await p.getByText(/I agree to the Terms|이용약관/).click(); });
        await p.click('button[type=submit]'); await p.waitForURL(/\/welcome/, { timeout: 20000 });
        await p.waitForSelector('html[data-hydrated]', { state: 'attached', timeout: 20000 });
        // 핸들 → 쓰임 → 나라: 화면 문구가 언어마다 달라 순서와 역할로 간다
        const handle = p.locator('input[name=handle]'); if (await handle.count()) { await handle.fill(uniqueHandle()); await p.locator('[role=status]').first().waitFor({ timeout: 8000 }); await p.locator('.lf-onb__actions button').click(); }
        await p.locator('[role=radio]').first().click(); await p.locator('.lf-onb__actions button').click();
        await p.locator('.lf-onb__search input').waitFor({ timeout: 8000 });
        await p.locator('.lf-onb__search input').fill(c.q); // 나라 이름은 화면 언어로 찾는다 (한국어 화면이면 한국어 이름)
        const chip = p.locator('.lf-onb__chip, .lf-onb__detected').filter({ hasText: c.pick }).last(); // 목록(칩)이 맨 위의 "추정한 나라" 단추보다 뒤에 있다
        await chip.click();
        await p.locator('.lf-onb__actions button').click(); // 나라 → 관심 분류
        await p.locator('.lf-onb__chips button, .lf-onb__interests button').first().waitFor({ timeout: 8000 }).catch(() => {});
        await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/welcome'), { timeout: 20000 }), p.locator('.lf-onb__actions button').click()]);
        await p.waitForSelector('html[data-hydrated]', { state: 'attached', timeout: 20000 });
        const cookie = (await ctx.cookies()).find((x) => x.name === 'lefa_lang')?.value;
        expect(c.expect.test(cookie ?? ''), `${c.country} (browser ${c.browser}): the language cookie is ${cookie}`);
        expect(c.text.test(await p.locator('body').innerText()), `${c.country} (browser ${c.browser}): the page is not in the expected language`);
        expect(new RegExp(`^${cookie}`).test(await p.locator('html').getAttribute('lang') ?? ''), `${c.country}: <html lang> does not follow the choice`);
      } catch (e) { await p.screenshot({ path: `.e2e-artifacts/121-${c.country.replace(/\W+/g, '-')}.png` }).catch(() => {}); throw new Error(`${c.country} (browser ${c.browser}): ${e.message.split('\n')[0]}`); } finally { await ctx.close(); }
    }
  },
};
