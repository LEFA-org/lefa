// CBT 참여 신청 (시안 11 · 12, CBT_APPLY_ENABLED): 홈의 입구 → /apply 폼(필드 오류) → 접수 → 같은 메일 다시(같은 화면 · 한 행) → 접수 메일의 상태 링크 ·
// 링크 다시 받기(없는 주소도 같은 화면) → 링크를 열기만 해서는 그대로 → 철회(메일 · 메모 삭제) → 옛 링크는 만료.
// axe 라이트 · 다크, 390px 가로 넘침 없음, 누르는 곳 44px. 기존 오픈 베타 알림 폼은 그대로 (동의도 표도 따로).
// E2E_SERVICE_PHASE=CBT로 돌려야 한다. 꺼진 모습(새 신청 화면 · 액션만 404, 받은 신청의 상태 확인 · 철회는 열림, 홈에 입구 없음, 옛 알림 폼 그대로)은 E2E_CBT_APPLY=0으로 같은 시나리오를 돌린다
import { AxeBuilder } from '@axe-core/playwright';
import { findSmallTargets, ready } from '../lib.mjs';
import { mailLink, sql, waitlistTools } from '../lib-waitlist.mjs';

export default {
  name: 'closed beta application: form, receipt, status link, withdraw, and the switch that turns it off',
  tags: ['cbt', 'apply', 'a11y', 'mobile'],
  async run({ b, base, expect, artifacts }) {
    if (process.env.SERVICE_PHASE !== 'CBT') { console.log('  (skipped: needs E2E_SERVICE_PHASE=CBT)'); return; }
    const t = waitlistTools({ b, expect, artifacts, AxeBuilder, findSmallTargets, ready });
    const off = process.env.E2E_CBT_APPLY === '0';
    const stamp = Date.now();
    const email = `apply-${stamp}@apply.e2e`;
    const other = `nobody-${stamp}@apply.e2e`;
    sql('delete from rate_hits');

    if (off) {
      // 스위치가 꺼져 있으면: 새 신청 화면 · 액션만 404. 이미 받은 신청의 상태 확인 · 철회는 그대로 열려 있고, 옛 오픈 베타 알림 화면도 그대로, 홈에 입구는 없다
      const r0 = await fetch(`${base}/apply`, { redirect: 'manual' });
      expect(r0.status === 404, `/apply answered ${r0.status} with the switch off`);
      const rpc = await fetch(`${base}/api/rpc/cbt-apply/apply`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-lefa-rpc': '1' }, body: '[{}]' });
      expect(rpc.status === 404 || (await rpc.text()).includes('notFound'), `the apply action answered ${rpc.status} with the switch off`);
      const mine = `off-${stamp}@apply.e2e`;
      sql(`insert into cbt_applications (email, email_hash, creator_type, note, consent_version, entry, expires_at) values ('${mine}', encode(sha256(convert_to('${mine}', 'UTF8')), 'hex'), 'physical', 'left before the switch went off', 'e2e', 'direct', now() + interval '30 days')`);
      const p = await t.open(390);
      await p.goto(`${base}/apply/status`);
      await p.getByRole('heading', { name: 'Check your application' }).waitFor();
      expect(!(await p.getByRole('link', { name: 'Apply for the closed beta' }).count()), 'the status page links to the closed apply page');
      await t.audit(p, 'off-request');
      await p.getByRole('textbox', { name: 'Email' }).fill(mine);
      await p.getByRole('button', { name: 'Send me the link' }).click();
      await p.getByRole('heading', { name: 'Check your inbox' }).waitFor();
      await t.until(() => !!mailLink(mine, '/apply/status'), 'no status mail with the switch off');
      const link = mailLink(mine, '/apply/status');
      await p.goto(`${base}${link}`);
      await p.getByRole('heading', { name: 'Your application' }).waitFor();
      await p.getByText('Waiting for review').waitFor();
      await t.audit(p, 'off-status');
      await p.getByRole('button', { name: 'Withdraw application' }).click();
      await p.getByRole('heading', { name: 'Your application is withdrawn' }).waitFor();
      expect(!(await p.getByRole('link', { name: 'Apply again' }).count()), 'the withdrawn page offers Apply again with the switch off');
      expect(sql(`select count(*) from cbt_applications where email = '${mine}'`) === '0', 'the email is still stored after withdrawing');
      await p.goto(`${base}${link}`);
      await p.getByRole('heading', { name: 'This link is no longer valid' }).waitFor();
      await p.goto(`${base}/waitlist`);
      await p.getByRole('heading', { name: 'Open Beta alert' }).waitFor();
      await p.getByRole('button', { name: 'Notify me' }).waitFor();
      await p.goto(`${base}/`);
      await p.getByRole('link', { name: 'Get the open beta notice' }).waitFor({ state: 'attached' });
      await p.waitForTimeout(800);
      expect(!(await p.getByRole('link', { name: 'Apply for the closed beta' }).count()), 'the home shows the apply link with the switch off');
      sql('delete from rate_hits');
      await t.done();
      return;
    }

    const apps = () => sql(`select count(*), min(status), min(creator_type), min(entry), min(note), min(source) from cbt_applications where email = '${email}'`);
    const statusOf = () => sql(`select coalesce((select status from cbt_applications where email = '${email}'), '')`);

    // 1. 폼: 화면 틀 · 개인정보 안내 · 필드 오류
    for (const width of [1440, 390]) {
      const p = await t.open(width);
      await p.goto(`${base}/apply?utm_source=insta`);
      await p.getByRole('heading', { name: 'Apply for the closed beta' }).waitFor();
      expect(!(await p.getByRole('navigation', { name: 'Main' }).count()), 'the apply page shows the app navigation');
      for (const label of ['Used for', 'We collect', 'Kept for', 'To withdraw', 'Contact']) await p.locator('.lf-wlprivacy dt', { hasText: label }).waitFor();
      expect(!(await p.getByText('TBD').count()), 'the privacy box shows TBD (retention or contact is not set)');
      await t.audit(p, `form-${width}`);
      await p.getByRole('textbox', { name: /^Email/ }).fill('brick.kim@naver');
      await p.getByRole('button', { name: 'Send application' }).click();
      await p.getByText('Check the email address.').waitFor();
      await p.getByText('Agree first so we can take your application.').waitFor();
      await t.audit(p, `errors-${width}`);
    }

    // 2. 접수: 보내는 중에는 단추가 잠기고 입력이 남는다
    const p = await t.open(390);
    await p.goto(`${base}/apply?utm_source=insta`);
    const mail = p.getByRole('textbox', { name: /^Email/ });
    await mail.fill(email);
    await p.getByText('Physical builds').click();
    await p.getByRole('textbox', { name: /^What would you like to try first/ }).fill('I build small city scenes with real bricks.');
    await p.getByText('(Required)').click();
    let release;
    const held = new Promise((ok) => { release = ok; });
    await p.route('**/api/rpc/cbt-apply/apply', async (route) => { await held; await route.abort(); });
    await p.getByRole('button', { name: 'Send application' }).click();
    await p.getByRole('button', { name: 'Sending' }).waitFor();
    expect(await p.getByRole('button', { name: 'Sending' }).isDisabled(), 'the button stays enabled while sending');
    release();
    await p.getByText('We couldn’t take your application just now').waitFor({ timeout: 10000 });
    expect((await mail.inputValue()) === email, 'the email is gone after a failure');
    await t.audit(p, 'unavailable');
    await p.unroute('**/api/rpc/cbt-apply/apply');
    await p.getByRole('button', { name: 'Try again' }).click();
    await p.getByRole('heading', { name: 'We got your application' }).waitFor();
    await t.audit(p, 'sent');
    await t.until(() => apps().startsWith('1|'), 'the application was not saved');
    expect(apps() === '1|pending|physical|direct|I build small city scenes with real bricks.|insta', `saved row: ${apps()}`);
    expect(!sql(`select 1 from waitlist_signups where email = '${email}'`), 'an application created an OBT alert sign-up');
    await t.until(() => !!mailLink(email, '/apply/status'), 'no receipt mail with a status link');

    // 3. 같은 메일 다시: 같은 화면, 행은 하나
    await p.goto(`${base}/apply?entry=work`);
    await mail.fill(email);
    await p.getByText('Digital builds').click();
    await p.getByText('(Required)').click();
    await p.getByRole('button', { name: 'Send application' }).click();
    await p.getByRole('heading', { name: 'We got your application' }).waitFor();
    await p.waitForTimeout(800);
    expect(apps().startsWith('1|pending|physical|direct|'), `a duplicate changed the row: ${apps()}`);

    // 4. 상태 링크 다시 받기: 없는 주소도 같은 화면, 메일은 신청이 있을 때만
    await p.getByRole('link', { name: 'Manage application' }).click();
    await p.getByRole('heading', { name: 'Check your application' }).waitFor();
    await t.audit(p, 'request');
    const ask = async (to) => {
      await p.getByRole('textbox', { name: 'Email' }).fill(to);
      await p.getByRole('button', { name: 'Send me the link' }).click();
      await p.getByRole('heading', { name: 'Check your inbox' }).waitFor();
    };
    await ask(other);
    await t.audit(p, 'request-sent');
    await p.waitForTimeout(800);
    expect(!mailLink(other, '/apply/status'), 'a mail went to an address that never applied');
    await p.getByRole('button', { name: 'Send to another email' }).click();
    await ask(email);

    // 5. 링크를 열기만 해서는 그대로. 메일은 가려서 보인다
    const link = mailLink(email, '/apply/status');
    await p.goto(`${base}${link}`);
    await p.getByRole('heading', { name: 'Your application' }).waitFor();
    await p.getByText(/^ap•+@apply\.e2e$/).waitFor();
    await p.getByText('Waiting for review').waitFor();
    await p.getByText('Physical builds').waitFor();
    expect(!(await p.getByText(email).count()), 'the status page shows the full email');
    expect(statusOf() === 'pending', 'opening the link changed the application');
    await t.audit(p, 'status');

    // 6. 철회: 메일 · 메모를 바로 지운다 → 같은 링크는 만료
    await p.getByRole('button', { name: 'Withdraw application' }).click();
    await p.getByRole('heading', { name: 'Your application is withdrawn' }).waitFor();
    expect(sql(`select count(*) from cbt_applications where email = '${email}'`) === '0', 'the email is still stored after withdrawing');
    expect(!sql(`select 1 from cbt_applications where note = 'I build small city scenes with real bricks.'`), 'the note is still stored after withdrawing');
    await t.audit(p, 'withdrawn');
    await p.goto(`${base}${link}`);
    await p.getByRole('heading', { name: 'This link is no longer valid' }).waitFor();
    await t.audit(p, 'expired');
    await p.getByRole('link', { name: 'Get a new link' }).click();
    await p.getByRole('button', { name: 'Send me the link' }).waitFor();

    // 7. 홈의 입구: 기존 알림 신청 폼은 그대로, 신청은 따로
    const h = await t.open(1440);
    await h.goto(`${base}/`);
    const enter = h.getByRole('link', { name: 'Apply for the closed beta' }).first();
    await enter.waitFor({ timeout: 30000 });
    await h.locator('#signup').waitFor({ state: 'attached' });
    expect(await h.getByRole('button', { name: 'Notify me' }).count() === 1, 'the open beta alert form is gone from the home');
    await enter.click();
    await h.getByRole('heading', { name: 'Apply for the closed beta' }).waitFor();
    expect(new URL(h.url()).searchParams.get('entry') === 'home', `entry param: ${h.url()}`);
    await h.getByRole('textbox', { name: /^Email/ }).fill(email);
    await h.getByText('(Required)').click();
    await h.getByRole('button', { name: 'Send application' }).click();
    await h.getByRole('heading', { name: 'We got your application' }).waitFor();
    await t.until(() => apps().startsWith('1|'), 'the application from the home was not saved');
    expect(apps().startsWith('1|pending|null|home|') || apps().startsWith('1|pending||home|'), `row from the home: ${apps()}`);

    // 뒷정리: 만든 신청 · 한도 기록
    sql(`delete from cbt_applications where email = '${email}'`);
    sql('delete from rate_hits');
    await t.done();
  },
};
