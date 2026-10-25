import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post, Put, Query, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { Authenticated, CurrentActor, Roles } from '../../core/auth.js';
import type { User } from '../../core/context.js';
import { ZodPipe } from '../../core/zod.pipe.js';
import type { Actor } from '../../db.js';
import {
  AttachBody, type AttachInput, BomPut, type BomPutInput, BomQuery, type BomQueryInput, DiffQuery, type DiffQueryInput,
  EvidenceBody, type EvidenceInput, IdParam, type IdParams, ImportBody, type ImportInput, KindParam, type KindParams,
  RowParam, type RowParams, StaffCheck, type StaffCheckInput,
} from './builds.schemas.js';
import { BuildsService } from './builds.service.js';

@Controller()
export class BuildsController {
  constructor(@Inject(BuildsService) private readonly builds: BuildsService) {}

  // ------------------------------------------------------------- release detail
  @Get('releases/:id')
  detail(@CurrentActor() actor: Actor, @Param(new ZodPipe(IdParam)) { id }: IdParams) {
    return this.builds.detail(actor, id);
  }

  // ------------------------------------------------------------- attach files
  @Post('releases/:id/assets')
  @HttpCode(201)
  @Authenticated()
  attach(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: IdParams, @Body(new ZodPipe(AttachBody)) body: AttachInput) {
    return this.builds.attach(actor, id, body);
  }

  @Delete('releases/:id/assets/:rowId')
  @HttpCode(200)
  @Authenticated()
  detach(@CurrentActor() actor: User, @Param(new ZodPipe(RowParam)) { id, rowId }: RowParams) {
    return this.builds.detach(actor, id, rowId);
  }

  // ------------------------------------------------------------- BOM
  @Get('releases/:id/bom')
  async bom(
    @CurrentActor() actor: Actor, @Param(new ZodPipe(IdParam)) { id }: IdParams, @Query(new ZodPipe(BomQuery)) { format }: BomQueryInput,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const r = await this.builds.bom(actor, id, format);
    if ('csv' in r) {
      reply.header('Content-Type', 'text/csv; charset=utf-8').header('Content-Disposition', `attachment; filename="${r.filename}"`);
      return r.csv;
    }
    return r.json;
  }

  @Put('releases/:id/bom')
  @HttpCode(200)
  @Authenticated()
  saveBom(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: IdParams, @Body(new ZodPipe(BomPut)) body: BomPutInput) {
    return this.builds.saveBom(actor, id, body);
  }

  @Post('releases/:id/bom/import')
  @HttpCode(200)
  @Authenticated()
  importBom(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: IdParams, @Body(new ZodPipe(ImportBody)) body: ImportInput) {
    return this.builds.importBom(actor, id, body);
  }

  // ------------------------------------------------------------- readiness
  @Get('releases/:id/readiness')
  readiness(@CurrentActor() actor: Actor, @Param(new ZodPipe(IdParam)) { id }: IdParams) {
    return this.builds.readiness(actor, id);
  }

  @Post('releases/:id/validate')
  @HttpCode(200)
  @Authenticated()
  validate(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: IdParams) {
    return this.builds.validate(actor, id);
  }

  @Post('releases/:id/submit-review')
  @HttpCode(200)
  @Authenticated()
  submitReview(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: IdParams) {
    return this.builds.submitReview(actor, id);
  }

  @Post('releases/:id/physical-evidence')
  @HttpCode(200)
  @Authenticated()
  physicalEvidence(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: IdParams, @Body(new ZodPipe(EvidenceBody)) body: EvidenceInput) {
    return this.builds.physicalEvidence(actor, id, body);
  }

  @Patch('admin/releases/:id/readiness/:kind')
  @HttpCode(200)
  @Roles('moderator', 'admin')
  staffCheck(@CurrentActor() actor: User, @Param(new ZodPipe(KindParam)) { id, kind }: KindParams, @Body(new ZodPipe(StaffCheck)) body: StaffCheckInput) {
    return this.builds.staffCheck(actor, id, kind, body);
  }

  // ------------------------------------------------------------- gated downloads
  @Get('releases/:id/instructions/:rowId/file')
  async instructionFile(@CurrentActor() actor: Actor, @Param(new ZodPipe(RowParam)) { id, rowId }: RowParams, @Res() reply: FastifyReply) {
    const f = await this.builds.instructionFile(actor, id, rowId);
    const isPdf = f.mime === 'application/pdf';
    return reply
      .header('Content-Type', f.mime)
      .header('Content-Length', f.bytes.length)
      // PDFs are delivered as files and rendered by pdf.js in the page, never by the origin.
      .header('Content-Disposition', `${isPdf ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(f.filename)}`)
      .header('Content-Security-Policy', "default-src 'none'; sandbox")
      .header('Cache-Control', 'private, max-age=300')
      .send(f.bytes);
  }

  @Get('releases/:id/model/packed')
  async packedModel(@CurrentActor() actor: Actor, @Param(new ZodPipe(IdParam)) { id }: IdParams, @Res() reply: FastifyReply) {
    const bytes = await this.builds.packedModel(actor, id);
    return reply.header('Content-Type', 'text/plain; charset=utf-8').header('Cache-Control', 'private, max-age=300').send(bytes);
  }

  @Get('ldraw/LDConfig.ldr')
  async ldrawConfig(@Res() reply: FastifyReply) {
    const text = await this.builds.ldrawConfig();
    return reply.header('Content-Type', 'text/plain; charset=utf-8').header('Cache-Control', 'public, max-age=86400').send(text);
  }

  // ------------------------------------------------------------- diffs (BLD-10)
  @Get('releases/:id/diff')
  diff(@CurrentActor() actor: Actor, @Param(new ZodPipe(IdParam)) { id }: IdParams, @Query(new ZodPipe(DiffQuery)) { against }: DiffQueryInput) {
    return this.builds.diff(actor, id, against);
  }
}
