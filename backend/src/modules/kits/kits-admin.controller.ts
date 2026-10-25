import { Body, Controller, Get, HttpCode, Inject, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentActor, Roles } from '../../core/auth.js';
import type { User } from '../../core/context.js';
import { ZodPipe } from '../../core/zod.pipe.js';
import {
  IdParam, ListQuery, type ListQueryInput, LotBody, type LotInput, PartnerBody, type PartnerInput, PartnerPatch, type PartnerPatchInput, QcBody, type QcInput,
  ShipmentPatch, type ShipmentPatchInput, SkuBody, type SkuInput, SkuPatch, type SkuPatchInput, SnapshotBody, type SnapshotInput, SupportPatch, type SupportPatchInput,
} from './kits.schemas.js';
import { KitsAdminService } from './kits-admin.service.js';

type Id = { id: string };

/** Staff kit operations (S6): partners, production BOMs, SKUs, lots/QC, shipments, support. */
@Controller('admin')
@Roles('moderator', 'admin')
export class KitsAdminController {
  constructor(@Inject(KitsAdminService) private readonly ops: KitsAdminService) {}

  // ------------------------------------------------------------- partners
  @Get('kit-partners')
  partners(@CurrentActor() actor: User) {
    return this.ops.partners(actor);
  }

  @Post('kit-partners')
  @HttpCode(201)
  createPartner(@CurrentActor() actor: User, @Body(new ZodPipe(PartnerBody)) body: PartnerInput) {
    return this.ops.createPartner(actor, body);
  }

  @Patch('kit-partners/:id')
  @HttpCode(200)
  updatePartner(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: Id, @Body(new ZodPipe(PartnerPatch)) body: PartnerPatchInput) {
    return this.ops.updatePartner(actor, id, body);
  }

  // ------------------------------------------------------------- production BOM snapshots (KIT-01)
  @Post('kit-snapshots')
  @HttpCode(201)
  createSnapshot(@CurrentActor() actor: User, @Body(new ZodPipe(SnapshotBody)) body: SnapshotInput) {
    return this.ops.createSnapshot(actor, body);
  }

  @Post('kit-snapshots/:id/lock')
  @HttpCode(200)
  lockSnapshot(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: Id) {
    return this.ops.lockSnapshot(actor, id);
  }

  // ------------------------------------------------------------- SKUs
  @Get('kits')
  list(@CurrentActor() actor: User) {
    return this.ops.list(actor);
  }

  @Post('kit-skus')
  @HttpCode(201)
  createSku(@CurrentActor() actor: User, @Body(new ZodPipe(SkuBody)) body: SkuInput) {
    return this.ops.createSku(actor, body);
  }

  @Patch('kit-skus/:id')
  @HttpCode(200)
  updateSku(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: Id, @Body(new ZodPipe(SkuPatch)) body: SkuPatchInput) {
    return this.ops.updateSku(actor, id, body);
  }

  @Post('kits/recheck')
  @HttpCode(200)
  recheck(@CurrentActor() actor: User) {
    return this.ops.recheck(actor);
  }

  // ------------------------------------------------------------- lots & QC (KIT-05)
  @Post('kit-skus/:id/lots')
  @HttpCode(201)
  createLot(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: Id, @Body(new ZodPipe(LotBody)) body: LotInput) {
    return this.ops.createLot(actor, id, body);
  }

  @Post('kit-lots/:id/qc')
  @HttpCode(201)
  qc(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: Id, @Body(new ZodPipe(QcBody)) body: QcInput) {
    return this.ops.qc(actor, id, body);
  }

  // ------------------------------------------------------------- shipments, support (KIT-06, KIT-08)
  @Get('kit-shipments')
  shipments(@CurrentActor() actor: User, @Query(new ZodPipe(ListQuery)) { state }: ListQueryInput) {
    return this.ops.shipments(actor, state);
  }

  @Patch('kit-shipments/:id')
  @HttpCode(200)
  moveShipment(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: Id, @Body(new ZodPipe(ShipmentPatch)) body: ShipmentPatchInput) {
    return this.ops.moveShipment(actor, id, body);
  }

  @Get('kit-support')
  supportCases(@CurrentActor() actor: User, @Query(new ZodPipe(ListQuery)) { state }: ListQueryInput) {
    return this.ops.supportCases(actor, state);
  }

  @Patch('kit-support/:id')
  @HttpCode(200)
  updateSupportCase(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: Id, @Body(new ZodPipe(SupportPatch)) body: SupportPatchInput) {
    return this.ops.updateSupportCase(actor, id, body);
  }
}
