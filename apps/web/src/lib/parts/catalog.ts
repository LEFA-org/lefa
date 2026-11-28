import 'server-only';
// LDraw 카탈로그(.storage/catalog/ldraw.json — pnpm parts:catalog)로 부품 이름 · 색 · BrickLink 번호를 찾는다
import { stat } from 'node:fs/promises';
import { CATALOG_KEY, type Catalog } from '@lefa/pipeline/catalog';
import { read, storagePath } from '@/lib/storage';

let cache: { at: number; mtime: number; cat: Catalog } | null = null;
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

export { candidatesFor, colorInfo, fromBrickLink, partInfo, toBrickLink, type PartInfo } from './lookup';
