import { Body, Controller, Get, Headers, HttpCode, Inject, Param, Post, Put, Query, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { AllowIntegration, Authenticated, CurrentActor } from '../../core/auth.js';
import type { User } from '../../core/context.js';
import { ZodPipe } from '../../core/zod.pipe.js';
import type { Actor } from '../../db.js';
import { IdParam, PresignBody, type PresignInput, SigQuery, type SigInput } from './assets.schemas.js';
import { AssetsService } from './assets.service.js';

@Controller('assets')
export class AssetsController {
  constructor(@Inject(AssetsService) private readonly assets: AssetsService) {}

  @Post('presign')
  @HttpCode(201)
  @AllowIntegration()
  @Authenticated()
  presign(@CurrentActor() actor: User, @Body(new ZodPipe(PresignBody)) body: PresignInput) {
    return this.assets.presign(actor, body);
  }

  @Put(':id/upload')
  @HttpCode(200)
  @AllowIntegration()
  @Authenticated()
  upload(
    @CurrentActor() actor: User,
    @Param(new ZodPipe(IdParam)) { id }: { id: string },
    @Query(new ZodPipe(SigQuery)) q: SigInput,
    @Body() raw: unknown,
    @Headers('content-type') contentType: string | undefined,
  ) {
    return this.assets.upload(actor, id, q, raw, contentType);
  }

  @Get()
  @Authenticated()
  list(@CurrentActor() actor: User) {
    return this.assets.list(actor);
  }

  @Get(':id')
  detail(@CurrentActor() actor: Actor, @Param(new ZodPipe(IdParam)) { id }: { id: string }) {
    return this.assets.detail(actor, id);
  }

  @Get(':id/content')
  async content(@Param(new ZodPipe(IdParam)) { id }: { id: string }, @Query(new ZodPipe(SigQuery)) q: SigInput, @Res() reply: FastifyReply) {
    return this.assets.send(reply, await this.assets.signedContent(id, q), 'private, max-age=60');
  }

  @Get(':id/public')
  async publicContent(@Param(new ZodPipe(IdParam)) { id }: { id: string }, @Res() reply: FastifyReply) {
    return this.assets.send(reply, await this.assets.publicContent(id), 'public, max-age=300');
  }
}
