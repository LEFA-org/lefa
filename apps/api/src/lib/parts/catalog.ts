// LDraw 카탈로그(.storage/catalog/ldraw.json — pnpm parts:catalog)로 부품 이름 · 색 · BrickLink 번호를 찾는다
import { CATALOG_KEY, type Catalog } from '@lefa/pipeline/catalog-schema';
import { head, readText } from '../storage';

let cache: { at: number; etag: string; cat: Catalog } | null = null;
const EMPTY: Catalog = { builtAt: '', parts: {}, colors: {} };

export async function catalog(): Promise<Catalog> {
  try {
    if (cache && Date.now() - cache.at < 60_000) return cache.cat;
    const h = await head(CATALOG_KEY); if (!h) return EMPTY; // 바뀌었는지는 etag로 본다 (파일 mtime 대신 — 어느 저장소든 같다)
    if (cache && cache.etag === h.etag) { cache.at = Date.now(); return cache.cat; }
    cache = { at: Date.now(), etag: h.etag, cat: JSON.parse(await readText(CATALOG_KEY)) as Catalog };
    return cache.cat;
  } catch { return EMPTY; }
}

export { candidatesFor, colorInfo, fromBrickLink, partInfo, toBrickLink, type PartInfo } from './lookup';
