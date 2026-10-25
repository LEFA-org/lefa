import { z } from 'zod';

export const IdParam = z.object({ id: z.uuid() });
export const ArticleBody = z.object({
  slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(80),
  title: z.string().trim().min(1).max(160),
  summary: z.string().max(500).default(''),
  body: z.string().max(30000).default(''),
  heroAssetId: z.uuid().nullable().default(null),
  creations: z.array(z.object({ creationId: z.uuid(), note: z.string().max(500).default('') })).max(30).default([]),
});
export const ArticleUpdate = z.object({
  slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(80).optional(),
  title: z.string().trim().min(1).max(160).optional(),
  summary: z.string().max(500).optional(),
  body: z.string().max(30000).optional(),
  heroAssetId: z.uuid().nullable().optional(),
  state: z.enum(['draft', 'published', 'archived']).optional(),
  creations: z.array(z.object({ creationId: z.uuid(), note: z.string().max(500).default('') })).max(30).optional(),
});
export const FeatureBody = z.object({ featured: z.boolean() });

export type IdParams = z.infer<typeof IdParam>;
export type ArticleInput = z.infer<typeof ArticleBody>;
export type ArticleUpdateInput = z.infer<typeof ArticleUpdate>;
export type FeatureInput = z.infer<typeof FeatureBody>;
