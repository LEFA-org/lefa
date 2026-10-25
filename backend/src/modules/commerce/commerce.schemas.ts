import { z } from 'zod';

export const IdParam = z.object({ id: z.uuid() });
export const PeriodQuery = z.object({ period: z.string().regex(/^[0-9]{4}-(0[1-9]|1[0-2])$/) });
export const Onboarding = z.object({
  displayName: z.string().trim().min(1).max(60),
  businessType: z.enum(['individual', 'business']),
  legalName: z.string().trim().min(1).max(100),
  businessNumber: z.string().regex(/^[0-9]{3}-[0-9]{2}-[0-9]{5}$/).nullable().default(null),
  mailOrderNumber: z.string().trim().max(40).nullable().default(null),
  /** Last four digits only; the full account lives with the PG's settlement onboarding. */
  accountLast4: z.string().regex(/^[0-9]{4}$/),
  termsVersion: z.string().min(1).max(20),
  agree: z.literal(true),
});
export const GrantBody = z.object({
  scopes: z.array(z.enum(['paid_instruction_sales', 'promotion', 'physical_kit_sales'])).min(1),
  territory: z.string().regex(/^(GLOBAL|[A-Z]{2})(,[A-Z]{2})*$/).default('KR'),
  endsAt: z.iso.datetime().nullable().default(null),
  agreementVersion: z.string().min(1).max(20),
  agree: z.literal(true),
});
export const ListingBody = z.object({
  releaseId: z.uuid(),
  priceMinor: z.number().int().min(100).max(10000000),
  territory: z.string().regex(/^[A-Z]{2}(,[A-Z]{2})*$/).default('KR'),
  freeUpdates: z.boolean().default(true),
  supportNote: z.string().trim().max(1000).default(''),
});
export const ListingPatch = ListingBody.omit({ releaseId: true }).partial();
export const CheckoutBody = z.object({
  listingId: z.uuid(),
  /** What the buyer saw and accepted before paying (stored on the order). */
  acknowledgements: z.object({ partsNotIncluded: z.literal(true), digitalContent: z.literal(true), terms: z.literal(true) }),
});
export const RefundBody = z.object({ reason: z.string().trim().min(2).max(1000) });
export const SimulateBody = z.object({ outcome: z.enum(['succeeded', 'failed']) });
export const SellerReview = z.object({ verificationState: z.enum(['verified', 'rejected', 'suspended', 'pending']), note: z.string().trim().min(1).max(2000) });
export const ListingReview = z.object({ decision: z.enum(['approve', 'needs_info', 'reject', 'pause', 'remove']), note: z.string().trim().min(1).max(2000) });
export const RefundReview = z.object({ decision: z.enum(['approve', 'reject']), note: z.string().trim().min(1).max(2000) });
export const PayoutPatch = z.object({ status: z.enum(['approved', 'paid', 'held']), reference: z.string().trim().max(100).optional(), holdReason: z.string().trim().max(500).optional() });
export const ListQuery = z.object({ status: z.string().max(30).optional() });
export const EventSchema = z.object({
  id: z.string().min(1).max(100),
  type: z.enum(['payment.succeeded', 'payment.failed', 'refund.succeeded', 'refund.failed', 'payment.chargeback']),
  created: z.number().int(),
  data: z.object({
    providerRef: z.string().min(1).max(100), orderId: z.string().optional(), amount: z.number().int(),
    currency: z.string().length(3), refundRef: z.string().max(100).optional(),
  }),
});

export type OnboardingInput = z.infer<typeof Onboarding>;
export type GrantInput = z.infer<typeof GrantBody>;
export type ListingInput = z.infer<typeof ListingBody>;
export type ListingPatchInput = z.infer<typeof ListingPatch>;
export type CheckoutInput = z.infer<typeof CheckoutBody>;
export type SellerReviewInput = z.infer<typeof SellerReview>;
export type ListingReviewInput = z.infer<typeof ListingReview>;
export type RefundReviewInput = z.infer<typeof RefundReview>;
export type PayoutPatchInput = z.infer<typeof PayoutPatch>;
export type ListQueryInput = z.infer<typeof ListQuery>;
