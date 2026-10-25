import { Body, Controller, Get, Headers, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { SIGNATURE_HEADER } from '../../commerce/provider.js';
import type { Config } from '../../config.js';
import { Authenticated, CurrentActor } from '../../core/auth.js';
import { assertUser, CONFIG, type User } from '../../core/context.js';
import { RateLimit } from '../../core/throttle.js';
import { parse, ZodPipe } from '../../core/zod.pipe.js';
import type { Actor } from '../../db.js';
import { CheckoutBody, IdParam, RefundBody, SimulateBody } from './commerce.schemas.js';
import { assertCommerceEnabled } from './commerce.views.js';
import { OrdersService } from './orders.service.js';

type Id = { id: string };

/**
 * Checkout, payments, orders, refunds and the buyer's library. Money-moving routes check that
 * commerce is enabled before anything else (503 even for guests), so they authenticate inline.
 */
@Controller()
export class OrdersController {
  constructor(@Inject(OrdersService) private readonly orders: OrdersService, @Inject(CONFIG) private readonly config: Config) {}

  // ------------------------------------------------------------- checkout (COMR-04): server recalculates everything
  @Post('checkout/sessions')
  @HttpCode(201)
  @RateLimit(10)
  checkout(@CurrentActor() actor: Actor, @Body() body: unknown) {
    assertCommerceEnabled(this.config.commerce);
    const user = assertUser(actor);
    return this.orders.checkout(user, parse(CheckoutBody, body));
  }

  /** Sandbox payment page outcome. Only reachable with the sandbox provider; real PGs call the webhook themselves. */
  @Post('payments/sandbox/:id/simulate')
  @HttpCode(200)
  simulate(@CurrentActor() actor: Actor, @Param() params: unknown, @Body() body: unknown) {
    assertCommerceEnabled(this.config.commerce);
    const user = assertUser(actor);
    const { id } = parse(IdParam, params);
    const { outcome } = parse(SimulateBody, body);
    return this.orders.simulate(user, id, outcome);
  }

  /** Provider webhook: the body arrives as the raw string the signature covers (see SignedWebhookBody). */
  @Post('payments/webhook')
  @HttpCode(200)
  webhook(@Body() body: unknown, @Headers(SIGNATURE_HEADER) signature: string | undefined) {
    return this.orders.webhook(String(body ?? ''), signature);
  }

  // ------------------------------------------------------------- orders, refunds (COMR-06)
  @Get('orders/:id')
  @Authenticated()
  order(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: Id) {
    return this.orders.order(actor, id);
  }

  @Get('me/orders')
  @Authenticated()
  myOrders(@CurrentActor() actor: User) {
    return this.orders.myOrders(actor);
  }

  @Post('orders/:id/cancel')
  @HttpCode(200)
  @Authenticated()
  cancel(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: Id) {
    return this.orders.cancel(actor, id);
  }

  @Post('orders/:id/refund-request')
  @HttpCode(201)
  requestRefund(@CurrentActor() actor: Actor, @Param() params: unknown, @Body() body: unknown) {
    assertCommerceEnabled(this.config.commerce);
    const user = assertUser(actor);
    const { id } = parse(IdParam, params);
    const { reason } = parse(RefundBody, body);
    return this.orders.requestRefund(user, id, reason);
  }

  // ------------------------------------------------------------- library (COMR-05), creator sales (COMR-08)
  @Get('me/library')
  @Authenticated()
  library(@CurrentActor() actor: User) {
    return this.orders.library(actor);
  }

  @Get('studio/sales')
  @Authenticated()
  sales(@CurrentActor() actor: User) {
    return this.orders.sales(actor);
  }
}
