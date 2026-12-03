import { finishWelcome, uniqueHandle } from '../lib.mjs';
// 02-01 · E2E-01 마무리: 로그아웃 → 비밀번호 재설정 메일 → 새 비밀번호(다른 기기 세션은 끊김) → 예전 비밀번호는 안 되고 새것은 된다 →
// 한 번 쓴 재설정 링크는 다시 안 된다 → 기한이 지난 세션은 로그인으로 돌려보낸다
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export default {
  name: 'log out, reset a forgotten password from the mail, and an expired session asks to log in again',
  tags: ['account', 'auth'],
  async run({ b, base, expect }) {
    const email = `e2e-reset-${Date.now()}@lefa.local`;
    const ctx = await b.newContext(); const p = await ctx.newPage();
    const settle = () => p.waitForSelector('html[data-hydrated]', { state: 'attached', timeout: 20000 });
    const login = async (password) => {
      await p.goto(`${base}/login`); await settle();
      await p.fill('input[name=email]', email); await p.fill('input[name=password]', password);
      await p.click('button[type=submit]');
    };
    // 가입
    await p.goto(`${base}/signup`); await settle();
    await p.fill('input[name=name]', 'Reset Tester'); await p.fill('input[name=handle]', uniqueHandle()); await p.fill('input[name=email]', email); await p.fill('input[name=password]', 'testing-123');
    await p.getByText('I agree to the Terms').click();
    await p.click('button[type=submit]'); await finishWelcome(p); await p.waitForURL(/\/explore/);
    // 다른 기기(다른 브라우저)에도 로그인해 둔다 — 비밀번호를 바꾸면 끊겨야 한다
    const other = await b.newContext({ storageState: await ctx.storageState() }); const o = await other.newPage();

    // 로그아웃
    await settle();
    await p.getByRole('button', { name: 'Account' }).click();
    await Promise.all([p.waitForURL(/\/explore/), p.getByRole('menuitem', { name: 'Log out' }).click()]);
    await p.getByRole('link', { name: 'Log in' }).first().waitFor({ timeout: 5000 });
    expect(!(await p.getByRole('button', { name: 'Account' }).count()), 'still signed in after logging out');

    // 재설정 메일 → 새 비밀번호
    await p.goto(`${base}/reset`); await settle();
    await p.fill('input[name=email]', email);
    await p.getByRole('button', { name: 'Send reset link' }).click();
    await p.getByText('Check your email').waitFor({ timeout: 5000 });
    const mail = readFileSync(join(process.env.STORAGE_DIR ?? '.storage', 'outbox.log'), 'utf8').split('\n').filter((l) => l.includes(email) && l.includes('/reset/'));
    const link = /(\/reset\/[\w-]+)/.exec(mail.pop() ?? '')?.[1];
    expect(!!link, 'no reset mail');
    await p.goto(`${base}${link}`); await settle();
    await p.fill('input[name=password]', 'new-pass-456');
    await Promise.all([p.waitForURL(/\/explore/), p.getByRole('button', { name: 'Set password' }).click()]);
    await p.getByRole('button', { name: 'Account' }).waitFor({ timeout: 5000 }); // 바꾸고 바로 로그인된다
    // 다른 기기의 세션은 끊겼다
    await o.goto(`${base}/settings/account`);
    await o.waitForURL(/\/login/, { timeout: 8000 });
    await other.close();
    // 한 번 쓴 링크는 다시 안 된다
    await p.goto(`${base}${link}`); await settle();
    await p.fill('input[name=password]', 'another-789');
    await p.getByRole('button', { name: 'Set password' }).click();
    await p.getByText('This link has expired. Ask for a new one.').waitFor({ timeout: 5000 });

    // 예전 비밀번호는 안 되고 새것은 된다 (재설정 화면에는 머리 메뉴가 없다)
    await p.goto(`${base}/explore`); await settle();
    await p.getByRole('button', { name: 'Account' }).click();
    await Promise.all([p.waitForURL(/\/explore/), p.getByRole('menuitem', { name: 'Log out' }).click()]);
    await login('testing-123');
    await p.getByText('Email or password is incorrect.').waitFor({ timeout: 5000 });
    await login('new-pass-456');
    await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 8000 });

    // 기한이 지난 세션: 로그인 화면으로
    execFileSync('psql', [process.env.DATABASE_URL, '-c', `update sessions set expires_at = now() - interval '1 minute' where user_id = (select id from users where email = '${email}')`], { stdio: 'ignore' });
    await p.goto(`${base}/settings/account`);
    await p.waitForURL(/\/login/, { timeout: 8000 });
    await ctx.close();
  },
};
