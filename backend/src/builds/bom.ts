/** BOM rows, CSV round-trip and comparison (PRD S2 BLD-02, BLD-04, BLD-07). */

export interface BomRow { partId: string; colorId: number; quantity: number; optional: boolean; notes: string }
export interface BomIssue { line?: number; code: 'qty' | 'duplicate' | 'part_id' | 'color_id' | 'header' | 'too_many'; message: string }

export const CSV_HEADER = ['part_id', 'color_id', 'quantity', 'optional', 'notes', 'part_name', 'color_name'];
const MAX_ROWS = 5000;

const csvCell = (v: string | number | boolean) => {
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export const csvRow = (cells: Array<string | number | boolean>) => cells.map(csvCell).join(',');

export function toCsv(rows: Array<BomRow & { partName?: string | null; colorName?: string | null }>): string {
  const body = rows.map((r) =>
    [r.partId, r.colorId, r.quantity, r.optional ? 'true' : 'false', r.notes, r.partName ?? '', r.colorName ?? ''].map(csvCell).join(','));
  return [CSV_HEADER.join(','), ...body].join('\r\n') + '\r\n';
}

/** RFC 4180-ish parser (quoted fields, escaped quotes, CRLF). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const src = text.replace(/^﻿/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== '')) rows.push(row);
  return rows;
}

/** Validates rows; duplicates and non-positive quantities are errors (BLD-04), never silently merged. */
export function validateRows(input: Array<Partial<BomRow> & { line?: number }>): { rows: BomRow[]; errors: BomIssue[] } {
  const errors: BomIssue[] = [];
  const rows: BomRow[] = [];
  const seen = new Map<string, number | undefined>();
  if (input.length > MAX_ROWS) errors.push({ code: 'too_many', message: `부품표는 ${MAX_ROWS}행까지 가능합니다.` });
  for (const r of input.slice(0, MAX_ROWS)) {
    const partId = String(r.partId ?? '').trim().toLowerCase().replace(/\.dat$/, '');
    const colorId = Number(r.colorId);
    const quantity = Number(r.quantity);
    if (!partId || partId.length > 64 || /\s/.test(partId)) { errors.push({ line: r.line, code: 'part_id', message: '부품 번호가 비어 있거나 잘못되었습니다.' }); continue; }
    if (!Number.isInteger(colorId)) { errors.push({ line: r.line, code: 'color_id', message: `색상 번호가 숫자가 아닙니다 (${partId}).` }); continue; }
    if (!Number.isInteger(quantity) || quantity <= 0 || quantity > 100000) { errors.push({ line: r.line, code: 'qty', message: `수량은 1 이상의 정수여야 합니다 (${partId}).` }); continue; }
    const optional = !!r.optional;
    const key = `${partId}|${colorId}|${optional}`;
    if (seen.has(key)) {
      errors.push({ line: r.line, code: 'duplicate', message: `중복 행: ${partId} / 색 ${colorId}${seen.get(key) ? ` (${seen.get(key)}행과 중복)` : ''}` });
      continue;
    }
    seen.set(key, r.line);
    rows.push({ partId, colorId, quantity, optional, notes: String(r.notes ?? '').slice(0, 300) });
  }
  return { rows, errors };
}

export function rowsFromCsv(text: string): { rows: BomRow[]; errors: BomIssue[] } {
  const table = parseCsv(text);
  if (!table.length) return { rows: [], errors: [{ code: 'header', message: '빈 CSV입니다.' }] };
  const header = table[0]!.map((h) => h.trim().toLowerCase());
  const idx = (name: string) => header.indexOf(name);
  if (idx('part_id') < 0 || idx('color_id') < 0 || idx('quantity') < 0) {
    return { rows: [], errors: [{ code: 'header', message: `머리행에 part_id, color_id, quantity가 필요합니다. (받은 머리행: ${header.join(', ')})` }] };
  }
  const truthy = (v: string | undefined) => /^(true|1|y|yes|o|예)$/i.test((v ?? '').trim());
  return validateRows(table.slice(1).map((cells, i) => ({
    line: i + 2,
    partId: cells[idx('part_id')],
    colorId: cells[idx('color_id')]?.trim() as unknown as number,
    quantity: cells[idx('quantity')]?.trim() as unknown as number,
    optional: idx('optional') >= 0 ? truthy(cells[idx('optional')]) : false,
    notes: idx('notes') >= 0 ? cells[idx('notes')] : '',
  })));
}

const key = (r: { partId: string; colorId: number }) => `${r.partId}|${r.colorId}`;

/** Required-quantity diff between two BOMs (optional rows ignored for accuracy checks). */
export function diffBom(
  before: Array<{ partId: string; colorId: number; quantity: number; optional?: boolean }>,
  after: Array<{ partId: string; colorId: number; quantity: number; optional?: boolean }>,
) {
  const sum = (rows: typeof before) => {
    const m = new Map<string, number>();
    for (const r of rows) if (!r.optional) m.set(key(r), (m.get(key(r)) ?? 0) + r.quantity);
    return m;
  };
  const a = sum(before);
  const b = sum(after);
  const added: Array<{ partId: string; colorId: number; quantity: number }> = [];
  const removed: typeof added = [];
  const changed: Array<{ partId: string; colorId: number; from: number; to: number }> = [];
  for (const [k, q] of b) {
    const [partId, colorId] = k.split('|') as [string, string];
    if (!a.has(k)) added.push({ partId, colorId: Number(colorId), quantity: q });
    else if (a.get(k) !== q) changed.push({ partId, colorId: Number(colorId), from: a.get(k)!, to: q });
  }
  for (const [k, q] of a) {
    if (!b.has(k)) {
      const [partId, colorId] = k.split('|') as [string, string];
      removed.push({ partId, colorId: Number(colorId), quantity: q });
    }
  }
  return { added, removed, changed, identical: !added.length && !removed.length && !changed.length };
}
