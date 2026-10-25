import { z } from 'zod';

export const IdParam = z.object({ id: z.uuid() });
export const EntryParam = z.object({ id: z.uuid(), entryId: z.uuid() });
export const CommentBody = z.object({ body: z.string().trim().min(1).max(2000), parentId: z.uuid().optional() });
export const CommentEdit = z.object({ body: z.string().trim().min(1).max(2000) });
export const SaveBody = z.object({ creationId: z.uuid() });
export const BuildLogBody = z.object({
  title: z.string().trim().min(1).max(120),
  body: z.string().max(5000).default(''),
  assetId: z.uuid().nullable().default(null),
  releaseId: z.uuid().nullable().default(null),
  happenedAt: z.iso.date().optional(),
});
export const BuildLogEdit = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  body: z.string().max(5000).optional(),
  assetId: z.uuid().nullable().optional(),
  happenedAt: z.iso.date().optional(),
});
export const ReadBody = z.object({ ids: z.array(z.uuid()).max(100).optional(), all: z.boolean().optional() });
export const PrefsBody = z.object({
  follow_uploads: z.boolean().optional(), comments: z.boolean().optional(), follows: z.boolean().optional(), builds: z.boolean().optional(),
});
const SafeUrl = z.string().trim().max(200).refine((u) => {
  try {
    const url = new URL(u);
    return url.protocol === 'https:' && !url.username && !url.password && url.hostname.includes('.');
  } catch { return false; }
}, 'https:// 로 시작하는 올바른 주소만 쓸 수 있어요.');
export const ProfileExtras = z.object({
  links: z.array(z.object({ label: z.string().trim().min(1).max(40), url: SafeUrl })).max(5).optional(),
  pinnedCreationId: z.uuid().nullable().optional(),
});

export type IdParams = z.infer<typeof IdParam>;
export type EntryParams = z.infer<typeof EntryParam>;
export type CommentInput = z.infer<typeof CommentBody>;
export type CommentEditInput = z.infer<typeof CommentEdit>;
export type SaveInput = z.infer<typeof SaveBody>;
export type BuildLogInput = z.infer<typeof BuildLogBody>;
export type BuildLogEditInput = z.infer<typeof BuildLogEdit>;
export type ReadInput = z.infer<typeof ReadBody>;
export type PrefsInput = z.infer<typeof PrefsBody>;
export type ProfileExtrasInput = z.infer<typeof ProfileExtras>;
