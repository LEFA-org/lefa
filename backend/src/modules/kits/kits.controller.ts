import { Body, Controller, Get, Headers, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { SIGNATURE_HEADER } from '../../commerce/provider.js';
import type { Config } from '../../config.js';
import { Authenticated, CurrentActor } from '../../core/auth.js';
import { assertUser, CONFIG, type User } from '../../core/context.js';
import { RateLimit } from '../../core/throttle.js';
import { parse, ZodPipe } from '../../core/zod.pipe.js';
import type { Actor } from '../../db.js';
import { HttpError } from '../../errors.js';
import { CreatorApprove, type CreatorApproveInput, IdParam, KitCheckout, SkuParam, SupportBody, type SupportInput } from './kits.schemas.js';
import { KitsService } from './kits.service.js';

type Id = { id: string };
type Sku = { sku: string };

/** Kits for buyers, creators and partners (S6). */
@Controller()
export class KitsController {
  constructor(@Inject(KitsService) private readonly kits: KitsService, @Inject(CONFIG) private readonly config: Config) {}

  // ------------------------------------------------------------- public: kits of a creation, product page
  @Get('creations/:id/kits')
  ofCreation(@CurrentActor() actor: Actor, @Param(new ZodPipe(IdParam)) { id }: Id) {
    return this.kits.ofCreation(actor, id);
  }

  @Get('kits/:sku')
  product(@CurrentActor() actor: Actor, @Param(new ZodPipe(SkuParam)) { sku }: Sku) {
    return this.kits.product(actor, sku);
  }

  @Get('kits/:sku/availability')
  availability(@CurrentActor() actor: Actor, @Param(new ZodPipe(SkuParam)) { sku }: Sku) {
    return this.kits.availability(actor, sku);
  }

  // ------------------------------------------------------------- checkout (KIT-04, KIT-06): "commerce disabled" (503) comes first
  @Post('kits/:sku/checkout')
  @HttpCode(201)
  @RateLimit(10)
  checkout(@CurrentActor() actor: Actor, @Param() params: unknown, @Body() body: unknown) {
    if (this.config.commerce.provider === 'disabled') throw new HttpError(503, 'commerce_disabled', '결제 기능이 아직 열리지 않았어요.');
    const user = assertUser(actor);
    const { sku } = parse(SkuParam, params);
    return this.kits.checkout(user, sku, parse(KitCheckout, body));
  }

  // ------------------------------------------------------------- partner webhook: raw body (see SignedWebhookBody), no session
  @Post('kit-partners/:id/events')
  @HttpCode(200)
  partnerEvent(@Param(new ZodPipe(IdParam)) { id }: Id, @Body() body: unknown, @Headers(SIGNATURE_HEADER) signature: string | undefined) {
    return this.kits.partnerEvent(id, String(body ?? ''), signature);
  }

  // ------------------------------------------------------------- buyer support (KIT-08), order view
  @Post('orders/:id/kit-support')
  @HttpCode(201)
  @Authenticated()
  openSupportCase(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: Id, @Body(new ZodPipe(SupportBody)) body: SupportInput) {
    return this.kits.openSupportCase(actor, id, body);
  }

  /** Order-side kit facts for the buyer: shipments (with their own address) and support cases. */
  @Get('orders/:id/kit')
  @Authenticated()
  orderKit(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: Id) {
    return this.kits.orderKit(actor, id);
  }

  // ------------------------------------------------------------- creator view (snapshot sign-off, royalties)
  @Get('kit-snapshots/:id')
  @Authenticated()
  snapshot(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: Id) {
    return this.kits.snapshot(actor, id);
  }

  /** The creator signs off a production BOM that differs from what they published (KIT-01, §4 대체 승인). */
  @Post('kit-snapshots/:id/creator-approve')
  @HttpCode(200)
  @Authenticated()
  approveSnapshot(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: Id, @Body(new ZodPipe(CreatorApprove)) { note }: CreatorApproveInput) {
    return this.kits.approveSnapshot(actor, id, note);
  }

  @Get('studio/kits')
  @Authenticated()
  studio(@CurrentActor() actor: User) {
    return this.kits.studio(actor);
  }
}
