// UAT gate: "360px·768px·1440px에서 IA가 사용 가능하고 CTA가 유지된다."
// Checks every page for horizontal overflow and that the Explore / Create entry points stay visible.
// Usage: node scripts/viewport-check.mjs [baseUrl]   (uses the locally installed Chrome)
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.argv[2] ?? 'http://localhost:3000';
const WIDTHS = [360, 768, 1440];
const PAGES = ['/', '/explore', '/explore?sort=featured', '/explore/editorial', '/explore/editorial/first-builds-autumn',
  '/creations/harbor-tugboat', '/creations/harbor-tugboat?tab=discussion', '/creations/harbor-tugboat?tab=instructions', '/creations/forest-cabin?tab=builds', '/creations/lighthouse-hill', '/kits/DEMO-TUGBOAT-KIT', '/creators/alice', '/search?q=항구',
  '/parts', '/parts?q=brick', '/parts/3001', '/parts/collections', '/creations/harbor-tugboat/prepare', '/litor', '/create', '/workshop/saved', '/legal', '/legal/ugc', '/legal/report', '/login', '/signup'];
const SHOTS = '.data/screens';
mkdirSync(SHOTS, { recursive: true });

const browser = await chromium.launch({ channel: 'chrome' });
let failures = 0;
for (const width of WIDTHS) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  for (const path of PAGES) {
    await page.goto(BASE + encodeURI(path), { waitUntil: 'networkidle' });
    const r = await page.evaluate(() => {
      const visible = (re) => [...document.querySelectorAll('header a, header button')].some((el) => {
        const s = getComputedStyle(el); const b = el.getBoundingClientRect();
        return re.test((el.textContent ?? '') + ' ' + (el.getAttribute('aria-label') ?? '')) && s.visibility !== 'hidden' && s.display !== 'none' && b.width > 0 && b.right <= innerWidth + 1;
      });
      return {
        overflow: document.documentElement.scrollWidth - innerWidth,
        explore: visible(/Explore/i),
        create: visible(/Create|만들기/i),
      };
    });
    const ok = r.overflow <= 0 && r.explore && r.create;
    if (!ok) failures++;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${String(width).padStart(4)}px ${path.padEnd(28)} overflow=${r.overflow} explore=${r.explore} create=${r.create}`);
    if (path === '/' || path === '/creations/harbor-tugboat') {
      await page.screenshot({ path: `${SHOTS}/${width}${path.replace(/\W+/g, '_')}.png`, fullPage: false });
    }
  }
  await page.close();
}
await browser.close();
console.log(failures ? `${failures} failure(s)` : 'all viewports passed');
process.exit(failures ? 1 : 0);
