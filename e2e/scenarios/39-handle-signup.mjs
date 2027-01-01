import { finishWelcome, uniqueHandle } from '../lib.mjs';
// 핸들은 가입 직후 안내의 첫 단계에서 정한다: 이름에서 짐작해 채우고, 규칙 · 예약어 · 이미 쓰는 핸들을 입력하는 동안 알려 주고, 건너뛸 수 없다
export default {
  name: 'the handle is chosen in the first onboarding step, checked for rules, reserved words and duplicates',
  tags: ['account', 'onboarding'],
  async run({ b, base, expect, ready }) {
    const mine = uniqueHandle();
    const signup = async (ctx, name) => {
      const p = ready(await ctx.newPage()); await p.goto(`${base}/signup`);
      expect(await p.locator('input[name=handle]').count() === 0, 'the sign-up form still asks for a handle');
      await p.fill('input[name=name]', name);
      await p.fill('input[name=email]', `e2e-handle-${Date.now()}-${Math.random().toString(36).slice(2, 5)}@lefa.local`); await p.fill('input[name=password]', 'correct horse battery 9');
      await p.getByText('I’m 14 or older').click(); await p.getByText('I agree to the Terms').click(); await p.click('button[type=submit]');
      await p.waitForURL(/\/welcome/, { timeout: 15000 });
      await p.getByRole('heading', { name: 'Pick your @handle' }).waitFor({ timeout: 10000 });
      return p;
    };
    const ctxA = await b.newContext(); const ctxB = await b.newContext();
    try {
      // A: 첫 단계에서 핸들을 직접 정한다
      const a = await signup(ctxA, 'Handle Owner');
      expect(await a.getByRole('button', { name: 'Skip for now' }).count() === 0, 'the handle step can be skipped');
      expect(await a.inputValue('input[name=handle]') === 'handle_owner', `the handle was not suggested from the name: ${await a.inputValue('input[name=handle]')}`);
      await finishWelcome(a, [], mine);
      await a.goto(`${base}/@${mine}`); await a.getByRole('heading', { name: 'Handle Owner' }).first().waitFor({ timeout: 8000 });

      // B: 이미 쓰는 핸들은 이유와 대신 쓸 핸들을 보여 주고, 쓸 수 있을 때까지 계속할 수 없다
      const p = await signup(ctxB, 'Handle Tester');
      expect((await p.inputValue('input[name=handle]')).startsWith('handle_tester'), `the handle was not suggested from the name: ${await p.inputValue('input[name=handle]')}`);
      await p.fill('input[name=handle]', mine);
      await p.getByRole('alert').filter({ hasText: `@${mine} is taken.` }).waitFor({ timeout: 8000 });
      expect(await p.getByRole('button', { name: 'Continue' }).isDisabled(), 'Continue is enabled for a taken handle');
      await p.fill('input[name=handle]', 'ab');
      await p.getByRole('alert').filter({ hasText: '3–30 letters' }).waitFor({ timeout: 5000 });
      await p.fill('input[name=handle]', 'admin');
      await p.getByRole('alert').filter({ hasText: 'can’t be used' }).waitFor({ timeout: 5000 });
      await p.fill('input[name=handle]', mine);
      await p.getByRole('button', { name: /^Use @/ }).click();
      const picked = await p.inputValue('input[name=handle]');
      expect(picked !== mine && picked.startsWith(mine), `the suggested handle is ${picked}`);
      await p.locator('[role=status]', { hasText: 'is available' }).waitFor({ timeout: 8000 });
      await p.getByRole('button', { name: 'Continue' }).click();
      await p.getByRole('heading', { name: 'How will you use Lefa?' }).waitFor({ timeout: 8000 });
      await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/welcome'), { timeout: 15000 }), p.getByRole('button', { name: 'Skip for now' }).click()]);
      await p.goto(`${base}/@${picked}`); await p.getByRole('heading', { name: 'Handle Tester' }).first().waitFor({ timeout: 8000 });
    } finally { await ctxA.close(); await ctxB.close(); }
  },
};
