import { open, readdir, readFile, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { normalizeRef } from './parse.js';

const MAX_PACKED_FILES = 6000;
const MAX_PACKED_BYTES = 40 * 1024 * 1024;

/**
 * Read-only access to a local LDraw parts library (LDRAW_DIR, CC BY 4.0).
 * Used to (a) tell known parts from unknown IDs and (b) pack models with every needed library file
 * so the browser viewer loads one self-contained file instead of crawling the library.
 */
export class LDrawLibrary {
  readonly root: string;
  private readonly cache = new Map<string, string | null>();

  constructor(root: string) {
    this.root = resolve(root);
  }

  /** Library-relative path for a normalised reference, or null when absent. */
  async locate(name: string): Promise<string | null> {
    if (this.cache.has(name)) return this.cache.get(name)!;
    const candidates = name.startsWith('parts/') || name.startsWith('p/') ? [name] : [`parts/${name}`, `p/${name}`];
    let found: string | null = null;
    for (const rel of candidates) {
      const full = resolve(join(this.root, rel));
      if (!full.startsWith(this.root + '/')) continue;
      try {
        if ((await stat(full)).isFile()) { found = rel; break; }
      } catch { /* not here */ }
    }
    this.cache.set(name, found);
    return found;
  }

  /** True when the reference is an official top-level part (parts/<id>.dat). */
  async isPart(name: string): Promise<boolean> {
    const rel = await this.locate(name);
    return !!rel && rel.startsWith('parts/') && !rel.startsWith('parts/s/');
  }

  async pack(modelText: string, mainName: string, references: string[]): Promise<{ text: string; files: number; missing: string[] }> {
    const text = modelText.replace(/\r\n?/g, '\n');
    const hasHeader = /^\s*0\s+FILE\s/i.test(text.split('\n').find((l) => l.trim()) ?? '');
    const out: string[] = [hasHeader ? text.trimEnd() : `0 FILE ${mainName === '__main__' ? 'model.ldr' : mainName}\n${text.trimEnd()}`];
    let bytes = out[0]!.length;
    const seen = new Set<string>();
    const missing: string[] = [];
    const queue = [...references];
    while (queue.length) {
      const name = queue.shift()!;
      if (seen.has(name)) continue;
      seen.add(name);
      const rel = await this.locate(name);
      if (!rel) { missing.push(name); continue; }
      const body = (await readFile(join(this.root, rel), 'utf8')).replace(/\r\n?/g, '\n').trimEnd();
      bytes += body.length;
      if (seen.size > MAX_PACKED_FILES || bytes > MAX_PACKED_BYTES) throw new Error('packed model exceeds limits');
      out.push(`0 FILE ${name}\n${body}`);
      for (const line of body.split('\n')) {
        const t = line.trim();
        if (!t.startsWith('1 ')) continue;
        const ref = t.split(/\s+/).slice(14).join(' ');
        if (ref) queue.push(normalizeRef(ref));
      }
    }
    return { text: out.join('\n') + '\n', files: seen.size - missing.length, missing };
  }

  async readConfig(): Promise<string> {
    return readFile(join(this.root, 'LDConfig.ldr'), 'utf8');
  }

  /** Colours from LDConfig.ldr: "0 !COLOUR Name CODE n VALUE #RRGGBB EDGE #RRGGBB [ALPHA a] [MATERIAL...]". */
  async colors() {
    const rows: Array<{ id: number; name: string; rgb: string; edge: string; isTrans: boolean; material: string }> = [];
    for (const line of (await this.readConfig()).split(/\r?\n/)) {
      const m = /^0\s+!COLOUR\s+(\S+)\s+CODE\s+(\d+)\s+VALUE\s+(#[0-9A-Fa-f]{6})\s+EDGE\s+(#[0-9A-Fa-f]{6}|\d+)(.*)$/.exec(line.trim());
      if (!m) continue;
      const rest = m[5] ?? '';
      const material = /CHROME|PEARLESCENT|RUBBER|MATTE_METALLIC|METAL|MATERIAL/.exec(rest)?.[0]?.toLowerCase() ?? 'solid';
      rows.push({
        id: Number(m[2]), name: m[1]!.replace(/_/g, ' '), rgb: m[3]!.toUpperCase(),
        edge: m[4]!.startsWith('#') ? m[4]!.toUpperCase() : '#000000', isTrans: /ALPHA\s+\d+/.test(rest), material,
      });
    }
    return rows;
  }

  /** Official parts (parts/*.dat): id + description from the header line. */
  async parts() {
    const dir = join(this.root, 'parts');
    const names = (await readdir(dir)).filter((n) => n.toLowerCase().endsWith('.dat'));
    const rows: Array<{ id: string; name: string; category: string }> = [];
    const buf = Buffer.alloc(1024);
    for (const n of names) {
      const fh = await open(join(dir, n), 'r');
      try {
        const { bytesRead } = await fh.read(buf, 0, buf.length, 0);
        const head = buf.subarray(0, bytesRead).toString('utf8').split(/\r?\n/);
        const desc = (head[0] ?? '').replace(/^0\s*/, '').trim();
        if (!desc || desc.startsWith('~Moved to')) continue;
        const cat = head.find((l) => /^0\s+!CATEGORY\s+/.test(l))?.replace(/^0\s+!CATEGORY\s+/, '').trim()
          ?? desc.replace(/^[~_=|]+/, '').split(/\s+/)[0] ?? '';
        rows.push({ id: n.toLowerCase().replace(/\.dat$/, ''), name: desc, category: cat });
      } finally {
        await fh.close();
      }
    }
    return rows;
  }
}
