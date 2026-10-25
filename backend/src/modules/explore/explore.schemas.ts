import { z } from 'zod';
import { CATEGORIES } from '../../shared/common.js';

export const ExploreQuery = z.object({
  // No opaque "popular" ranking (COM-04): recent, manual curation, or people you follow.
  sort: z.enum(['recent', 'featured', 'following']).default('recent'),
  category: z.enum(CATEGORIES).optional(),
  tag: z.string().trim().max(40).optional(),
  q: z.string().trim().max(100).optional(),
  buildable: z.enum(['1', 'true']).optional(),
  status: z.enum(['wip', 'completed']).optional(),
  creator: z.string().trim().max(30).optional(),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(48).default(24),
});
export const SearchQuery = z.object({ q: z.string().trim().min(1).max(100) });

export type ExploreInput = z.infer<typeof ExploreQuery>;
export type SearchInput = z.infer<typeof SearchQuery>;
