import { z } from 'zod';

// Separate permission scopes (공통 권리 원칙): each use is granted independently.
export const RightsScope = z
  .object({
    photo_display: z.boolean().default(false),
    model_publish: z.boolean().default(false),
    instructions_distribution: z.boolean().default(false),
    paid_sale: z.boolean().default(false),
    physical_kit: z.boolean().default(false),
  })
  .strict();

// No defaults here: on PATCH an omitted field must stay untouched, never reset to a default.
const RightsShape = {
  rightsType: z.enum(['original', 'co_creation', 'third_party_ip', 'licensed']),
  scope: RightsScope,
  ipHolder: z.string().max(200),
  territory: z.string().regex(/^(GLOBAL|[A-Z]{2})(,[A-Z]{2})*$/),
  validUntil: z.iso.date().nullable(),
  evidenceAssetId: z.uuid().nullable(),
  declaration: z.string().max(4000),
};
export const RightsFields = z.object({
  ...RightsShape,
  ipHolder: RightsShape.ipHolder.default(''),
  territory: RightsShape.territory.default('GLOBAL'),
  validUntil: RightsShape.validUntil.default(null),
  evidenceAssetId: RightsShape.evidenceAssetId.default(null),
  declaration: RightsShape.declaration.default(''),
});
export const RightsUpdate = z.object(RightsShape).partial().extend({
  // Owner-side transitions only; review outcomes go through /admin/reviews.
  reviewState: z.enum(['draft', 'submitted']).optional(),
});

export const CreationParam = z.object({ creationId: z.uuid() });
export const IdParam = z.object({ id: z.uuid() });

export type RightsInput = z.infer<typeof RightsFields>;
export type RightsUpdateInput = z.infer<typeof RightsUpdate>;
