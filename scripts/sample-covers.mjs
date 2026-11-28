// 시드 뒤에: 3D 샘플 프로젝트의 표지를 실제 뷰어 렌더로 만든다 (개발 서버가 떠 있어야 한다)
import { chromium } from 'playwright';
const base = process.env.BASE_URL ?? 'http://localhost:3000';
const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 })).newPage();
await p.goto(`${base}/login`); await p.waitForSelector('html[data-hydrated]', { state: 'attached' }); await p.fill('input[name=email]', 'samples@lefa.local'); await p.fill('input[name=password]', 'lefa-demo-1');
await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/login')), p.click('button[type=submit]')]);
await p.goto(`${base}/@samples`, { waitUntil: 'networkidle' });
const links = [...new Set(await p.locator('a[href^="/projects/"]').evaluateAll((as) => as.map((a) => a.getAttribute('href').split('?')[0])))];
for (const href of links) {
  await p.goto(`${base}${href}?tab=3d`, { waitUntil: 'networkidle' });
  await p.waitForSelector('.lf-stage__meta', { timeout: 30000 });
  await p.getByRole('button', { name: 'Pins' }).click().catch(() => {});
  await p.waitForTimeout(500);
  await p.getByRole('button', { name: 'Save view' }).click();
  await p.getByRole('menuitem', { name: 'Save view as cover' }).click({ force: true });
  await p.waitForSelector('text=Saved as the cover', { timeout: 10000 });
  console.log('cover saved', href);
}
await b.close();
