import { Module } from '@nestjs/common';
import { CommerceAdminController, SettlementController } from './commerce-admin.controller.js';
import { CommerceAdminService } from './commerce-admin.service.js';
import { ListingsController } from './listings.controller.js';
import { ListingsService } from './listings.service.js';
import { OrdersController } from './orders.controller.js';
import { OrdersService } from './orders.service.js';
import { SandboxPg } from './sandbox-pg.service.js';
import { SellersController } from './sellers.controller.js';
import { SellersService } from './sellers.service.js';
import { SignedWebhookBody } from './webhook-body.js';

/** S5 creator commerce: sellers, licenses, listings, checkout on the (sandbox) PG, orders, refunds, settlement. */
@Module({
  controllers: [SellersController, ListingsController, OrdersController, CommerceAdminController, SettlementController],
  providers: [SellersService, ListingsService, OrdersService, CommerceAdminService, SandboxPg, SignedWebhookBody],
  exports: [OrdersService],
})
export class CommerceModule {}
