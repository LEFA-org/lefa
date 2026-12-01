// BrickLink XML (Wanted List · Inventory) 와 Rebrickable CSV 읽기 · 쓰기
/** badColor: 색 칸이 있었지만 정수 색 번호가 아니었다 (그 글자) — 색을 지어내지 않고 "색을 모름"으로 가져와 확인을 받는다 */
export type BrickLinkItem = { itemId: string; color: number | null; qty: number; condition: 'new' | 'used' | 'any'; remarks?: string; maxPrice?: number | null; badColor?: string };

/** 한 줄 수량의 위쪽 한계 (손으로 넣는 것과 같다). 넘거나 숫자가 아니거나 1보다 작으면 그 줄은 건너뛴다 — 말없이 깎거나 0으로 두지 않는다 */
export const MAX_QTY = 100000;
/** 부품 번호로 받는 글자: 문자 · 숫자 · . _ - 만, 40자까지 */
export const PART_ID = /^[\w.-]{1,40}$/;
/** 수량 글자 → 정수. 0.5처럼 내림하면 0이 되는 것 · 너무 큰 것 · 숫자가 아닌 것은 null */
export function parseQty(raw: string | undefined): number | null {
  if (raw === undefined || raw.trim() === '') return null;
  const n = Math.floor(Number(raw));
  return Number.isFinite(n) && n >= 1 && n <= MAX_QTY ? n : null;
}

const tag = (block: string, name: string) => new RegExp(`<${name}>\\s*([^<]*?)\\s*</${name}>`, 'i').exec(block)?.[1];

export function parseBrickLinkXml(xml: string): { items: BrickLinkItem[]; skipped: number } {
  const items: BrickLinkItem[] = []; let skipped = 0;
  for (const m of xml.matchAll(/<ITEM>([\s\S]*?)<\/ITEM>/gi)) {
    const b = m[1]!; const type = (tag(b, 'ITEMTYPE') ?? 'P').toUpperCase(); const id = tag(b, 'ITEMID');
    const qty = parseQty(tag(b, 'QTY') ?? tag(b, 'MINQTY') ?? '1');
    if (type !== 'P' || !id || !PART_ID.test(id) || qty === null) { skipped++; continue; }
    const raw = tag(b, 'COLOR'); const n = raw === undefined || raw === '' ? null : Number(raw);
    const color = n !== null && Number.isInteger(n) && n >= 0 ? n : null;
    // 상태 칸이 없는 목록(세트 · 내 부품 목록 내보내기)은 상태를 말하지 않는 것 — 우리 기본인 새것으로. 칸이 있는데 N · U가 아니면(X = 상관없음 · 모르는 글자) "any"로 두어 확인을 받는다
    const cond = (tag(b, 'CONDITION') || 'N').toUpperCase();
    items.push({ itemId: id, color, qty, condition: cond === 'N' ? 'new' : cond === 'U' ? 'used' : 'any', ...(raw && color === null ? { badColor: raw } : {}) });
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
  // 엑셀이 저장한 CSV는 맨 앞에 BOM(\uFEFF)이 붙는다 — 첫 칸 이름이 어긋나지 않게
  const lines = csv.replace(/^\uFEFF/, '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return { items: [], skipped: 0 };
  const head = lines[0]!.toLowerCase().split(',').map((h) => h.trim().replace(/^"|"$/g, ''));
  const pi = head.indexOf('part'), ci = head.indexOf('color'), qi = head.indexOf('quantity'), si = head.indexOf('is spare');
  if (pi < 0 || ci < 0 || qi < 0) throw new Error('Expected a CSV with Part, Color and Quantity columns.');
  const items: { part: string; color: number; qty: number }[] = []; let skipped = 0;
  for (const l of lines.slice(1)) {
    const c = l.split(',').map((x) => x.trim().replace(/^"|"$/g, ''));
    const qty = parseQty(c[qi]); const color = c[ci] === undefined || c[ci] === '' ? NaN : Number(c[ci]);
    if (!c[pi] || !PART_ID.test(c[pi]!) || qty === null || !Number.isInteger(color) || (si >= 0 && /^(true|1)$/i.test(c[si] ?? ''))) { skipped++; continue; }
    items.push({ part: c[pi]!.toLowerCase(), color, qty });
  }
  return { items, skipped };
}

export function toCsv(rows: { part: string; color: number; qty: number }[]): string {
  return ['Part,Color,Quantity', ...rows.map((r) => `${r.part},${r.color},${r.qty}`)].join('\n') + '\n';
}
