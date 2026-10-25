import { z } from 'zod';
import { PreferencesInput } from '../../parts/service.js';

export const IdParam = z.object({ id: z.uuid() });
export const LineParam = z.object({ id: z.uuid(), lineId: z.uuid() });
export const FormatQuery = z.object({ format: z.enum(['json', 'csv']).default('json') });
export const PlanBody = z.object({ releaseId: z.uuid(), title: z.string().trim().min(1).max(120).optional(), preferences: PreferencesInput.default(PreferencesInput.parse({})) });
export const PlanPatch = z.object({ title: z.string().trim().min(1).max(120).optional(), status: z.enum(['active', 'completed', 'archived']).optional() });
export const ChecklistPatch = z.object({ manualStatus: z.enum(['todo', 'ordered', 'received', 'skipped']).optional(), note: z.string().max(300).optional() });
const AlternativeRow = z.object({
  fromPartId: z.string().trim().toLowerCase().min(1).max(64), fromColorId: z.number().int(),
  toPartId: z.string().trim().toLowerCase().min(1).max(64), toColorId: z.number().int(),
  kind: z.enum(['same_mold', 'color_variant', 'different_part']), structural: z.boolean().default(false),
  creatorApproved: z.boolean().default(false), notes: z.string().max(300).default(''),
});
export const AlternativesPut = z.object({ rows: z.array(AlternativeRow).max(500) });
export { PreferencesInput };

export type FormatInput = z.infer<typeof FormatQuery>;
export type PlanInput = z.infer<typeof PlanBody>;
export type PlanPatchInput = z.infer<typeof PlanPatch>;
export type ChecklistInput = z.infer<typeof ChecklistPatch>;
export type AlternativesInput = z.infer<typeof AlternativesPut>;
export type Preferences = z.infer<typeof PreferencesInput>;
