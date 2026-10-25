import { z } from 'zod';

export const IdParam = z.object({ id: z.uuid() });
export const MediaParam = z.object({ id: z.uuid(), mediaId: z.uuid() });
export const SizeQuery = z.object({ size: z.enum(['thumb', 'large', 'original']).default('large') });
export const AddBody = z.object({
  assetId: z.uuid(),
  caption: z.string().trim().max(300).default(''),
  altText: z.string().trim().max(300).default(''),
});
export const EditBody = z.object({ caption: z.string().trim().max(300).optional(), altText: z.string().trim().max(300).optional() });
export const OrderBody = z.object({ mediaIds: z.array(z.uuid()).min(1).max(50) });

export type IdParams = z.infer<typeof IdParam>;
export type MediaParams = z.infer<typeof MediaParam>;
export type SizeInput = z.infer<typeof SizeQuery>;
export type AddInput = z.infer<typeof AddBody>;
export type EditInput = z.infer<typeof EditBody>;
export type OrderInput = z.infer<typeof OrderBody>;
