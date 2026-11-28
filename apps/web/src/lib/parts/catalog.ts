import 'server-only';
// LDraw 카탈로그(.storage/catalog/ldraw.json — pnpm parts:catalog)로 부품 이름 · 색 · BrickLink 번호를 찾는다
import { stat } from 'node:fs/promises';
import { CATALOG_KEY, type Catalog } from '@lefa/pipeline/catalog';
import { read, storagePath } from '@/lib/storage';
import { BRICKLINK_TO_LDRAW, LDRAW_TO_BRICKLINK } from './colors';

let cache: { at: number; mtime: number; cat: Catalog; reverse?: Map<string, string[]> } | null = null;
const EMPTY: Catalog = { builtAt: '', parts: {}, colors: {} };

export async function catalog(): Promise<Catalog> {
  try {
    if (cache && Date.now() - cache.at < 60_000) return cache.cat;
    const m = (await stat(storagePath(CATALOG_KEY))).mtimeMs;
    if (cache && cache.mtime === m) { cache.at = Date.now(); return cache.cat; }
    cache = { at: Date.now(), mtime: m, cat: JSON.parse((await read(CATALOG_KEY)).toString('utf8')) as Catalog };
    return cache.cat;
  } catch { return EMPTY; }
}

export type PartInfo = { name: string; known: boolean };
export function partInfo(cat: Catalog, id: string): PartInfo { const p = cat.parts[id.toLowerCase()]; return p && !p[0].startsWith('~') ? { name: p[0], known: true } : { name: p?.[0].startsWith('~Moved') ? `${id} (renamed in LDraw)` : id, known: false }; }
export function colorInfo(cat: Catalog, code: number): { name: string; rgb: string } { const c = cat.colors[String(code)]; return c ? { name: c[0], rgb: c[1] } : { name: `Colour ${code}`, rgb: '#888888' }; }

/** LDraw → BrickLink. sure=false면 내보낼 때 "확인" 표시를 단다 */
export function toBrickLink(cat: Catalog, ldraw: string, color: number): { itemId: string; color: number | null; check: string | null } {
  const id = ldraw.toLowerCase(); const p = cat.parts[id]; const bl = LDRAW_TO_BRICKLINK[color] ?? null;
  const checks: string[] = [];
  let itemId = id;
  if (p?.[1]) itemId = p[1];
  else if (!/^\d+$/.test(id)) checks.push(`part ${id} has no BrickLink number in LDraw`);
  if (!p) checks.push(`part ${id} isn’t in the LDraw library`);
  if (bl === null) checks.push(`colour ${colorInfo(cat, color).name} has no BrickLink match`);
  return { itemId, color: bl, check: checks.length ? checks.join('; ') : null };
}

function reverseIndex(cat: Catalog): Map<string, string[]> {
  if (cache?.cat === cat && cache.reverse) return cache.reverse;
  const r = new Map<string, string[]>();
  for (const [id, [name, bl]] of Object.entries(cat.parts)) if (bl && !name.startsWith('~')) { const k = bl.toLowerCase(); r.set(k, [...(r.get(k) ?? []), id]); }
  if (cache?.cat === cat) cache.reverse = r;
  return r;
}

/** BrickLink → LDraw. 후보가 하나면 그대로, 여럿이거나 없으면 needsCheck */
/** BrickLink(또는 옛 LDraw) 번호에 맞는 LDraw 부품 후보 */
export function candidatesFor(cat: Catalog, itemId: string): string[] {
  const id = itemId.toLowerCase(); const cands = new Set(reverseIndex(cat).get(id) ?? []);
  let own = cat.parts[id];
  if (own) { let cur = id; for (let i = 0; i < 4 && own?.[2]; i++) { cur = own[2]; own = cat.parts[cur]; } if (own && !own[0].startsWith('~')) cands.add(cur); }
  return [...cands].sort();
}

export function fromBrickLink(cat: Catalog, itemId: string, blColor: number | null): { part: string; color: number | null; needsCheck: string | null } {
  const id = itemId.toLowerCase(); const list = candidatesFor(cat, id);
  const color = blColor === null ? null : (BRICKLINK_TO_LDRAW[blColor] ?? null);
  const checks: string[] = [];
  if (list.length > 1) checks.push(`BrickLink ${itemId} matches more than one LDraw part (${list.slice(0, 4).join(', ')})`);
  if (!list.length) checks.push(`BrickLink ${itemId} isn’t in the LDraw library`);
  if (blColor === null) checks.push('no colour given');
  else if (color === null) checks.push(`BrickLink colour ${blColor} has no LDraw match`);
  return { part: list[0] ?? id, color, needsCheck: checks.length ? checks.join('; ') : null };
}
