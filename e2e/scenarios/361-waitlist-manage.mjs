// OBT 알림 신청 철회 · 재신청 (/waitlist/cancel · /waitlist/confirm, FR-05): 관리 링크 요청(등록 여부와 상관없이 같은 화면) → 링크를 열기만 해서는 그대로 →
// 철회 → 같은 링크는 만료 → 다시 신청하면 확인 메일 → 확인해야 되살아난다. axe 라이트 · 다크, 390px.
// E2E_SERVICE_PHASE=CBT로 돌려야 한다. 다른 단계에서는 건너뛴다
import { AxeBuilder } from '@axe-core/playwright';
import { findSmallTargets, ready } from '../lib.mjs';
import { mailLink, sql, waitlistTools } from '../lib-waitlist.mjs';

export default {
  name: 'open beta alert: manage link, cancel, expired link, and signing up again',
  tags: ['cbt', 'waitlist', 'a11y', 'mobile'],
  async run({ b, base, expect, artifacts }) {
    if (process.env.SERVICE_PHASE !== 'CBT') { console.log('  (skipped: needs E2E_SERVICE_PHASE=CBT)'); return; }
    const t = waitlistTools({ b, expect, artifacts, AxeBuilder, findSmallTargets, ready });
    const email = `manage-${Date.now()}@waitlist.e2e`;
    const status = () => sql(`select coalesce((select status from waitlist_signups where email = '${email}'), '')`);
    sql('delete from rate_hits');

    const p = await t.open(390);
    const signUp = async () => {
      await p.goto(`${base}/waitlist`);
      await p.getByRole('textbox', { name: /^Email/ }).fill(email);
      await p.getByText('(Required)').click();
      await p.getByRole('button', { name: 'Notify me' }).click();
      await p.getByRole('heading', { name: 'We got your sign-up' }).waitFor();
    };
    await signUp();
    await t.until(() => status() === 'active', 'the sign-up was not saved');

    // 관리 링크 요청: 없는 주소도 같은 화면
    const ask = async (to) => {
      await p.getByRole('textbox', { name: 'Email' }).fill(to);
      await p.getByRole('button', { name: 'Send me the link' }).click();
      await p.getByRole('heading', { name: 'Check your inbox' }).waitFor();
    };
    await p.getByRole('link', { name: 'Manage sign-up' }).click();
    await p.getByRole('heading', { name: 'Manage sign-up' }).waitFor();
    await t.audit(p, 'manage');
    await ask(`nobody-${email}`);
    await p.getByRole('button', { name: 'Send to another email' }).click();
    await ask(email);
    await t.audit(p, 'manage-sent');
    await t.until(() => !!mailLink(email, '/waitlist/cancel'), 'no manage mail');
    expect(!mailLink(`nobody-${email}`, '/waitlist/cancel'), 'a mail went to an unknown address');

    const link = mailLink(email, '/waitlist/cancel');
    await p.goto(`${base}${link}`);
    await p.getByRole('heading', { name: 'Cancel your alert sign-up?' }).waitFor();
    await p.getByText('ma•••@waitlist.e2e').waitFor();
    expect(status() === 'active', 'opening the link cancelled the sign-up');
    await t.audit(p, 'confirm-cancel');
    await p.getByRole('button', { name: 'Cancel my sign-up' }).click();
    await p.getByRole('heading', { name: 'Your sign-up is cancelled' }).waitFor();
    expect(status() === 'cancelled', `after cancel: ${status()}`);
    await t.audit(p, 'cancelled');

    await p.goto(`${base}${link}`);
    await p.getByRole('heading', { name: 'This link is no longer valid' }).waitFor();
    await t.audit(p, 'expired');
    await p.getByRole('link', { name: 'Get a new link' }).click();
    await p.getByRole('button', { name: 'Send me the link' }).waitFor();

    // 다시 신청: 확인 메일의 링크에서 동의해야 되살아난다
    sql('delete from rate_hits');
    await signUp();
    await t.until(() => !!mailLink(email, '/waitlist/confirm'), 'no confirmation mail for a cancelled address');
    const confirm = mailLink(email, '/waitlist/confirm');
    await p.goto(`${base}${confirm}`);
    await p.getByRole('heading', { name: 'Turn your alert back on?' }).waitFor();
    expect(status() === 'cancelled', 'the sign-up came back before the confirmation');
    await t.audit(p, 'resubscribe');
    await p.getByRole('button', { name: 'Agree and sign up again' }).click();
    await p.getByRole('heading', { name: 'We got your sign-up' }).waitFor();
    expect(status() === 'active', `after confirm: ${status()}`);
    await p.goto(`${base}${confirm}`);
    await p.getByRole('heading', { name: 'This link is no longer valid' }).waitFor();

    sql(`delete from waitlist_signups where email like '%@waitlist.e2e'`);
    sql('delete from rate_hits');
    await t.done();
  },
};
