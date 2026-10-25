import { z } from 'zod';

export const PartParam = z.object({ partId: z.string().trim().toLowerCase().min(1).max(64) });
export const IdParam = z.object({ id: z.uuid() });
export const LineParam = z.object({ id: z.uuid(), lineId: z.uuid() });
export const SearchQuery = z.object({ q: z.string().trim().max(100).optional(), limit: z.coerce.number().int().min(1).max(60).default(30) });
export const CollectionBody = z.object({ name: z.string().trim().min(1).max(60) });
const Condition = z.enum(['new', 'used', 'damaged']);
const Allocation = z.enum(['free', 'in_set', 'lent']);
export const LineBody = z.object({
  partId: z.string().trim().toLowerCase().min(1).max(64).regex(/^\S+$/),
  colorId: z.number().int(),
  quantity: z.number().int().min(1).max(1000000),
  condition: Condition.default('used'),
  allocation: Allocation.default('free'),
  notes: z.string().max(300).default(''),
  /** add: increase an existing line · set: replace its quantity. */
  mode: z.enum(['add', 'set']).default('add'),
});
export const LinePatch = z.object({ quantity: z.number().int().min(1).max(1000000).optional(), notes: z.string().max(300).optional() });
export const ImportBody = z.object({ csv: z.string().max(4 * 1024 * 1024), mode: z.enum(['add', 'replace']).default('add'), apply: z.boolean().default(false) });
// No defaults on the shape: a PATCH must leave omitted fields untouched.
const SellerShape = {
  name: z.string().trim().min(1).max(100),
  country: z.string().regex(/^[A-Z]{2}$/),
  website: z.string().regex(/^https:\/\//).max(300).nullable(),
  shipsTo: z.array(z.string().regex(/^[A-Z]{2}$/)).max(50),
  currency: z.string().regex(/^[A-Z]{3}$/),
  minOrderMinor: z.number().int().min(0).nullable(),
  shippingState: z.enum(['confirmed', 'estimated', 'unknown']),
  shippingMinor: z.number().int().min(0).nullable(),
  dataSource: z.string().trim().min(1).max(300),
  isDemo: z.boolean(),
  active: z.boolean(),
};
export const SellerBody = z.object({
  ...SellerShape,
  website: SellerShape.website.default(null), shipsTo: SellerShape.shipsTo.default([]), currency: SellerShape.currency.default('KRW'),
  minOrderMinor: SellerShape.minOrderMinor.default(null), shippingState: SellerShape.shippingState.default('unknown'),
  shippingMinor: SellerShape.shippingMinor.default(null), isDemo: SellerShape.isDemo.default(false), active: SellerShape.active.default(true),
});
export const SellerPatch = z.object(SellerShape).partial();
export const OfferImport = z.object({
  sellerId: z.uuid(), csv: z.string().max(4 * 1024 * 1024),
  capturedAt: z.iso.datetime().optional(), ttlHours: z.number().int().min(1).max(24 * 30).default(72), apply: z.boolean().default(false),
});
export const IdentifierImport = z.object({ csv: z.string().max(4 * 1024 * 1024), apply: z.boolean().default(false) });

export type SearchInput = z.infer<typeof SearchQuery>;
export type CollectionInput = z.infer<typeof CollectionBody>;
export type LineInput = z.infer<typeof LineBody>;
export type LinePatchInput = z.infer<typeof LinePatch>;
export type ImportInput = z.infer<typeof ImportBody>;
export type SellerInput = z.infer<typeof SellerBody>;
export type SellerPatchInput = z.infer<typeof SellerPatch>;
export type OfferImportInput = z.infer<typeof OfferImport>;
export type IdentifierImportInput = z.infer<typeof IdentifierImport>;
