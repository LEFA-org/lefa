import { Body, Controller, Get, HttpCode, Inject, Param, Patch, Post, Query } from '@nestjs/common';
import type { Config } from '../../config.js';
import { CurrentActor, Roles } from '../../core/auth.js';
import { CONFIG, type User } from '../../core/context.js';
import { parse, ZodPipe } from '../../core/zod.pipe.js';
import {
  IdParam, ListingReview, type ListingReviewInput, ListQuery, type ListQueryInput, PayoutPatch, type PayoutPatchInput, PeriodQuery,
  RefundReview, SellerReview, type SellerReviewInput,
} from './commerce.schemas.js';
import { assertCommerceEnabled } from './commerce.views.js';
import { CommerceAdminService } from './commerce-admin.service.js';

type Id = { id: string };
type Period = { period: string };

/** Staff: sellers, listings, orders, refunds, settlement. */
@Controller('admin')
@Roles('moderator', 'admin')
export class CommerceAdminController {
  constructor(@Inject(CommerceAdminService) private readonly admin: CommerceAdminService, @Inject(CONFIG) private readonly config: Config) {}

  @Get('sellers')
  sellers(@CurrentActor() actor: User, @Query(new ZodPipe(ListQuery)) { status }: ListQueryInput) {
    return this.admin.sellers(actor, status);
  }

  @Patch('sellers/:id')
  @HttpCode(200)
  reviewSeller(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: Id, @Body(new ZodPipe(SellerReview)) body: SellerReviewInput) {
    return this.admin.reviewSeller(actor, id, body);
  }

  @Get('listings')
  listings(@CurrentActor() actor: User, @Query(new ZodPipe(ListQuery)) { status }: ListQueryInput) {
    return this.admin.listings(actor, status);
  }

  @Patch('listings/:id')
  @HttpCode(200)
  reviewListing(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: Id, @Body(new ZodPipe(ListingReview)) body: ListingReviewInput) {
    return this.admin.reviewListing(actor, id, body);
  }

  /** Time-based expiry sweep (also run hourly by the server). */
  @Post('listings/recheck')
  @HttpCode(200)
  recheckListings(@CurrentActor() actor: User) {
    return this.admin.recheckListings(actor);
  }

  @Get('orders')
  orders(@CurrentActor() actor: User, @Query(new ZodPipe(ListQuery)) { status }: ListQueryInput) {
    return this.admin.orderList(actor, status);
  }

  @Get('refunds')
  refunds(@CurrentActor() actor: User, @Query(new ZodPipe(ListQuery)) { status }: ListQueryInput) {
    return this.admin.refunds(actor, status);
  }

  /** Staff check first (class guard), then "commerce disabled" (503), then the input — the old order. */
  @Patch('refunds/:id')
  @HttpCode(200)
  decideRefund(@CurrentActor() actor: User, @Param() params: unknown, @Body() body: unknown) {
    assertCommerceEnabled(this.config.commerce);
    const { id } = parse(IdParam, params);
    return this.admin.decideRefund(actor, id, parse(RefundReview, body));
  }
}

@Controller('admin')
@Roles('moderator', 'admin')
export class SettlementController {
  constructor(@Inject(CommerceAdminService) private readonly admin: CommerceAdminService) {}

  @Get('reconciliation')
  reconciliation(@CurrentActor() actor: User, @Query(new ZodPipe(PeriodQuery)) { period }: Period) {
    return this.admin.reconciliation(actor, period);
  }

  @Post('payouts/generate')
  @HttpCode(200)
  generate(@CurrentActor() actor: User, @Body(new ZodPipe(PeriodQuery)) { period }: Period) {
    return this.admin.generatePayouts(actor, period);
  }

  @Get('payouts')
  payouts(@CurrentActor() actor: User, @Query(new ZodPipe(PeriodQuery)) { period }: Period) {
    return this.admin.payouts(actor, period);
  }

  @Patch('payouts/:id')
  @HttpCode(200)
  updatePayout(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: Id, @Body(new ZodPipe(PayoutPatch)) body: PayoutPatchInput) {
    return this.admin.updatePayout(actor, id, body);
  }
}
