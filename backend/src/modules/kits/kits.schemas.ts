import { z } from 'zod';

export const IdParam = z.object({ id: z.uuid() });
export const SkuParam = z.object({ sku: z.string().regex(/^[A-Z0-9-]{4,40}$/) });
export const PartnerBody = z.object({
  legalName: z.string().trim().min(1).max(100), displayName: z.string().trim().min(1).max(60),
  businessNumber: z.string().regex(/^[0-9]{3}-[0-9]{2}-[0-9]{5}$/).nullable().default(null),
  contractRef: z.string().trim().max(100).nullable().default(null),
  sellerOfRecord: z.enum(['partner', 'lefa']), fulfillmentScope: z.enum(['partner_packs_and_ships', 'lefa_packs_partner_ships', 'lefa_packs_and_ships']),
  supportScope: z.enum(['partner', 'lefa', 'shared']), supportContact: z.string().trim().min(3).max(200),
  isDemo: z.boolean().default(false), active: z.boolean().default(true),
});
export const PartnerPatch = z.object({ contractRef: z.string().trim().max(100).nullable().optional(), supportContact: z.string().trim().min(3).max(200).optional(), active: z.boolean().optional() });
const Line = z.object({ partId: z.string().trim().toLowerCase().min(1).max(64), colorId: z.number().int(), qty: z.number().int().min(1).max(100000), bagNo: z.number().int().min(1).max(99) });
const Bag = z.object({ bagNo: z.number().int().min(1).max(99), label: z.string().trim().max(60).default(''), firstPage: z.number().int().min(1), lastPage: z.number().int().min(1) });
export const SnapshotBody = z.object({ releaseId: z.uuid(), lines: z.array(Line).min(1).max(5000), bags: z.array(Bag).min(1).max(99), notes: z.string().max(2000).default('') });
export const CreatorApprove = z.object({ note: z.string().trim().min(1).max(2000) });
export const SkuBody = z.object({
  skuCode: z.string().regex(/^[A-Z0-9-]{4,40}$/), snapshotId: z.uuid(), partnerId: z.uuid(), title: z.string().trim().min(1).max(120),
  contents: z.enum(['full_kit', 'parts_pack']), partsOrigin: z.enum(['genuine_lego', 'compatible', 'mixed']),
  priceMinor: z.number().int().min(1000).max(10000000), shippingMinor: z.number().int().min(0).max(1000000),
  ageLabel: z.string().trim().max(20).default(''), warnings: z.array(z.string().trim().min(1).max(200)).max(10).default([]),
  returnPolicy: z.string().trim().max(2000).default(''), royaltyBps: z.number().int().min(0).max(5000).default(0),
  pilotLimit: z.number().int().min(1).max(1000).nullable().default(null), isDemo: z.boolean().default(false),
});
export const SkuPatch = z.object({
  ageLabel: z.string().trim().max(20).optional(), warnings: z.array(z.string().trim().min(1).max(200)).max(10).optional(),
  returnPolicy: z.string().trim().max(2000).optional(), shippingMinor: z.number().int().min(0).max(1000000).optional(),
  pilotLimit: z.number().int().min(1).max(1000).nullable().optional(),
  /** Safety review outcome (KIT-03) with the certificate number or review memo reference. */
  safety: z.object({ state: z.enum(['kc_certified', 'kc_not_applicable', 'blocked', 'unreviewed']), ref: z.string().trim().min(1).max(200).nullable() }).optional(),
  status: z.enum(['pilot', 'active', 'paused', 'discontinued']).optional(),
  note: z.string().trim().max(2000).optional(),
});
export const LotBody = z.object({ lotNo: z.string().regex(/^[A-Z0-9-]{2,30}$/), packedBy: z.string().trim().min(1).max(100), packedQty: z.number().int().min(1).max(100000) });
export const QcBody = z.object({
  sampleSize: z.number().int().min(1).max(1000),
  counted: z.array(z.object({ bagNo: z.number().int().min(1).max(99), counted: z.number().int().min(0) })).min(1),
  evidenceAssetId: z.uuid().nullable().default(null), notes: z.string().max(2000).default(''),
});
const ShipTo = z.object({
  name: z.string().trim().min(1).max(40), phone: z.string().regex(/^[0-9-]{9,15}$/), postcode: z.string().regex(/^[0-9]{5}$/),
  address1: z.string().trim().min(3).max(200), address2: z.string().trim().max(200).default(''),
});
export const KitCheckout = z.object({
  quantity: z.number().int().min(1).max(5).default(1), shipTo: ShipTo,
  acknowledgements: z.object({ contents: z.literal(true), safety: z.literal(true), returns: z.literal(true) }),
});
export const ShipmentPatch = z.object({ state: z.enum(['packed', 'shipped', 'delivered', 'returned', 'cancelled']), carrier: z.string().trim().max(40).optional(), trackingNo: z.string().trim().max(60).optional(), note: z.string().max(500).default('') });
export const SupportBody = z.object({
  issueType: z.enum(['missing_part', 'damaged', 'wrong_part', 'not_delivered', 'build_error', 'other']),
  parts: z.array(z.object({ partId: z.string().trim().toLowerCase().min(1).max(64), colorId: z.number().int(), qty: z.number().int().min(1).max(100), bagNo: z.number().int().min(1).max(99).nullable().default(null) })).max(50).default([]),
  description: z.string().trim().min(5).max(2000), mediaAssetId: z.uuid().nullable().default(null),
});
export const SupportPatch = z.object({
  state: z.enum(['investigating', 'replacement_sent', 'refunded', 'closed']), comment: z.string().trim().min(1).max(2000),
  resolution: z.string().trim().max(2000).optional(), replacement: z.object({ carrier: z.string().trim().min(1).max(40), trackingNo: z.string().trim().min(1).max(60) }).optional(),
});
export const PartnerEvent = z.object({
  id: z.string().min(1).max(100),
  type: z.enum(['shipment.packed', 'shipment.shipped', 'shipment.delivered', 'shipment.returned', 'support.note']),
  data: z.object({ shipmentId: z.uuid().optional(), caseId: z.uuid().optional(), carrier: z.string().max(40).optional(), trackingNo: z.string().max(60).optional(), note: z.string().max(2000).optional() }),
});
export const ListQuery = z.object({ state: z.string().max(30).optional() });

export type PartnerInput = z.infer<typeof PartnerBody>;
export type PartnerPatchInput = z.infer<typeof PartnerPatch>;
export type SnapshotInput = z.infer<typeof SnapshotBody>;
export type CreatorApproveInput = z.infer<typeof CreatorApprove>;
export type SkuInput = z.infer<typeof SkuBody>;
export type SkuPatchInput = z.infer<typeof SkuPatch>;
export type LotInput = z.infer<typeof LotBody>;
export type QcInput = z.infer<typeof QcBody>;
export type KitCheckoutInput = z.infer<typeof KitCheckout>;
export type ShipmentPatchInput = z.infer<typeof ShipmentPatch>;
export type SupportInput = z.infer<typeof SupportBody>;
export type SupportPatchInput = z.infer<typeof SupportPatch>;
export type ListQueryInput = z.infer<typeof ListQuery>;
