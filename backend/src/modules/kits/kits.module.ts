import { Module } from '@nestjs/common';
import { KitRecords } from './kit-records.service.js';
import { KitsAdminController } from './kits-admin.controller.js';
import { KitsAdminService } from './kits-admin.service.js';
import { KitsController } from './kits.controller.js';
import { KitsService } from './kits.service.js';

/**
 * S6 partner kits. The partner webhook's raw body comes from SignedWebhookBody (CommerceModule), which
 * covers both signed webhook routes.
 */
@Module({
  controllers: [KitsController, KitsAdminController],
  providers: [KitRecords, KitsService, KitsAdminService],
})
export class KitsModule {}
