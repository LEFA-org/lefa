import { z } from 'zod';

export const ReportBody = z
  .object({
    objectType: z.enum(['creation', 'release', 'asset', 'profile', 'comment', 'build_log', 'editorial', 'build_issue', 'build_review', 'other']),
    objectId: z.uuid().optional(),
    objectUrl: z.string().trim().max(500).optional(),
    reason: z.enum(['copyright', 'trademark', 'privacy', 'inappropriate', 'spam', 'safety', 'other']),
    details: z.string().trim().min(10, '10자 이상 적어 주세요.').max(5000),
    reporterEmail: z.email().max(254).optional(),
    reporterName: z.string().trim().max(100).optional(),
  })
  .refine((b) => b.objectId || b.objectUrl, { message: '신고 대상(ID 또는 URL)이 필요합니다.', path: ['objectId'] });
export const TrackQuery = z.object({ code: z.string().trim().min(8).max(64) });
export const StatementBody = z.object({ statement: z.string().trim().min(10).max(5000) });
export const IdParam = z.object({ id: z.uuid() });

export type ReportInput = z.infer<typeof ReportBody>;
export type TrackInput = z.infer<typeof TrackQuery>;
export type StatementInput = z.infer<typeof StatementBody>;
export type IdInput = z.infer<typeof IdParam>;
