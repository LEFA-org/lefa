// E2E-01 · logged-out explore shows the feed and gallery
export default {
  name: 'logged-out explore shows the feed and gallery',
  tags: ['explore'],
  async run({ p, base, expect }) {
    await p.goto(`${base}/explore`, { waitUntil: 'networkidle' });
    expect(await p.locator('article.lf-post').count() >= 5, 'feed has fewer than 5 posts');
    // 사진 · 아바타가 실제로 열린다 (파일 접근 규칙이 공개 미디어를 막지 않는지)
    // (아직 안 읽은 lazy 이미지는 빼고, 읽기를 마쳤는데 비어 있는 것만 — 그게 404다)
    const loaded = await p.evaluate(() => [...document.images].filter((i) => i.currentSrc.includes('/files/') && i.complete).length);
    const broken = await p.evaluate(() => [...document.images].filter((i) => i.currentSrc.includes('/files/') && i.complete && i.naturalWidth === 0).map((i) => i.currentSrc));
    expect(loaded > 0, 'no images loaded at all');
    expect(broken.length === 0, `${broken.length} images didn't load: ${broken.slice(0, 2).join(', ')}`);
    await p.goto(`${base}/explore?view=gallery&3d=1`, { waitUntil: 'networkidle' });
    // 시드의 3D 샘플 셋: Sample Car · Voltron · Gingerbread House (apps/worker/src/seed.ts SAMPLES)
    const n = await p.locator('article.lf-pcard').count();
    expect(n === 3, `3D filter shows ${n} projects, expected 3`);
  },
};
