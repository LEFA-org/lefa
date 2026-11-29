// E2E-01 · logged-out explore shows the feed and gallery
export default {
  name: 'logged-out explore shows the feed and gallery',
  tags: ['explore'],
  async run({ p, base, expect }) {
    await p.goto(`${base}/explore`, { waitUntil: 'networkidle' });
    expect(await p.locator('article.lf-post').count() >= 5, 'feed has fewer than 5 posts');
    await p.goto(`${base}/explore?view=gallery&3d=1`, { waitUntil: 'networkidle' });
    const n = await p.locator('article.lf-pcard').count();
    expect(n === 2, `3D filter shows ${n} projects, expected 2`);
  },
};
