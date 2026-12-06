// 샘플 작품이 없을 때 (운영의 지금 모습 — samples 계정이 공개한 3D 작품이 없다): 샘플로 가는 버튼 · 링크가 어디에도 없다.
// 소개 · 템플릿 상세 · Tools · 창작자 페이지에 /tools/media/try 링크가 없고, 주소로 바로 열면 짧은 안내와 Media Lab으로 돌아가는 링크.
// 작품도 샘플도 없는 새 계정: 빈 내 Media에 "Start from a sample" · "Try a sample"이 없고, 새 프로젝트는 사진과 동영상으로 시작하며 첫걸음 안내를 보인다 (axe 다크, 심각 · 치명 0).
// 시드의 samples 계정 핸들을 이 시나리오 동안만 바꿔 둔다 (끝나면 되돌린다). 꺼진 모습(E2E_MEDIA_V2=0)은 옛 소개 · 옛 목록만 본다
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { AxeBuilder } from '@axe-core/playwright';

const TRY = 'a[href="/tools/media/try"], a[href^="/tools/media/try?"], a[href*="source=sample"]';

export default {
  name: 'Media Lab with no sample builds: no sample buttons anywhere, the try page points back, a new account starts from photos',
  tags: ['media', 'a11y'],
  async run({ b, base, expect, ready, artifacts }) {
    const on = process.env.E2E_MEDIA_V2 !== '0';
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/74-${n}.png`, fullPage: true }); };
    const a11y = [];
    const axe = async (page, label) => {
      await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const noTry = async (page, label) => expect(await page.locator(TRY).count() === 0, `${label} still links to a sample: ${await page.locator(TRY).evaluateAll((xs) => xs.map((x) => x.outerHTML.slice(0, 120)).join(' | '))}`);
    const away = `samples_off_${Date.now().toString(36)}`;

    // 새 계정 (작품 없음) — e2e-*@lefa.local이라 끝나면 e2e:cleanup이 지운다
    const cookie = randomBytes(24).toString('base64url'); const stamp = Date.now();
    sqlRun(`with u as (insert into users (email, password_hash) values ('e2e-nosample-${stamp}@lefa.local', 'x') returning id),
      p as (insert into profiles (user_id, display_name, handle) select id, 'No Samples', 'e2e_ns_${stamp.toString(36)}' from u returning user_id)
      insert into sessions (id, user_id, expires_at) select '${createHash('sha256').update(cookie).digest('hex')}', user_id, now() + interval '1 hour' from p`);

    const out = await b.newContext({ viewport: { width: 1440, height: 900 } });
    const mine = await b.newContext({ viewport: { width: 1440, height: 900 } });
    await mine.addCookies([{ name: 'lefa_session', value: cookie, url: base }, { name: 'lefa_theme', value: 'dark', url: base }]);
    const a = ready(await out.newPage()); const q = ready(await mine.newPage());
    const errors = []; for (const pg of [a, q]) pg.on('pageerror', (e) => errors.push(e.message));
    try {
      expect(sqlRun(`update profiles set handle = '${away}' where handle = 'samples' returning 1`) === '1', 'the seed has no samples account to hide');
      // 1. 로그인 없이: 소개 · Tools · 창작자 페이지
      await a.goto(`${base}/tools/media`, { waitUntil: 'networkidle' });
      await a.getByRole('heading', { level: 1 }).waitFor();
      expect(await a.getByRole('link', { name: on ? 'Try the sample' : 'Try with a sample' }).count() === 0, 'the intro still offers the sample');
      expect(await a.getByText(on ? 'No sign-up for the sample.' : 'Samples need no account.', { exact: false }).count() === 0, 'the intro still talks about the sample');
      await noTry(a, '/tools/media'); await shot(a, 'intro');
      for (const path of ['/tools', '/for-creators']) { await a.goto(`${base}${path}`, { waitUntil: 'networkidle' }); await noTry(a, path); }
      if (on) {
        await a.goto(`${base}/tools/media/templates/cinematic-reveal`, { waitUntil: 'networkidle' });
        await a.getByRole('link', { name: 'Use this template' }).waitFor();
        expect(await a.getByRole('link', { name: 'Try it with the sample' }).count() === 0, 'the template still offers the sample');
        await noTry(a, 'the template page');
      }

      // 2. 샘플 체험 주소를 바로 열면: 짧은 안내 + 돌아가는 링크 (화면은 그대로 열린다)
      const r = await a.goto(`${base}/tools/media/try`, { waitUntil: 'networkidle' });
      expect(r?.status() === 200, `/tools/media/try answered ${r?.status()}`);
      await a.getByTestId('no-samples').waitFor({ timeout: 15000 });
      expect(await a.getByText('No sample builds right now').count() === 1, 'the try page does not say there are no samples');
      expect(await a.getByRole('link', { name: 'Back to Media Lab' }).getAttribute('href') === '/tools/media', 'no way back to Media Lab');
      expect(await a.getByText('You’re trying Media Lab with a sample build.', { exact: false }).count() === 0, 'the “trying with a sample” banner shows with no sample');
      await shot(a, 'try');

      // 3. 작품도 샘플도 없는 새 계정: 빈 내 Media
      await q.goto(`${base}/studio/media`, { waitUntil: 'networkidle' });
      await q.getByRole('heading', { name: on ? 'Make your first video' : 'No media yet' }).waitFor({ timeout: 15000 });
      expect(await q.getByRole('link', { name: 'Start from a sample' }).count() === 0, 'the empty Media still offers “Start from a sample”');
      expect(await q.getByRole('link', { name: /Try (a|with a) sample/ }).count() === 0, 'My Media still offers a sample');
      await noTry(q, '/studio/media'); await shot(q, 'empty');
      if (!on) return;

      // 4. 새 프로젝트: 샘플 카드가 없고, 사진과 동영상으로 시작하며 첫걸음 안내 (?source=sample로 와도)
      for (const path of ['/studio/media/new', '/studio/media/new?source=sample']) {
        await q.goto(`${base}${path}`, { waitUntil: 'networkidle' });
        await q.getByRole('heading', { level: 1, name: 'What do you want to start from?' }).waitFor({ timeout: 15000 });
        const group = q.getByRole('radiogroup', { name: 'Start from' });
        expect(await group.getByRole('radio').count() === 3, `the wizard shows ${await group.getByRole('radio').count()} sources`);
        expect(await group.getByRole('radio', { name: /Try a sample/ }).count() === 0, `${path}: the wizard still offers a sample`);
        expect(await group.getByRole('radio', { name: /Photos and videos/ }).isChecked(), `${path}: photos is not picked first`);
        expect(await q.getByTestId('mv2-first-step').innerText() === 'You don’t have a work to start from yet. Add photos or videos of your build to begin.', `${path}: no first-step hint`);
        expect(await q.getByText('No sample is available right now.').count() === 0, `${path}: still says no sample is available`);
      }
      await q.getByText('One of my works').click();
      await q.getByText('No works yet. Add a work first, or start from photos.').waitFor();
      await shot(q, 'wizard'); await axe(q, 'dark /studio/media/new (no works, no samples)');
      expect(a11y.length === 0, `axe: ${a11y.join('\n')}`);
      expect(errors.length === 0, `page errors: ${errors.slice(0, 3).join(' | ')}`);
    } finally {
      sqlRun(`update profiles set handle = 'samples' where handle = '${away}'`);
      await out.close(); await mine.close();
    }
  },
};
