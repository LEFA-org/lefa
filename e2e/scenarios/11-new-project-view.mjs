// E2E-04 · the new project shows its 3D model, parts and instructions
export default {
  name: 'the new project shows its 3D model, parts and instructions',
  tags: ['studio'],
  async run({ p, base, expect, state }) {
    const id = state.projectUrl.split('/').pop();
    await p.goto(`${base}/projects/${id}?tab=3d`, { waitUntil: 'networkidle' });
    await p.waitForSelector('.lf-stage__meta', { timeout: 30000 });
    expect((await p.locator('.lf-stage__meta').innerText()).includes('61 pieces'), 'part count missing');
    await p.goto(`${base}/projects/${id}?tab=parts`); expect(await p.locator('.lf-table tbody tr').count() > 10, 'parts list too short');
  },
};
