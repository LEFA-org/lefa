import { finishWelcome, uniqueHandle } from '../lib.mjs';
// 핸들은 가입 때 정한다: 이름에서 짐작해 채우고, 규칙 · 예약어 · 이미 쓰는 핸들을 입력하는 동안 알려 주고, 서버도 막는다
export default {
  name: 'the handle is chosen when signing up, checked for rules, reserved words and duplicates',
  tags: ['account', 'onboarding'],
  async run({ b, base, expect, ready }) {
    const mine = uniqueHandle();
    const signup = async (ctx, name, handle) => {
      const p = ready(await ctx.newPage()); await p.goto(`${base}/signup`);
      await p.fill('input[name=name]', name);
      if (handle !== null) await p.fill('input[name=handle]', handle);
      await p.fill('input[name=email]', `e2e-handle-${Date.now()}-${Math.random().toString(36).slice(2, 5)}@lefa.local`); await p.fill('input[name=password]', 'correct horse battery 9');
      await p.getByText('I agree to the Terms').click();
      return p;
    };
    const ctxA = await b.newContext(); const ctxB = await b.newContext();
    try {
      // A: 핸들을 직접 정해 가입
      const a = await signup(ctxA, 'Handle Owner', mine);
      await a.locator('[role=status]', { hasText: 'is available' }).waitFor({ timeout: 8000 });
      await a.click('button[type=submit]'); await finishWelcome(a);
      await a.goto(`${base}/@${mine}`); await a.getByRole('heading', { name: 'Handle Owner' }).first().waitFor({ timeout: 8000 });

      // B: 이름에서 핸들을 짐작해 채운다 → 이미 쓰는 핸들은 이유와 대신 쓸 핸들을 보여 준다
      const p = await signup(ctxB, 'Handle Tester', null);
      expect(await p.inputValue('input[name=handle]') === 'handle_tester', `the handle was not suggested from the name: ${await p.inputValue('input[name=handle]')}`);
      await p.fill('input[name=handle]', mine);
      await p.getByRole('alert').filter({ hasText: `@${mine} is taken.` }).waitFor({ timeout: 8000 });
      // 서버도 막는다 (확인을 건너뛰고 바로 보내도)
      await p.click('button[type=submit]');
      await p.getByRole('alert').filter({ hasText: 'is taken' }).first().waitFor({ timeout: 8000 });
      expect(!/\/welcome/.test(p.url()), 'a taken handle let the sign-up through');

      // 규칙 · 예약어
      await p.fill('input[name=handle]', 'ab');
      await p.getByRole('alert').filter({ hasText: '3–30 letters' }).waitFor({ timeout: 5000 });
      await p.fill('input[name=handle]', 'admin');
      await p.getByRole('alert').filter({ hasText: 'reserved' }).waitFor({ timeout: 5000 });

      // 대신 쓸 핸들을 누르면 채워지고, 쓸 수 있다고 나온다 → 가입
      await p.fill('input[name=handle]', mine);
      await p.getByRole('button', { name: /^Use @/ }).click();
      const picked = await p.inputValue('input[name=handle]');
      expect(picked !== mine && picked.startsWith(mine), `the suggested handle is ${picked}`);
      await p.locator('[role=status]', { hasText: 'is available' }).waitFor({ timeout: 8000 });
      await p.getByText('I agree to the Terms').isChecked().then(async (on) => { if (!on) await p.getByText('I agree to the Terms').click(); });
      await p.fill('input[name=password]', 'correct horse battery 9');
      await p.click('button[type=submit]'); await finishWelcome(p);
      await p.goto(`${base}/@${picked}`); await p.getByRole('heading', { name: 'Handle Tester' }).first().waitFor({ timeout: 8000 });
    } finally { await ctxA.close(); await ctxB.close(); }
  },
};
