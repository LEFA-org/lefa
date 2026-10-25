import { z } from 'zod';

export const QueueQuery = z.object({
  type: z.enum(['rights', 'cases', 'releases']).default('cases'),
  status: z.string().max(40).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export const RightsReview = z.object({
  reviewState: z.enum(['approved', 'rejected', 'needs_info', 'revoked']),
  note: z.string().trim().min(1, '검토 의견을 남겨 주세요.').max(2000),
});
export const CaseUpdate = z.object({
  status: z.enum(['in_review', 'temporary_action', 'awaiting_response', 'resolved_restored', 'resolved_removed', 'dismissed']).optional(),
  note: z.string().trim().max(4000).optional(),
  escalatedTo: z.enum(['ops_lead', 'legal', 'product']).nullable().optional(),
});
export const ReleaseReview = z.object({
  status: z.enum(['draft', 'published', 'paused', 'removed']),
  note: z.string().trim().min(1).max(2000),
});
export const IdParam = z.object({ id: z.uuid() });
export const AuditQuery = z.object({
  objectType: z.string().max(40).optional(),
  objectId: z.uuid().optional(),
  actorId: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

export type QueueInput = z.infer<typeof QueueQuery>;
export type RightsReviewInput = z.infer<typeof RightsReview>;
export type CaseUpdateInput = z.infer<typeof CaseUpdate>;
export type ReleaseReviewInput = z.infer<typeof ReleaseReview>;
export type IdInput = z.infer<typeof IdParam>;
export type AuditInput = z.infer<typeof AuditQuery>;
