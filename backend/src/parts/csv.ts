import { parseCsv } from '../builds/bom.js';
import type { Allocation, Condition } from './plan.js';

/** Collection CSV (PRT-06): duplicates are merged and reported, never silently dropped. */
export interface CollectionRow { partId: string; colorId: number; quantity: number; condition: Condition; allocation: Allocation; notes: string; line: number }
export interface CsvIssue { line?: number; code: 'header' | 'part_id' | 'color_id' | 'qty' | 'condition' | 'allocation' | 'too_many'; message: string }

const MAX_ROWS = 20000;
const CONDITIONS: Record<string, Condition> = { new: 'new', n: 'new', 새것: 'new', 신품: 'new', used: 'used', u: 'used', 중고: 'used', damaged: 'damaged', 손상: 'damaged' };
const ALLOCATIONS: Record<string, Allocation> = { free: 'free', 사용가능: 'free', in_set: 'in_set', 세트: 'in_set', lent: 'lent', 대여: 'lent' };

const pick = (header: string[], ...names: string[]) => header.findIndex((h) => names.includes(h));

export function rowsFromCollectionCsv(text: string): { rows: CollectionRow[]; errors: CsvIssue[]; merged: Array<{ line: number; into: number }> } {
  const table = parseCsv(text);
  if (!table.length) return { rows: [], errors: [{ code: 'header', message: '빈 CSV입니다.' }], merged: [] };
  const header = table[0]!.map((h) => h.trim().toLowerCase());
  const iPart = pick(header, 'part_id', 'part', 'part_num', '부품');
  const iColor = pick(header, 'color_id', 'color', '색상');
  const iQty = pick(header, 'quantity', 'qty', '수량');
  if (iPart < 0 || iColor < 0 || iQty < 0) {
    return { rows: [], errors: [{ code: 'header', message: `머리행에 part_id, color_id, quantity가 필요합니다. (받은 머리행: ${header.join(', ')})` }], merged: [] };
  }
  const iCond = pick(header, 'condition', '상태');
  const iAlloc = pick(header, 'allocation', '보관');
  const iNotes = pick(header, 'notes', '메모');
  const errors: CsvIssue[] = [];
  const merged: Array<{ line: number; into: number }> = [];
  const byKey = new Map<string, CollectionRow>();
  const body = table.slice(1);
  if (body.length > MAX_ROWS) errors.push({ code: 'too_many', message: `한 번에 ${MAX_ROWS}행까지 가져올 수 있어요.` });
  body.slice(0, MAX_ROWS).forEach((cells, i) => {
    const line = i + 2;
    const partId = (cells[iPart] ?? '').trim().toLowerCase().replace(/\.dat$/, '');
    const colorId = Number((cells[iColor] ?? '').trim());
    const quantity = Number((cells[iQty] ?? '').trim());
    const condRaw = iCond >= 0 ? (cells[iCond] ?? '').trim().toLowerCase() : '';
    const allocRaw = iAlloc >= 0 ? (cells[iAlloc] ?? '').trim().toLowerCase() : '';
    if (!partId || partId.length > 64 || /\s/.test(partId)) return void errors.push({ line, code: 'part_id', message: '부품 번호가 비어 있거나 잘못되었습니다.' });
    if (!Number.isInteger(colorId) || (cells[iColor] ?? '').trim() === '') return void errors.push({ line, code: 'color_id', message: `색상 번호가 숫자가 아닙니다 (${partId}).` });
    if (!Number.isInteger(quantity) || quantity <= 0 || quantity > 1000000) return void errors.push({ line, code: 'qty', message: `수량은 1 이상의 정수여야 합니다 (${partId}).` });
    const condition = condRaw ? CONDITIONS[condRaw] : 'used';
    if (!condition) return void errors.push({ line, code: 'condition', message: `상태는 new/used/damaged 중 하나여야 합니다 (${condRaw}).` });
    const allocation = allocRaw ? ALLOCATIONS[allocRaw] : 'free';
    if (!allocation) return void errors.push({ line, code: 'allocation', message: `보관 상태는 free/in_set/lent 중 하나여야 합니다 (${allocRaw}).` });
    const k = `${partId}|${colorId}|${condition}|${allocation}`;
    const prev = byKey.get(k);
    if (prev) {
      prev.quantity += quantity;
      merged.push({ line, into: prev.line });
      return;
    }
    byKey.set(k, { partId, colorId, quantity, condition, allocation, notes: iNotes >= 0 ? (cells[iNotes] ?? '').slice(0, 300) : '', line });
  });
  return { rows: [...byKey.values()], errors, merged };
}
