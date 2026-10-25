import { z } from 'zod';
import { PURPOSES } from '../../files/inspect.js';

export const PresignBody = z.object({
  filename: z.string().trim().min(1).max(200),
  mime: z.string().max(100),
  byteSize: z.number().int().positive(),
  purpose: z.enum(PURPOSES),
  visibility: z.enum(['private', 'public']).default('private'),
});
export const IdParam = z.object({ id: z.uuid() });
export const SigQuery = z.object({ exp: z.string(), sig: z.string() });

export type PresignInput = z.infer<typeof PresignBody>;
export type SigInput = z.infer<typeof SigQuery>;
