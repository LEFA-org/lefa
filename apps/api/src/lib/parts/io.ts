// BrickLink XML (Wanted List · Inventory) 와 Rebrickable CSV 읽기 · 쓰기
export type BrickLinkItem = { itemId: string; color: number | null; qty: number; condition: 'new' | 'used' | 'any'; remarks?: string; maxPrice?: number | null };

const tag = (block: string, name: string) => new RegExp(`<${name}>\\s*([^<]*?)\\s*</${name}>`, 'i').exec(block)?.[1];

export function parseBrickLinkXml(xml: string): { items: BrickLinkItem[]; skipped: number } {
  const items: BrickLinkItem[] = []; let skipped = 0;
  for (const m of xml.matchAll(/<ITEM>([\s\S]*?)<\/ITEM>/gi)) {
    const b = m[1]!; const type = (tag(b, 'ITEMTYPE') ?? 'P').toUpperCase(); const id = tag(b, 'ITEMID');
    const qty = Number(tag(b, 'QTY') ?? tag(b, 'MINQTY') ?? '1');
    if (type !== 'P' || !id || !Number.isFinite(qty) || qty <= 0) { skipped++; continue; }
    const color = tag(b, 'COLOR'); const cond = (tag(b, 'CONDITION') ?? 'X').toUpperCase();
    items.push({ itemId: id, color: color !== undefined && color !== '' ? Number(color) : null, qty: Math.floor(qty), condition: cond === 'N' ? 'new' : cond === 'U' ? 'used' : 'any' });
  }
  return { items, skipped };
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export function toBrickLinkXml(items: BrickLinkItem[]): string {
  const rows = items.map((i) => ['  <ITEM>', '    <ITEMTYPE>P</ITEMTYPE>', `    <ITEMID>${esc(i.itemId)}</ITEMID>`, i.color !== null ? `    <COLOR>${i.color}</COLOR>` : null, `    <MINQTY>${i.qty}</MINQTY>`, i.maxPrice ? `    <MAXPRICE>${i.maxPrice.toFixed(2)}</MAXPRICE>` : null,
    `    <CONDITION>${i.condition === 'new' ? 'N' : i.condition === 'used' ? 'U' : 'X'}</CONDITION>`, i.remarks ? `    <REMARKS>${esc(i.remarks)}</REMARKS>` : null, '  </ITEM>'].filter(Boolean).join('\n'));
  return `<INVENTORY>\n${rows.join('\n')}\n</INVENTORY>\n`;
}

/** Rebrickable 부품 목록 CSV: Part,Color,Quantity[,Is Spare]. 색은 Rebrickable 번호(대부분 LDraw 코드와 같다) */
export function parseRebrickableCsv(csv: string): { items: { part: string; color: number; qty: number }[]; skipped: number } {
  const lines = csv.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return { items: [], skipped: 0 };
  const head = lines[0]!.toLowerCase().split(',').map((h) => h.trim());
  const pi = head.indexOf('part'), ci = head.indexOf('color'), qi = head.indexOf('quantity'), si = head.indexOf('is spare');
  if (pi < 0 || ci < 0 || qi < 0) throw new Error('Expected a CSV with Part, Color and Quantity columns.');
  const items: { part: string; color: number; qty: number }[] = []; let skipped = 0;
  for (const l of lines.slice(1)) {
    const c = l.split(',').map((x) => x.trim().replace(/^"|"$/g, ''));
    const qty = Number(c[qi]); const color = Number(c[ci]);
    if (!c[pi] || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(color) || (si >= 0 && /^(true|1)$/i.test(c[si] ?? ''))) { skipped++; continue; }
    items.push({ part: c[pi]!.toLowerCase(), color, qty: Math.floor(qty) });
  }
  return { items, skipped };
}

export function toCsv(rows: { part: string; color: number; qty: number }[]): string {
  return ['Part,Color,Quantity', ...rows.map((r) => `${r.part},${r.color},${r.qty}`)].join('\n') + '\n';
}
