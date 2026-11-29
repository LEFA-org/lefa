// E2E-01 · liking while logged out asks to log in
export default {
  name: 'liking while logged out asks to log in',
  tags: ['social'],
  async run({ p, base }) {
    await p.goto(`${base}/explore`, { waitUntil: 'networkidle' });
    await p.locator('article.lf-post').first().getByRole('button', { name: 'Like' }).click();
    await p.getByRole('dialog', { name: /Log in to like/ }).waitFor({ timeout: 5000 });
  },
};
