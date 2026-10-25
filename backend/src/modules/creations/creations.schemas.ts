import { z } from 'zod';
import { CATEGORIES } from '../../shared/common.js';

const Tags = z.array(z.string().trim().min(1).max(40)).max(10);

export const CreateBody = z.object({
  title: z.string().trim().min(1).max(120),
  tagline: z.string().trim().max(140).default(''),
  summary: z.string().max(2000).default(''),
  category: z.enum(CATEGORIES).default('other'),
  buildStatus: z.enum(['wip', 'completed']).default('wip'),
  tags: Tags.default([]),
  slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(80).optional(),
});
export const UpdateBody = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  tagline: z.string().trim().max(140).optional(),
  summary: z.string().max(2000).optional(),
  category: z.enum(CATEGORIES).optional(),
  buildStatus: z.enum(['wip', 'completed']).optional(),
  tags: Tags.optional(),
  visibility: z.enum(['private', 'unlisted', 'public']).optional(),
  lifecycleStatus: z.enum(['draft', 'active', 'archived', 'restricted', 'removed']).optional(),
  saleMode: z.enum(['none', 'paid']).optional(),
});
/** An absent body means the defaults. */
export const PublishBody = z.preprocess((v) => v ?? {}, z.object({ visibility: z.enum(['public', 'unlisted']).default('public') }));
export const IdParam = z.object({ id: z.uuid() });

export type CreateInput = z.infer<typeof CreateBody>;
export type UpdateInput = z.infer<typeof UpdateBody>;
export type PublishInput = z.infer<typeof PublishBody>;
export type IdParams = z.infer<typeof IdParam>;
