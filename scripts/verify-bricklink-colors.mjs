// LDraw → BrickLink 색 표(apps/web/src/lib/parts/colors.ts)를 Rebrickable API의 external_ids와 대조한다.
//   REBRICKABLE_API_KEY=… node scripts/verify-bricklink-colors.mjs
// 키는 rebrickable.com › Settings › API에서 무료로 받는다. 다른 줄은 표를 고칠 후보로 출력만 한다(파일은 바꾸지 않는다).
import { readFileSync } from 'node:fs';

const key = process.env.REBRICKABLE_API_KEY;
if (!key) { console.error('Set REBRICKABLE_API_KEY.'); process.exit(1); }
const src = readFileSync('apps/web/src/lib/parts/colors.ts', 'utf8');
const table = Object.fromEntries([...src.split('{')[1].split('};')[0].matchAll(/(\d+):\s*(\d+)/g)].map((m) => [Number(m[1]), Number(m[2])]));
const res = await fetch('https://rebrickable.com/api/v3/lego/colors/?page_size=1000', { headers: { Authorization: `key ${key}` } });
if (!res.ok) { console.error(`Rebrickable API: ${res.status}`); process.exit(1); }
const { results } = await res.json();
const fromLdraw = new Map();
for (const c of results) for (const l of c.external_ids?.LDraw?.ext_ids ?? []) fromLdraw.set(l, { name: c.name, bl: c.external_ids?.BrickLink?.ext_ids ?? [] });
let bad = 0;
for (const [ld, bl] of Object.entries(table)) {
  const r = fromLdraw.get(Number(ld));
  if (!r) { console.log(`?  LDraw ${ld}: not in Rebrickable`); continue; }
  if (!r.bl.includes(bl)) { bad++; console.log(`✗  LDraw ${ld} (${r.name}): table says BrickLink ${bl}, Rebrickable says ${r.bl.join(' / ') || 'none'}`); }
}
console.log(bad ? `\n${bad} to fix` : `\nall ${Object.keys(table).length} match`);
process.exit(bad ? 1 : 0);
