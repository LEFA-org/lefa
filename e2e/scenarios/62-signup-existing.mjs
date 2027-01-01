// 이미 가입된 메일로 가입하면: 문구는 일반적으로 그대로(계정 이름을 대지 않는다) + "Log in" · "Forgot password?" 링크가 붙고,
// 링크를 따라가면 로그인 · 재설정 화면의 메일 칸에 방금 쓴 메일이 들어 있다. 새 메일로는 이 링크가 안 나온다
export default {
  name: 'sign-up with an email that already has an account offers log in and reset, with the email filled in',
  tags: ['account', 'auth'],
  async run({ b, base, expect, ready }) {
    const existing = 'samples@lefa.local'; // 시드 계정
    const ctx = await b.newContext(); const p = ready(await ctx.newPage());
    const attempt = async (email, next = '') => {
      await p.goto(`${base}/signup${next}`);
      await p.fill('input[name=name]', 'Dup Tester'); await p.fill('input[name=email]', email); await p.fill('input[name=password]', 'testing-123');
      await p.getByText('I’m 14 or older').click(); await p.getByText('I agree to the Terms').click(); await p.click('button[type=submit]');
    };
    await attempt(existing, '?next=%2Fexplore');
    await p.getByText('If you already have one, log in or reset your password.').waitFor({ timeout: 8000 });
    expect(!(await p.getByText(/already exists|already registered|is taken/i).count()), 'the refusal names the account');
    const row = p.locator('form .lf-row');
    expect(await row.getByRole('link', { name: 'Forgot password?' }).count() === 1, 'no reset link under the refusal');
    expect(await p.locator('input[name=email]').inputValue() === existing, 'the email was cleared');

    await row.getByRole('link', { name: 'Log in' }).click(); await p.waitForURL(/\/login\?/);
    await p.waitForSelector('input[name=email]');
    expect(await p.locator('input[name=email]').inputValue() === existing, 'the log-in form does not have the email');

    await attempt(existing);
    await p.getByText('If you already have one, log in or reset your password.').waitFor({ timeout: 8000 });
    await p.locator('form .lf-row').getByRole('link', { name: 'Forgot password?' }).click(); await p.waitForURL(/\/reset\?/);
    await p.waitForSelector('input[name=email]');
    expect(await p.locator('input[name=email]').inputValue() === existing, 'the reset form does not have the email');

    // 아무 말이나 ?email=에 넣어도 칸에 들어가지 않는다
    await p.goto(`${base}/login?email=not-an-email`); await p.waitForSelector('input[name=email]');
    expect(await p.locator('input[name=email]').inputValue() === '', 'a junk ?email= was put in the form');

    // 어떤 이유로든 가입이 안 되면 링크는 없다: 잘못된 메일 주소
    await p.goto(`${base}/signup`);
    await p.fill('input[name=name]', 'Dup Tester'); await p.fill('input[name=email]', 'nope'); await p.fill('input[name=password]', 'testing-123');
    await p.getByText('I’m 14 or older').click(); await p.getByText('I agree to the Terms').click(); await p.click('button[type=submit]');
    await p.getByText('Enter a valid email address.').waitFor({ timeout: 8000 });
    expect(!(await p.locator('form .lf-row').count()), 'the reset link shows for an unrelated refusal');
    await ctx.close();
  },
};
