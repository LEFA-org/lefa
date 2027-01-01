import { finishWelcome } from '../lib.mjs';
// E2E-01 · sign up and land back on explore
export default {
  name: 'sign up and land back on explore',
  tags: ['account'],
  async run({ p, base, email }) {
    await p.goto(`${base}/signup`);
    await p.fill('input[name=name]', 'E2E Tester'); await p.fill('input[name=email]', email); await p.fill('input[name=password]', 'testing-123');
    await p.getByText('I’m 14 or older').click(); await p.getByText('I agree to the Terms').click();
    await p.click('button[type=submit]');
    // 관심 분류를 고르고 피드로 (For you가 이 분류를 먼저 보여 준다)
    await finishWelcome(p, ['Space', 'Vehicles']);
    await p.waitForURL(/\/explore/);
  },
};
