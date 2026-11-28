// Rebrickable 색 번호 → LDraw 색 코드 표를 만든다 (Rebrickable 번호는 대부분 LDraw 코드와 같지만 다른 것이 있다: 326, 43, 57 …).
//   curl -s https://cdn.rebrickable.com/media/downloads/colors.csv.gz | gunzip > /tmp/colors.csv
//   node scripts/gen-rebrickable-colors.mjs /tmp/colors.csv [~/ldraw/LDConfig.ldr]
// 이름으로 짝짓는다: LDConfig 이름, 또는 BrickLink 이름(Rebrickable은 BrickLink식 이름을 쓴다)을 거쳐.
import { readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const [csvPath, ldPath = join(homedir(), 'ldraw/LDConfig.ldr')] = process.argv.slice(2);
if (!csvPath) { console.error('usage: node scripts/gen-rebrickable-colors.mjs colors.csv [LDConfig.ldr]'); process.exit(1); }
const norm = (s) => s.toLowerCase().replace(/grey/g, 'gray').replace(/[^a-z]/g, '');
const ld = new Map(); for (const m of readFileSync(ldPath, 'utf8').matchAll(/^0 !COLOUR\s+(\S+)\s+CODE\s+(\d+)/gm)) ld.set(norm(m[1].replace(/_/g, ' ')), Number(m[2]));
// BrickLink식 이름 → LDraw 코드 (LDraw 이름과 다른 것만)
const blName = { darkpurple: 85, flatsilver: 179, transverylightblue: 43, transverylt: 43, translightblue: 43, transneonorange: 57, transorange: 57 };
const rows = readFileSync(csvPath, 'utf8').trim().split(/\r?\n/).slice(1).map((l) => { const [id, ...rest] = l.split(','); return { id: Number(id), name: rest.slice(0, -6).join(',').replace(/^"|"$/g, '') }; });
const out = {}; const miss = [];
for (const r of rows) {
  if (r.id < 0) continue;
  const n = norm(r.name); const code = ld.get(n) ?? blName[n] ?? (ld.has(norm(r.name.replace(/^Trans-/, 'Trans '))) ? ld.get(norm(r.name.replace(/^Trans-/, 'Trans '))) : undefined);
  if (code === undefined) { miss.push(`${r.id} ${r.name}`); continue; }
  if (code !== r.id) out[r.id] = code;
}
const file = 'apps/api/src/lib/parts/rebrickable-colors.ts';
writeFileSync(file, `// 만든 스크립트: scripts/gen-rebrickable-colors.mjs (Rebrickable colors.csv + LDraw LDConfig.ldr, ${new Date().toISOString().slice(0, 10)})
// Rebrickable 색 번호 중 LDraw 코드와 다른 것만. 여기에 없고 LDConfig에 있는 번호는 그대로 LDraw 코드로 본다.
export const REBRICKABLE_TO_LDRAW: Record<number, number> = ${JSON.stringify(out)};
// 짝을 못 찾은 Rebrickable 번호 — 가져오면 "확인 필요"
export const REBRICKABLE_UNMATCHED: number[] = ${JSON.stringify(miss.map((m) => Number(m.split(' ')[0])))};
`);
console.log(`${Object.keys(out).length} remapped, ${miss.length} unmatched → ${file}`);
console.log('remapped:', Object.entries(out).map(([a, b]) => `${a}→${b}`).join(' '));
