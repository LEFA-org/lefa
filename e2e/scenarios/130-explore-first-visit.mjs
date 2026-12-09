// 처음 온 사람의 Explore (QA P0): 피드에 글이 하나도 없어도(새 운영 서버) 빈 화면이 아니다.
// 시드의 글을 이 시나리오 동안만 숨겨 둔다(끝나면 되돌린다): "Welcome to Lefa" + 한 문장 + 다음 걸음(샘플 열기 · 내 모델 올리기 · 창작자 안내) + 샘플 · 공개 작품 카드(샘플은 원작자 표기).
// Following 탭은 자기 안내를 그대로. 샘플 계정이 없으면 샘플 버튼만 빠진다. 라이트 · 다크 axe, 390px 가로 스크롤 없음 · 터치 44px, 한국어 · 일본어.
import { execFileSync } from 'node:child_process';
import { AxeBuilder } from '@axe-core/playwright';

export default {
  name: 'an empty Explore is never blank: the sample build, public works and next steps for a first visit',
  tags: ['explore', 'a11y', 'mobile'],
  async run({ b, base, expect, ready, artifacts }) {
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/130-${n}.png`, fullPage: true }); };
    const bad = [];
    const axe = async (page, label) => {
      await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) bad.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const host = new URL(base).hostname; const away = `samples_off_${Date.now().toString(36)}`;
    const hidden = sqlRun(`select coalesce(string_agg(id::text, ','), '') from posts where hidden_at is null`).split(',').filter(Boolean);
    const restore = () => { if (hidden.length) sqlRun(`update posts set hidden_at = null where id in (${hidden.map((i) => `'${i}'`).join(',')})`); sqlRun(`update profiles set handle = 'samples' where handle = '${away}'`); };
    const ctxs = [];
    const open = async (opts = {}) => { const c = await b.newContext({ viewport: { width: 1440, height: 900 }, ...opts }); ctxs.push(c); const pg = ready(await c.newPage()); pg.on('pageerror', (e) => bad.push(`pageerror: ${e.message}`)); return pg; };
    try {
      sqlRun(`update posts set hidden_at = now() where hidden_at is null`);

      // 1. 로그인 없이, 데스크톱: 안내 + 샘플 + 공개 작품 (원작자 표기)
      const a = await open();
      await a.goto(`${base}/explore`, { waitUntil: 'networkidle' });
      await a.getByText('Welcome to Lefa', { exact: true }).waitFor({ timeout: 10000 });
      expect(await a.getByText('Lefa is where LEGO builders share their creations in 3D', { exact: false }).count() === 1, 'the one-sentence explanation is missing');
      expect(await a.getByText('Nothing here yet').count() === 0, 'the blank “Nothing here yet” screen is back');
      const sample = a.getByRole('link', { name: 'Open the sample build' });
      expect(/^\/projects\/[0-9a-f-]{36}$/.test(await sample.getAttribute('href') ?? ''), 'the sample button does not open a work');
      expect((await a.getByRole('link', { name: 'Upload your own model' }).getAttribute('href') ?? '').startsWith('/signup?next='), 'a signed-out visitor’s upload button does not lead to sign up');
      expect(await a.getByRole('link', { name: 'For creators' }).getAttribute('href') === '/for-creators', 'no way to the creators page');
      const works = a.getByRole('region', { name: 'Works to start with' });
      expect(await works.locator('article.lf-pcard').count() >= 1, 'no works under the welcome');
      expect(await works.getByText('Model: Orion Pobursky · CC BY 2.0').count() >= 1, 'the sample’s credit is not shown');
      await shot(a, 'desktop'); await axe(a, 'light desktop');
      await sample.click(); await a.waitForURL(/\/projects\/[0-9a-f-]{36}/); // 샘플은 실제로 열린다
      expect(await a.getByText('Gingerbread House').count() >= 1, 'the sample work page is empty');

      // 2. Following 탭 · 거른 피드는 제 안내 그대로
      await a.goto(`${base}/explore?tab=following`, { waitUntil: 'networkidle' });
      expect(await a.getByText('Log in to see who you follow').count() === 1 && await a.getByText('Welcome to Lefa', { exact: true }).count() === 0, 'the Following tab lost its own prompt');
      await a.goto(`${base}/explore?kind=progress`, { waitUntil: 'networkidle' });
      expect(await a.getByText('No posts match these filters').count() === 1 && await a.getByText('Welcome to Lefa', { exact: true }).count() === 0, 'a filtered feed shows the welcome instead of “No posts match”');
      // 갤러리에는 작품이 있으니 그대로
      await a.goto(`${base}/explore?view=gallery`, { waitUntil: 'networkidle' });
      expect(await a.locator('article.lf-pcard').count() >= 1 && await a.getByText('Welcome to Lefa', { exact: true }).count() === 0, 'the gallery changed although it has works');

      // 3. 다크 · 휴대폰: 가로 스크롤 없음, 버튼 터치 44px
      const dark = await open({ colorScheme: 'dark' });
      await dark.context().addCookies([{ name: 'lefa_theme', value: 'dark', url: base }]);
      await dark.goto(`${base}/explore`, { waitUntil: 'networkidle' }); await dark.getByText('Welcome to Lefa', { exact: true }).waitFor(); await axe(dark, 'dark desktop'); await shot(dark, 'dark');
      const phone = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
      await phone.goto(`${base}/explore`, { waitUntil: 'networkidle' }); await phone.getByText('Welcome to Lefa', { exact: true }).waitFor();
      expect(!(await phone.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), 'the first-visit Explore scrolls sideways at 390px');
      for (const name of ['Open the sample build', 'Upload your own model', 'For creators']) {
        const r = await phone.getByRole('link', { name }).boundingBox();
        expect(r && r.height >= 44 - 0.5 && r.x >= 0 && r.x + r.width <= 390, `${name} is ${JSON.stringify(r)} at 390px`);
      }
      await shot(phone, 'phone'); await axe(phone, 'phone');

      // 4. 한국어 · 일본어
      for (const [lang, h, up] of [['ko', 'Lefa에 오신 것을 환영해요', '내 모델 올리기'], ['ja', 'Lefa へようこそ', '自分のモデルをアップロード']]) {
        const l = await open(); await l.context().addCookies([{ name: 'lefa_lang', value: lang, domain: host, path: '/' }]);
        await l.goto(`${base}/explore`, { waitUntil: 'networkidle' });
        await l.getByText(h, { exact: true }).waitFor({ timeout: 8000 });
        expect(await l.getByRole('link', { name: up }).count() === 1, `${lang}: the upload button is not translated`);
        expect(await l.getByText('Model: Orion Pobursky · CC BY 2.0').count() >= 1, `${lang}: the credit is missing`);
      }

      // 5. 샘플 계정이 없으면(운영의 예전 모습): 샘플 버튼만 빠지고 안내 · 업로드 길은 그대로
      expect(sqlRun(`update profiles set handle = '${away}' where handle = 'samples' returning 1`) === '1', 'the seed has no samples account to hide');
      const n = await open(); await n.goto(`${base}/explore`, { waitUntil: 'networkidle' });
      await n.getByText('Welcome to Lefa', { exact: true }).waitFor();
      expect(await n.getByRole('link', { name: 'Open the sample build' }).count() === 0, 'the sample button shows with no sample');
      expect(await n.getByRole('link', { name: 'Upload your own model' }).count() === 1, 'the upload button is gone');
      expect(await n.getByText('Model: Orion Pobursky').count() === 0, 'a sample credit shows with no sample');
      expect(bad.length === 0, bad.join('\n'));
    } finally { restore(); for (const c of ctxs) await c.close(); }
  },
};
