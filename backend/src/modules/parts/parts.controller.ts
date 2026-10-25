import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post, Query, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { Authenticated, CurrentActor, Roles } from '../../core/auth.js';
import type { User } from '../../core/context.js';
import { ZodPipe } from '../../core/zod.pipe.js';
import type { Actor } from '../../db.js';
import { CollectionsService } from './collections.service.js';
import {
  CollectionBody, type CollectionInput, IdentifierImport, type IdentifierImportInput, IdParam, ImportBody, type ImportInput,
  LineBody, type LineInput, LineParam, LinePatch, type LinePatchInput, OfferImport, type OfferImportInput, PartParam,
  SearchQuery, type SearchInput, SellerBody, type SellerInput, SellerPatch, type SellerPatchInput,
} from './parts.schemas.js';
import { PartsService } from './parts.service.js';

type Id = { id: string };
type LineIds = { id: string; lineId: string };

@Controller()
export class PartsController {
  constructor(@Inject(PartsService) private readonly parts: PartsService) {}

  @Get('colors')
  async colors(@Res({ passthrough: true }) reply: FastifyReply) {
    const body = await this.parts.colors();
    reply.header('Cache-Control', 'public, max-age=3600');
    return body;
  }

  @Get('parts')
  search(@CurrentActor() actor: Actor, @Query(new ZodPipe(SearchQuery)) q: SearchInput) {
    return this.parts.search(actor, q);
  }

  @Get('parts/:partId')
  detail(@CurrentActor() actor: Actor, @Param(new ZodPipe(PartParam)) { partId }: { partId: string }) {
    return this.parts.detail(actor, partId);
  }
}

@Controller('collections')
@Authenticated()
export class CollectionsController {
  constructor(@Inject(CollectionsService) private readonly collections: CollectionsService) {}

  @Get()
  list(@CurrentActor() actor: User) {
    return this.collections.list(actor);
  }

  @Post()
  @HttpCode(201)
  create(@CurrentActor() actor: User, @Body(new ZodPipe(CollectionBody)) body: CollectionInput) {
    return this.collections.create(actor, body);
  }

  @Patch(':id')
  @HttpCode(200)
  rename(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: Id, @Body(new ZodPipe(CollectionBody)) body: CollectionInput) {
    return this.collections.rename(actor, id, body);
  }

  @Delete(':id')
  @HttpCode(200)
  remove(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: Id) {
    return this.collections.remove(actor, id);
  }

  /** JSON detail, or `?format=csv` for a spreadsheet export. */
  @Get(':id')
  async detail(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: Id, @Query('format') format: string | undefined, @Res({ passthrough: true }) reply: FastifyReply) {
    if (format !== 'csv') return this.collections.detail(actor, id);
    const csv = await this.collections.csv(actor, id);
    reply.header('Content-Type', 'text/csv; charset=utf-8').header('Content-Disposition', `attachment; filename="collection-${id.slice(0, 8)}.csv"`);
    return csv;
  }

  @Post(':id/lines')
  @HttpCode(201)
  addLine(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: Id, @Body(new ZodPipe(LineBody)) body: LineInput) {
    return this.collections.addLine(actor, id, body);
  }

  @Patch(':id/lines/:lineId')
  @HttpCode(200)
  updateLine(@CurrentActor() actor: User, @Param(new ZodPipe(LineParam)) { id, lineId }: LineIds, @Body(new ZodPipe(LinePatch)) body: LinePatchInput) {
    return this.collections.updateLine(actor, id, lineId, body);
  }

  @Delete(':id/lines/:lineId')
  @HttpCode(200)
  removeLine(@CurrentActor() actor: User, @Param(new ZodPipe(LineParam)) { id, lineId }: LineIds) {
    return this.collections.removeLine(actor, id, lineId);
  }

  @Post(':id/import')
  @HttpCode(200)
  import(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: Id, @Body(new ZodPipe(ImportBody)) body: ImportInput) {
    return this.collections.import(actor, id, body);
  }
}

/** Staff: permitted market data (PRT-07). */
@Controller('admin')
@Roles('moderator', 'admin')
export class PartDataAdminController {
  constructor(@Inject(PartsService) private readonly parts: PartsService) {}

  @Get('part-sellers')
  sellers(@CurrentActor() actor: User) {
    return this.parts.sellers(actor);
  }

  @Post('part-sellers')
  @HttpCode(201)
  createSeller(@CurrentActor() actor: User, @Body(new ZodPipe(SellerBody)) body: SellerInput) {
    return this.parts.createSeller(actor, body);
  }

  @Patch('part-sellers/:id')
  @HttpCode(200)
  updateSeller(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: Id, @Body(new ZodPipe(SellerPatch)) body: SellerPatchInput) {
    return this.parts.updateSeller(actor, id, body);
  }

  @Post('part-offers/import')
  @HttpCode(200)
  importOffers(@CurrentActor() actor: User, @Body(new ZodPipe(OfferImport)) body: OfferImportInput) {
    return this.parts.importOffers(actor, body);
  }

  @Post('part-identifiers/import')
  @HttpCode(200)
  importIdentifiers(@CurrentActor() actor: User, @Body(new ZodPipe(IdentifierImport)) body: IdentifierImportInput) {
    return this.parts.importIdentifiers(actor, body);
  }
}
