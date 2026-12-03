import { finishWelcome, uniqueHandle } from '../lib.mjs';
// 02-07 · 따로 만든 계정으로: 데이터 내려받기 요청 → 탈퇴(비밀번호 · 확인) → 탈퇴 화면 → 같은 메일로 로그인되지 않음
export default {
  name: 'download your data, then delete the account',
  tags: ['account'],
  async run({ b, base, expect, artifacts, ready }) {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = ready(await ctx.newPage());
    try {
      const email = `e2e-leaver-${Date.now()}@lefa.local`;
      await p.goto(`${base}/signup`);
      await p.fill('input[name=name]', 'E2E Leaver'); await p.fill('input[name=handle]', uniqueHandle()); await p.fill('input[name=email]', email); await p.fill('input[name=password]', 'testing-123');
      await p.getByText('I agree to the Terms').click();
      await p.click('button[type=submit]'); await finishWelcome(p); await p.waitForURL(/\/explore/);

      await p.goto(`${base}/settings/account`);
      await p.getByRole('button', { name: 'Request download' }).click();
      // 워커가 zip을 만든다 — 만드는 중 문구가 보이거나 이미 준비됐다
      await p.getByText(/Preparing your download|Download \.zip/).first().waitFor({ timeout: 10000 });
      await p.getByRole('link', { name: 'Download .zip' }).waitFor({ timeout: 30000 });
      if (process.env.E2E_SHOTS === '1') await p.screenshot({ path: `${artifacts}/18-account.png`, fullPage: true });

      await p.getByRole('button', { name: 'Delete account…' }).click();
      const dlg = p.getByRole('dialog', { name: 'Delete your account?' });
      const go = dlg.getByRole('button', { name: 'Delete account' });
      expect(await go.isDisabled(), 'Delete is enabled before confirming');
      await dlg.locator('input[type=password]').fill('wrong-pass-1');
      await dlg.getByText('I’ve downloaded what I want to keep').click();
      await go.click();
      await dlg.getByText('That password is wrong.').waitFor({ timeout: 5000 });
      await dlg.locator('input[type=password]').fill('testing-123');
      if (process.env.E2E_SHOTS === '1') await p.screenshot({ path: `${artifacts}/18-dialog.png` });
      await Promise.all([p.waitForURL(/\/account-deleted$/), go.click()]);
      await p.getByRole('heading', { name: 'Your account is deleted' }).waitFor();
      expect(await p.getByRole('link', { name: 'Log in' }).count() > 0, 'still looks logged in after deleting');

      await p.goto(`${base}/login`);
      await p.fill('input[name=email]', email); await p.fill('input[name=password]', 'testing-123');
      await p.click('button[type=submit]');
      await p.waitForTimeout(800);
      expect(p.url().includes('/login'), 'the deleted account could still log in');
    } finally { await ctx.close(); }
  },
};
