// CBT 접근 · 운영 화면 (FR-02 · 03 · 06): 로그인 안내 → CBT main은 앱 내비게이션 없음 → Ops › Access 승인 · 메일 초대 · 회수 →
// B03(/access) 회수 · 미초대 계정 → 공개 검토(전체 미리보기 · 승인 · 내리기) → 대기자 · 발송 · 단계 화면. axe 라이트 · 다크, 390px 가로 넘침 없음, 누르는 곳 44px.
// E2E_SERVICE_PHASE=CBT로 돌려야 한다 (main = localhost, 테스터 주소 = beta.localhost). 다른 단계에서는 건너뛴다
import { AxeBuilder } from '@axe-core/playwright';
import { findSmallTargets, ready } from '../lib.mjs';

export default {
  name: 'closed beta: invite-only access, the no-access screen, and the staff screens',
  tags: ['cbt', 'ops', 'mobile'],
  async run({ b, base, expect, artifacts }) {
    if (process.env.SERVICE_PHASE !== 'CBT') { console.log('  (skipped: needs E2E_SERVICE_PHASE=CBT)'); return; }
    const beta = process.env.BETA_URL.replace(/\/$/, '');
    const errors = [], problems = [], contexts = [];
    const open = async () => {
      const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); contexts.push(ctx);
      const p = ready(await ctx.newPage());
      p.on('pageerror', (e) => errors.push(e.message));
      return p;
    };
    const login = async (email) => {
      const p = await open();
      await p.goto(`${beta}/login`);
      await p.fill('input[name=email]', email); await p.fill('input[name=password]', 'lefa-demo-1');
      await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/login')), p.click('button[type=submit]')]);
      return p;
    };
    const path = (p) => new URL(p.url()).pathname;
    const heading = (p, name) => p.getByRole('heading', { name, exact: true }).first().waitFor({ timeout: 15000 });
    const visible = async (p, sel) => p.locator(sel).filter({ visible: true }).count();

    /** 지금 화면을 두 테마 · 두 폭에서 본다. 문제는 모아 두었다가 끝에 한 번에 알린다 */
    const audit = async (p, name) => {
      for (const theme of ['light', 'dark']) {
        for (const [width, height] of [[1440, 900], [390, 844]]) {
          await p.emulateMedia({ colorScheme: theme });
          await p.setViewportSize({ width, height });
          await p.waitForTimeout(150);
          await p.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => null))));
          const r = await new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa']).analyze();
          if (r.violations.length) problems.push(`${name} ${theme} ${width}: ${r.violations.map((v) => `${v.id} ${v.nodes[0]?.target}`).join(', ')}`);
          const over = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
          if (over > 0) problems.push(`${name} ${width}: scrolls sideways by ${over}px`);
          if (width === 390) {
            const small = (await p.evaluate(findSmallTargets)).filter((x) => !x.inline);
            if (small.length) problems.push(`${name} ${theme} 390: small targets ${JSON.stringify(small.slice(0, 4))}`);
          }
          if (process.env.E2E_SHOTS === '1') await p.screenshot({ path: `${artifacts}/s2-${name}-${theme}-${width}.png`, fullPage: true });
        }
      }
      await p.emulateMedia({ colorScheme: 'light' });
      await p.setViewportSize({ width: 1440, height: 900 });
    };

    // 로그인 안내 (AC01)
    const anon = await open();
    await anon.goto(`${beta}/studio`);
    expect(path(anon) === '/login', `anonymous beta /studio went to ${path(anon)}`);
    await anon.getByText('For closed beta testers only').waitFor();
    await anon.getByRole('link', { name: 'Invited but no account yet' }).waitFor();
    await audit(anon, 'login');

    // CBT의 main: 앱 내비게이션 없음
    await anon.goto(`${base}/privacy`);
    await anon.getByRole('link', { name: 'Lefa home' }).waitFor();
    expect(await anon.getByRole('link', { name: 'Tester log in' }).count() === 0, 'main shows a tester entrance during CBT');
    expect(await anon.getByRole('link', { name: 'Explore', exact: true }).count() === 0, 'main shows the app nav during CBT');
    await audit(anon, 'bare-header');
    await anon.goto(`${base}/explore`);
    expect(path(anon) === '/', `main /explore went to ${path(anon)}`);

    // Ops › Access: 승인 · 메일 초대 · 회수
    const ops = await login('ops@lefa.local');
    await ops.goto(`${beta}/ops/access`);
    await heading(ops, 'History');
    const approve = async (input, shot) => {
      await ops.getByRole('button', { name: 'Approve tester' }).click();
      const d = ops.getByRole('dialog');
      await d.getByLabel('@handle or email').fill(input);
      await d.getByText(input.startsWith('@') ? `Account ${input}` : 'No account uses this email yet').waitFor();
      if (shot) await audit(ops, shot);
      await d.getByRole('button', { name: 'Approve', exact: true }).click();
      await d.waitFor({ state: 'detached' });
    };
    await approve('@samples');
    await approve('@jun');
    await approve('@theo');
    await approve('haeun@example.com', 'ops-access-invite');
    await ops.getByRole('button', { name: 'Cancel the invite for haeun@example.com' }).waitFor();
    await ops.getByRole('button', { name: 'Revoke @theo' }).click();
    const revoke = ops.getByRole('dialog');
    expect(await revoke.getByRole('button', { name: 'Revoke access' }).isDisabled(), 'revoke works without a reason');
    await revoke.getByLabel('Reason').fill('E2E: left the beta');
    await audit(ops, 'ops-access-revoke');
    await revoke.getByRole('button', { name: 'Revoke access' }).click();
    await revoke.waitFor({ state: 'detached' });
    await ops.getByRole('button', { name: 'Approve @theo again' }).waitFor();
    await ops.getByText('“E2E: left the beta”').waitFor();
    await audit(ops, 'ops-access');

    // B03: 회수된 계정 · 초대받지 않은 계정
    const theo = await login('theo@lefa.local');
    await heading(theo, 'Your closed beta access has ended');
    expect(path(theo) === '/access', `revoked account is at ${path(theo)}`);
    await audit(theo, 'access-revoked');
    const mira = await login('mira@lefa.local');
    await heading(mira, 'This account can’t join yet');
    await mira.getByText('mira@lefa.local').waitFor();
    expect(await mira.getByRole('link', { name: 'Explore', exact: true }).count() === 0, 'no-access screen shows the app nav');
    expect(await mira.getByRole('button', { name: 'Send feedback' }).count() === 0, 'a feedback button that always fails is shown to a non-participant');
    await audit(mira, 'access-none');
    await mira.goto(`${beta}/studio`);
    expect(path(mira) === '/access', `non-participant /studio went to ${path(mira)}`);
    await mira.getByRole('button', { name: 'Log in with another account' }).click();
    await mira.waitForURL((u) => u.pathname === '/login');

    // 참여자: 앱이 그대로, /access는 작업 화면으로, /ops는 404
    const jun = await login('jun@lefa.local');
    await jun.goto(`${beta}/access`);
    expect(path(jun) === '/explore', `participant /access went to ${path(jun)}`);
    await jun.getByRole('link', { name: 'Explore', exact: true }).first().waitFor();
    await jun.goto(`${beta}/ops/access`);
    await jun.getByText('Page not found').first().waitFor();

    // 공개 검토: samples가 3D 작품의 공개를 맡기고, 운영자가 미리 보고 승인 · 내린다
    const maker = await login('samples@lefa.local');
    await maker.goto(`${beta}/studio/projects`);
    const href = await maker.locator('a[href*="/studio/projects/"]').filter({ hasText: 'Gingerbread House' }).first().getAttribute('href');
    const workId = /projects\/([0-9a-f-]{36})/.exec(href)[1];
    const sent = await maker.evaluate(async (id) => (await fetch('/api/rpc/publication/submit', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-lefa-rpc': '1' },
      body: JSON.stringify({ json: [id, { authorName: true, photos: [], video: null, story: false, viewer: true }, { snsUse: true, coPost: false, viewerCopy: true }] }),
    })).text(), workId);
    expect(sent.includes('"ok":true'), `submit failed: ${sent}`);

    await ops.goto(`${beta}/ops/publications`);
    await ops.getByRole('link', { name: 'Gingerbread House' }).first().waitFor();
    await audit(ops, 'ops-publications');
    await ops.getByRole('link', { name: 'Gingerbread House' }).first().click();
    await heading(ops, 'Decide');
    await audit(ops, 'ops-publication');
    await ops.getByRole('button', { name: 'Open full preview' }).click();
    await ops.getByRole('dialog').waitFor();
    await ops.waitForTimeout(1500); // 3D 모델
    await audit(ops, 'ops-publication-preview');
    await ops.getByRole('dialog').getByRole('button', { name: 'Close' }).first().click();
    await ops.getByRole('dialog').waitFor({ state: 'detached' });
    await ops.getByText('Reject with a reason').click();
    expect(await ops.getByRole('button', { name: 'Reject and send reason' }).isDisabled(), 'reject works without a reason');
    await ops.getByText('Approve v1', { exact: true }).click();
    await ops.getByRole('button', { name: 'Approve v1' }).click();
    await ops.getByRole('heading', { name: /^Live since/ }).waitFor();
    await audit(ops, 'ops-publication-live');
    await anon.goto(`${base}/projects/${workId}`);
    await heading(anon, 'Gingerbread House');
    await ops.getByLabel('Reason for taking down').fill('E2E: taking it down');
    await ops.getByRole('button', { name: 'Take down' }).click();
    await heading(ops, 'Nothing to decide');
    const gone = await anon.goto(`${base}/projects/${workId}`);
    expect(gone.status() === 404, `taken-down work answers ${gone.status()}`);

    // 대기자 · 발송 · 단계
    await ops.goto(`${beta}/ops/waitlist`);
    await heading(ops, 'By source');
    await audit(ops, 'ops-waitlist');
    await ops.goto(`${beta}/ops/waitlist?view=sending`);
    await audit(ops, 'ops-sending');
    await ops.goto(`${beta}/ops/launch`);
    await heading(ops, 'Before you send the opening email');
    expect(await ops.getByRole('button', { name: /^(Start|Resume) sending$/ }).isDisabled(), 'the opening email can be sent during CBT'); // 이미 시작해 둔 발송이 있으면 Resume
    await audit(ops, 'ops-launch');
    // 휴대폰에서는 탭 대신 고르기
    await ops.setViewportSize({ width: 390, height: 844 });
    expect(await visible(ops, '.ops-nav') === 0, 'the ops sidebar is still shown on a phone');
    await ops.getByRole('button', { name: 'Open menu' }).click();
    await ops.getByRole('dialog', { name: 'Ops menu' }).getByRole('link', { name: 'Testers' }).click();
    await ops.waitForURL(/\/ops\/testers/);
    await ops.goto(`${beta}/ops/access`);
    await heading(ops, 'History');

    expect(errors.length === 0, `page errors: ${errors.join(' | ')}`);
    expect(problems.length === 0, `\n${problems.join('\n')}`);
    for (const c of contexts) await c.close();
  },
};
