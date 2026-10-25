import { z } from 'zod';

export const IdParam = z.object({ id: z.uuid() });
const CATEGORY = z.enum(['missing_part', 'instruction_error', 'unstable_build', 'hard_to_read', 'other']);
export const IssueBody = z.object({
  page: z.number().int().min(1),
  category: CATEGORY,
  description: z.string().trim().min(10, '10자 이상 적어 주세요.').max(2000),
  mediaAssetId: z.uuid().nullable().default(null),
  visibility: z.enum(['private', 'public']).default('private'),
  /** "이 문제 때문에 더 진행할 수 없어요" — also flags the session as blocked. */
  blocking: z.boolean().default(false),
});
export const IssuePatch = z.object({
  status: z.enum(['open', 'acknowledged', 'resolved', 'wont_fix']).optional(),
  response: z.string().trim().max(2000).optional(),
  visibility: z.enum(['private', 'public']).optional(),
});
export const CommentBody = z.object({ comment: z.string().trim().min(1).max(2000) });
export const EscalateBody = z.object({ note: z.string().trim().max(2000).default('') });
export const StaffPatch = z.object({ hidden: z.boolean().optional(), status: IssuePatch.shape.status, note: z.string().trim().min(1).max(2000) });
export const IssueQuery = z.object({ status: z.enum(['open', 'acknowledged', 'resolved', 'wont_fix', 'all']).default('all') });
export const AdminQuery = z.object({ filter: z.enum(['escalated', 'open', 'hidden', 'all']).default('escalated') });
export const FaqPut = z.object({ items: z.array(z.object({ question: z.string().trim().min(1).max(200), answer: z.string().trim().min(1).max(2000) })).max(50) });

export type IdParams = z.infer<typeof IdParam>;
export type IssueInput = z.infer<typeof IssueBody>;
export type IssuePatchInput = z.infer<typeof IssuePatch>;
export type CommentInput = z.infer<typeof CommentBody>;
export type EscalateInput = z.infer<typeof EscalateBody>;
export type StaffPatchInput = z.infer<typeof StaffPatch>;
export type IssueQueryInput = z.infer<typeof IssueQuery>;
export type AdminQueryInput = z.infer<typeof AdminQuery>;
export type FaqPutInput = z.infer<typeof FaqPut>;
