// E2E-01 · sign up and land back on explore
export default {
  name: 'sign up and land back on explore',
  tags: ['account'],
  async run({ p, base, email }) {
    await p.goto(`${base}/signup`);
    await p.fill('input[name=name]', 'E2E Tester'); await p.fill('input[name=email]', email); await p.fill('input[name=password]', 'testing-123');
    await p.getByText('I agree to the Terms').click();
    await Promise.all([p.waitForURL(/\/explore/), p.click('button[type=submit]')]);
  },
};
