// LDraw 부품 라이브러리 → 부품 카탈로그(이름 · BrickLink 번호 · 옮겨진 번호)와 색(이름 · RGB).
// BrickLink 번호는 LDraw 파일의 `0 !KEYWORDS BrickLink 3070` 에서, 이름이 바뀐 부품은 `0 ~Moved to 3023b` 에서 읽는다.
import { createHash } from 'node:crypto';
import { open, readdir, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { exists, put, readText } from './storage';

import { CATALOG_KEY, CATALOG_STAMP_KEY, type Catalog } from './catalog-schema';
export { CATALOG_KEY, CATALOG_STAMP_KEY, type Catalog };

export const ldrawDir = () => process.env.LDRAW_DIR ?? join(homedir(), 'ldraw');

async function head(file: string): Promise<string> {
  const fh = await open(file, 'r');
  try { const buf = Buffer.alloc(3072); const { bytesRead } = await fh.read(buf, 0, buf.length, 0); return buf.subarray(0, bytesRead).toString('utf8'); } finally { await fh.close(); }
}

export function parsePartHeader(text: string): { name: string; bricklink: string | null; moved: string | null } {
  const lines = text.split(/\r?\n/);
  const first = (lines[0] ?? '').replace(/^0\s+/, '').trim();
  const moved = /^~Moved to\s+(\S+)/i.exec(first)?.[1]?.replace(/\.dat$/i, '') ?? null;
  let bricklink: string | null = null;
  for (const l of lines) {
    if (!l.startsWith('0 !KEYWORDS')) { if (/^[1-5] /.test(l)) break; continue; }
    const m = /BrickLink\s+([A-Za-z0-9.\-]+)/i.exec(l); if (m) { bricklink = m[1]!; break; }
  }
  return { name: first.replace(/\s+/g, ' '), bricklink, moved };
}

export function parseColours(ldconfig: string): Record<string, [string, string]> {
  const out: Record<string, [string, string]> = {};
  for (const m of ldconfig.matchAll(/^0 !COLOUR\s+(\S+)\s+CODE\s+(\d+)\s+VALUE\s+(#[0-9A-Fa-f]{6})/gm)) out[m[2]!] = [m[1]!.replace(/_/g, ' '), m[3]!.toUpperCase()];
  return out;
}

const partFiles = async (dir: string) => (await readdir(join(dir, 'parts'))).filter((f) => f.toLowerCase().endsWith('.dat'));

/** 라이브러리 지문: 부품 파일 이름들 + LDConfig. 새 판이 나오면 달라진다 */
export async function libraryStamp(dir = ldrawDir()): Promise<string> {
  const names = (await partFiles(dir)).sort().join('\n');
  return createHash('sha256').update(names).update(await readFile(join(dir, 'LDConfig.ldr'))).digest('hex');
}

/** 저장소의 카탈로그가 없거나 다른 라이브러리로 만든 것인가 */
export async function catalogStale(dir = ldrawDir()): Promise<boolean> {
  if (await exists(CATALOG_KEY) === null || await exists(CATALOG_STAMP_KEY) === null) return true;
  return await readText(CATALOG_STAMP_KEY) !== await libraryStamp(dir);
}

export async function buildCatalog(dir = ldrawDir()): Promise<Catalog> {
  const files = await partFiles(dir);
  const parts: Catalog['parts'] = {};
  for (let i = 0; i < files.length; i += 256) {
    await Promise.all(files.slice(i, i + 256).map(async (f) => {
      const h = parsePartHeader(await head(join(dir, 'parts', f)));
      parts[f.slice(0, -4).toLowerCase()] = [h.name, h.bricklink, h.moved?.toLowerCase() ?? null];
    }));
  }
  const colors = parseColours(await readFile(join(dir, 'LDConfig.ldr'), 'utf8'));
  return { builtAt: new Date().toISOString(), parts, colors };
}

export async function writeCatalog(dir = ldrawDir()): Promise<{ parts: number; colors: number }> {
  const c = await buildCatalog(dir);
  await put(CATALOG_KEY, new TextEncoder().encode(JSON.stringify(c)));
  await put(CATALOG_STAMP_KEY, new TextEncoder().encode(await libraryStamp(dir))); // 카탈로그 다음에: 중간에 멈추면 다시 만든다
  return { parts: Object.keys(c.parts).length, colors: Object.keys(c.colors).length };
}
