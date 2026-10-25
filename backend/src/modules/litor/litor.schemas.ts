import { z } from 'zod';

export const IdParam = z.object({ id: z.uuid() });
export const ConnectBody = z.object({ deviceLabel: z.string().trim().max(60).default(''), grants: z.array(z.literal('publish_drafts')).min(1), agree: z.literal(true) });
export const DisconnectBody = z.object({ connectionId: z.uuid() });
/** Publish contract (PRD S7 §5). Litor never publishes: whatever it asks, LEFA makes a private draft. */
export const PublishBody = z.object({
  schema_version: z.literal('1.0'),
  creation_id: z.uuid().nullable().optional(),
  local_project_ref: z.string().trim().min(1).max(200),
  model_hash: z.string().regex(/^[0-9a-f]{64}$/),
  title: z.string().trim().min(1).max(120).optional(),
  version: z.string().regex(/^[0-9]+\.[0-9]+(\.[0-9]+)?$/).optional(),
  changelog: z.string().max(5000).optional(),
  manifest: z.object({
    model_asset: z.uuid(),
    render_assets: z.array(z.uuid()).max(10).default([]),
    bom_asset: z.uuid(),
    step_graph_asset: z.uuid().nullable().optional(),
    revision_delta_asset: z.uuid().nullable().optional(),
    /** Litor ANALYZE output, passed through as labelled warnings — LEFA does not recompute it. */
    analysis: z.object({
      tool: z.string().max(60), version: z.string().max(40),
      warnings: z.array(z.object({ code: z.string().max(60), message: z.string().max(500), step: z.number().int().optional() })).max(100),
    }).optional(),
  }),
  permissions: z.object({ visibility: z.enum(['private']).default('private'), publish_requested: z.boolean().default(false) }).default({ visibility: 'private', publish_requested: false }),
});
export const BuildLogBody = z.object({ title: z.string().trim().min(1).max(120), body: z.string().max(5000).default('') });

export type IdInput = z.infer<typeof IdParam>;
export type ConnectInput = z.infer<typeof ConnectBody>;
export type DisconnectInput = z.infer<typeof DisconnectBody>;
export type PublishInput = z.infer<typeof PublishBody>;
export type BuildLogInput = z.infer<typeof BuildLogBody>;
