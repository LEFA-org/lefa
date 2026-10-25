import { z } from 'zod';

export const IdParam = z.object({ id: z.uuid() });
export const NoteParam = z.object({ id: z.uuid(), noteId: z.uuid() });
export const StartBody = z.object({ releaseId: z.uuid(), planId: z.uuid().optional() });
export const ListQuery = z.object({ status: z.enum(['open', 'completed', 'all']).default('open') });
const StepRef = z.string().regex(/^p[1-9][0-9]{0,4}$/);
export const ProgressBody = z.object({
  /** The revision the client last saw; a stale one never moves the position (cross-device conflict). */
  revision: z.number().int().min(0),
  page: z.number().int().min(1).optional(),
  check: z.array(StepRef).max(500).default([]),
  uncheck: z.array(StepRef).max(500).default([]),
});
export const SessionPatch = z.object({ status: z.enum(['paused', 'in_progress']).optional(), blocked: z.boolean().optional() });
export const NoteBody = z.object({ page: z.number().int().min(1), kind: z.enum(['note', 'bookmark']).default('note'), content: z.string().trim().max(1000).default('') });
export const NoteEdit = z.object({ content: z.string().trim().min(1).max(1000) });
export const UpgradeBody = z.object({ releaseId: z.uuid() });
export const ReviewBody = z.object({
  accuracy: z.number().int().min(1).max(5),
  difficulty: z.number().int().min(1).max(5),
  buildMinutes: z.number().int().min(1).max(100000).nullable().default(null),
  comment: z.string().trim().max(2000).default(''),
  mediaAssetId: z.uuid().nullable().default(null),
  visibility: z.enum(['public', 'private']).default('public'),
  tagCreator: z.boolean().default(true),
});
export const ReviewEdit = z.object({ comment: z.string().trim().max(2000).optional(), visibility: z.enum(['public', 'private']).optional() });

export type IdParams = z.infer<typeof IdParam>;
export type NoteParams = z.infer<typeof NoteParam>;
export type StartInput = z.infer<typeof StartBody>;
export type ListQueryInput = z.infer<typeof ListQuery>;
export type ProgressInput = z.infer<typeof ProgressBody>;
export type SessionPatchInput = z.infer<typeof SessionPatch>;
export type NoteInput = z.infer<typeof NoteBody>;
export type NoteEditInput = z.infer<typeof NoteEdit>;
export type UpgradeInput = z.infer<typeof UpgradeBody>;
export type ReviewInput = z.infer<typeof ReviewBody>;
export type ReviewEditInput = z.infer<typeof ReviewEdit>;
