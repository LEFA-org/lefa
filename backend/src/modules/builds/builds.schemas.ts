import { z } from 'zod';
import { READINESS_KINDS } from '../../builds/readiness.js';

export const IdParam = z.object({ id: z.uuid() });
export const RowParam = z.object({ id: z.uuid(), rowId: z.uuid() });
export const AttachBody = z.object({ assetId: z.uuid(), kind: z.enum(['instructions', 'model', 'step_graph']) });
const BomRowInput = z.object({
  partId: z.string().trim().min(1).max(64), colorId: z.number().int(), quantity: z.number().int(),
  optional: z.boolean().default(false), notes: z.string().max(300).default(''),
});
export const BomPut = z.object({ rows: z.array(BomRowInput).max(5000) });
export const ImportBody = z.object({
  source: z.enum(['csv', 'model']),
  csv: z.string().max(1024 * 1024).optional(),
  apply: z.boolean().default(false),
});
export const BomQuery = z.object({ format: z.enum(['json', 'csv']).default('json') });
export const DiffQuery = z.object({ against: z.uuid().optional() });
export const EvidenceBody = z.object({ assetId: z.uuid(), notes: z.string().trim().max(2000).default('') });
export const StaffCheck = z.object({ state: z.string().max(20), notes: z.string().trim().min(1).max(2000) });
export const KindParam = z.object({ id: z.uuid(), kind: z.enum(READINESS_KINDS) });

export type IdParams = z.infer<typeof IdParam>;
export type RowParams = z.infer<typeof RowParam>;
export type AttachInput = z.infer<typeof AttachBody>;
export type BomPutInput = z.infer<typeof BomPut>;
export type ImportInput = z.infer<typeof ImportBody>;
export type BomQueryInput = z.infer<typeof BomQuery>;
export type DiffQueryInput = z.infer<typeof DiffQuery>;
export type EvidenceInput = z.infer<typeof EvidenceBody>;
export type StaffCheckInput = z.infer<typeof StaffCheck>;
export type KindParams = z.infer<typeof KindParam>;
