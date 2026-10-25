import { z } from 'zod';

export const IdParam = z.object({ id: z.uuid() });
export const ReleaseBody = z.object({
  version: z.string().regex(/^[0-9]+\.[0-9]+(\.[0-9]+)?$/, '예: 1.0 또는 1.0.1'),
  changelog: z.string().max(5000).default(''),
  manifest: z.record(z.string(), z.unknown()).default({}),
  /** Start a new version from an existing release: files are reused, BOM copied (BLD-10). */
  fromReleaseId: z.uuid().optional(),
});
export const ReleaseUpdate = z.object({
  status: z.enum(['draft', 'in_review', 'published', 'paused', 'removed']).optional(),
  changelog: z.string().max(5000).optional(),
  manifest: z.record(z.string(), z.unknown()).optional(),
});

export type ReleaseInput = z.infer<typeof ReleaseBody>;
export type ReleaseUpdateInput = z.infer<typeof ReleaseUpdate>;
