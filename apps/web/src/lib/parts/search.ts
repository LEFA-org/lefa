import type { Catalog } from '@lefa/pipeline/catalog';
import { candidatesFor } from './lookup';

// ── 부품 검색: 번호가 같은 것 → BrickLink · 옛 번호로 찾은 것 → 번호 앞부분 → 이름에 그 구절 → 이름에 낱말이 모두(낱말 단위) → 어디든 포함
let index: { cat: Catalog; rows: { id: string; name: string; lname: string; tokens: Set<string> }[] } | null = null;
export function searchParts(cat: Catalog, q: string, limit = 60): { id: string; name: string; bricklink: string | null }[] {
  if (!index || index.cat !== cat) index = { cat, rows: Object.entries(cat.parts).filter(([, [n]]) => !n.startsWith('~')).map(([id, [n]]) => ({ id, name: n, lname: n.toLowerCase(), tokens: new Set(n.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)) })) };
  const t = q.trim().toLowerCase().replace(/\s+/g, ' '); if (!t) return [];
  const words = t.split(' ');
  const best = new Map<string, { id: string; name: string; s: number }>();
  const put = (id: string, name: string, s: number) => { const e = best.get(id); if (!e || s < e.s) best.set(id, { id, name, s }); };
  for (const r of index.rows) {
    if (r.id === t) put(r.id, r.name, 0);
    else if (r.id.startsWith(t)) put(r.id, r.name, 1 + r.id.length / 100);
    else if (r.lname.includes(t)) put(r.id, r.name, 2 + r.name.length / 1000);
    else if (words.every((w) => r.tokens.has(w))) put(r.id, r.name, 3 + r.name.length / 1000);
    else if (words.every((w) => `${r.id} ${r.lname}`.includes(w))) put(r.id, r.name, 4 + r.name.length / 1000);
  }
  for (const id of candidatesFor(cat, t)) if (cat.parts[id]) put(id, cat.parts[id]![0], 0.5);
  return [...best.values()].sort((a, b) => a.s - b.s || a.id.localeCompare(b.id, 'en', { numeric: true })).slice(0, limit)
    .map((x) => ({ id: x.id, name: x.name, bricklink: cat.parts[x.id]?.[1] ?? (/^\d+$/.test(x.id) ? x.id : null) }));
}
