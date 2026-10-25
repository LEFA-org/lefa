import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post, Put, Query, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { Authenticated, CurrentActor } from '../../core/auth.js';
import type { User } from '../../core/context.js';
import { parse, ZodPipe } from '../../core/zod.pipe.js';
import type { Actor } from '../../db.js';
import {
  AlternativesPut, type AlternativesInput, ChecklistPatch, type ChecklistInput, FormatQuery, type FormatInput, IdParam, LineParam,
  PlanBody, type PlanInput, PlanPatch, type PlanPatchInput, PreferencesInput,
} from './procurement.schemas.js';
import { type CsvOr, ProcurementService } from './procurement.service.js';

type Id = { id: string };

/** Sends a CSV download with its headers, or returns the JSON body. */
function respond<T>(reply: FastifyReply, r: CsvOr<T>): T | string {
  if ('json' in r) return r.json;
  reply.header('Content-Type', 'text/csv; charset=utf-8').header('Content-Disposition', `attachment; filename="${r.csv.name}"`);
  return r.csv.body;
}

@Controller('releases/:id')
export class ReleasePrepController {
  constructor(@Inject(ProcurementService) private readonly procurement: ProcurementService) {}

  @Get('alternatives')
  alternatives(@CurrentActor() actor: Actor, @Param(new ZodPipe(IdParam)) { id }: Id) {
    return this.procurement.alternatives(actor, id);
  }

  @Put('alternatives')
  @HttpCode(200)
  @Authenticated()
  saveAlternatives(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: Id, @Body(new ZodPipe(AlternativesPut)) body: AlternativesInput) {
    return this.procurement.saveAlternatives(actor, id, body);
  }

  /** Guests too. An empty body means default preferences. */
  @Post('prepare/preview')
  @HttpCode(200)
  async preview(
    @CurrentActor() actor: Actor,
    @Param(new ZodPipe(IdParam)) { id }: Id,
    @Query(new ZodPipe(FormatQuery)) { format }: FormatInput,
    @Body() body: unknown,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const prefs = parse(PreferencesInput, body ?? {});
    return respond(reply, await this.procurement.preview(actor, id, prefs, format));
  }
}

@Controller('procurement-plans')
@Authenticated()
export class ProcurementPlansController {
  constructor(@Inject(ProcurementService) private readonly procurement: ProcurementService) {}

  @Post()
  @HttpCode(201)
  create(@CurrentActor() actor: User, @Body(new ZodPipe(PlanBody)) body: PlanInput) {
    return this.procurement.createPlan(actor, body);
  }

  @Get()
  list(@CurrentActor() actor: User) {
    return this.procurement.plans(actor);
  }

  @Get(':id')
  async detail(
    @CurrentActor() actor: User,
    @Param(new ZodPipe(IdParam)) { id }: Id,
    @Query(new ZodPipe(FormatQuery)) { format }: FormatInput,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    return respond(reply, await this.procurement.plan(actor, id, format));
  }

  @Patch(':id')
  @HttpCode(200)
  update(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: Id, @Body(new ZodPipe(PlanPatch)) body: PlanPatchInput) {
    return this.procurement.updatePlan(actor, id, body);
  }

  /** Recalculate against today's collections and snapshots — same release, checklist kept. */
  @Post(':id/refresh')
  @HttpCode(200)
  refresh(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: Id) {
    return this.procurement.refreshPlan(actor, id);
  }

  @Delete(':id')
  @HttpCode(200)
  remove(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: Id) {
    return this.procurement.deletePlan(actor, id);
  }

  @Patch(':id/checklist/:lineId')
  @HttpCode(200)
  checklist(@CurrentActor() actor: User, @Param(new ZodPipe(LineParam)) { id, lineId }: { id: string; lineId: string }, @Body(new ZodPipe(ChecklistPatch)) body: ChecklistInput) {
    return this.procurement.updateChecklist(actor, id, lineId, body);
  }
}
