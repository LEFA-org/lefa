// Media Lab v2 공개 화면의 그림 (apps/web/public/media-lab/*.webp): 샘플 계정의 Voltron을 Media Lab 렌더러(Studio › Media › New)로 그대로 찍는다.
// 배경 네 가지(템플릿마다 한 모습) × 4:5 · 9:16, 글자 없이 PNG로 받은 뒤 줄여서 WebP(150 KB 아래)로 저장한다.
// 시드한 서버가 떠 있어야 한다 (Voltron은 ../litor/assets/samples가 있을 때만 시드된다):
//   E2E_RUN=scripts/media-lab-previews.mjs pnpm e2e:isolated    — 또는 BASE_URL=http://localhost:3000 node scripts/media-lab-previews.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';

const sharp = createRequire(new URL('../apps/api/package.json', import.meta.url))('sharp');
const base = process.env.BASE_URL ?? 'http://localhost:3000';
const model = process.env.PREVIEW_MODEL ?? 'Voltron';
const out = new URL('../apps/web/public/media-lab/', import.meta.url).pathname; mkdirSync(out, { recursive: true });
const LOOKS = [['studio-dark', 'Studio dark'], ['studio-light', 'Studio light'], ['warm-paper', 'Warm paper'], ['brick-red', 'Brick red']];
const SHAPES = [['4x5', '4:5', 540], ['9x16', '9:16', 540]]; // 파일 이름 · 비율 · 줄인 폭

const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true })).newPage();
try {
  await p.goto(`${base}/login`); await p.waitForSelector('html[data-hydrated]', { state: 'attached' });
  await p.fill('input[name=email]', 'samples@lefa.local'); await p.fill('input[name=password]', 'lefa-demo-1');
  await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/login')), p.click('button[type=submit]')]);
  await p.goto(`${base}/studio/media/new`);
  await p.getByRole('radio', { name: new RegExp(model) }).first().check({ force: true });
  await p.getByRole('button', { name: 'Continue' }).click(); await p.waitForURL(/work=/);
  const enabled = () => p.waitForSelector('[data-testid=media-make]:not([disabled])', { timeout: 180000 });
  await enabled();
  for (const name of ['Work name', 'Creator name']) await p.getByLabel(name, { exact: true }).setChecked(false, { force: true });
  await p.getByRole('radio', { name: 'PNG', exact: true }).click();
  for (const [shape, aspect, width] of SHAPES) {
    await p.getByRole('radio', { name: new RegExp(`^${aspect}`) }).check({ force: true });
    for (const [file, bg] of LOOKS) {
      await p.getByRole('radio', { name: bg, exact: true }).check({ force: true });
      await enabled(); await p.waitForTimeout(800);
      const [d] = await Promise.all([p.waitForEvent('download', { timeout: 240000 }), p.getByTestId('media-make').click()]);
      const webp = await sharp(readFileSync(await d.path())).resize({ width }).webp({ quality: 78, effort: 6 }).toBuffer();
      writeFileSync(`${out}${file}-${shape}.webp`, webp);
      console.log(`${file}-${shape}.webp ${(webp.length / 1024).toFixed(0)} KB`);
      if (webp.length >= 150 * 1024) throw new Error(`${file}-${shape}.webp is over 150 KB`);
    }
  }
} finally { await b.close(); }
