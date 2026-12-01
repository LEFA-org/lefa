// E2E-01 · pick a handle in settings — 나라 · 지역은 목록에서 골라 프로필에 국기와 이름으로
export default {
  name: 'pick a handle in settings',
  tags: ['account'],
  async run({ p, base, expect }) {
    await p.goto(`${base}/settings/profile`);
    const handle = `e2e_${Date.now() % 100000}`;
    await p.fill('input[name=handle]', handle);
    await p.selectOption('select[name=country]', 'KR');
    await p.getByRole('button', { name: 'Save' }).click();
    await p.getByText('Profile saved').waitFor({ timeout: 5000 });
    await p.goto(`${base}/@${handle}`);
    await p.getByText('South Korea').first().waitFor({ timeout: 5000 });
    expect(await p.getByText('🇰🇷').count() > 0, 'the profile does not show the country flag');
  },
};
