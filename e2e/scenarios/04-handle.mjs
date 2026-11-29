// E2E-01 · pick a handle in settings
export default {
  name: 'pick a handle in settings',
  tags: ['account'],
  async run({ p, base }) {
    await p.goto(`${base}/settings/profile`);
    await p.fill('input[name=handle]', `e2e_${Date.now() % 100000}`);
    await p.getByRole('button', { name: 'Save' }).click();
    await p.getByText('Profile saved').waitFor({ timeout: 5000 });
  },
};
