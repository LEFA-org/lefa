import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post, Put, Query, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { Authenticated, CurrentActor } from '../../core/auth.js';
import type { User } from '../../core/context.js';
import { ZodPipe } from '../../core/zod.pipe.js';
import type { Actor } from '../../db.js';
import {
  AddBody, type AddInput, EditBody, type EditInput, IdParam, type IdParams, MediaParam, type MediaParams, OrderBody, type OrderInput,
  SizeQuery, type SizeInput,
} from './media.schemas.js';
import { MediaService } from './media.service.js';

@Controller()
export class MediaController {
  constructor(@Inject(MediaService) private readonly media: MediaService) {}

  @Get('media/:id')
  async image(
    @CurrentActor() actor: Actor, @Param(new ZodPipe(IdParam)) p: IdParams, @Query(new ZodPipe(SizeQuery)) q: SizeInput,
    @Res() reply: FastifyReply,
  ) {
    const img = await this.media.image(actor, p.id, q.size);
    return reply
      .header('Content-Type', img.mime)
      .header('Content-Length', img.bytes.length)
      .header('Content-Disposition', 'inline')
      .header('Content-Security-Policy', "default-src 'none'; sandbox")
      .header('Cache-Control', img.cacheControl)
      .header('ETag', img.etag)
      .send(img.bytes);
  }

  @Get('creations/:id/media')
  list(@CurrentActor() actor: Actor, @Param(new ZodPipe(IdParam)) p: IdParams) {
    return this.media.list(actor, p.id);
  }

  @Post('creations/:id/media')
  @HttpCode(201)
  @Authenticated()
  add(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) p: IdParams, @Body(new ZodPipe(AddBody)) body: AddInput) {
    return this.media.add(actor, p.id, body);
  }

  @Put('creations/:id/media/order')
  @HttpCode(200)
  @Authenticated()
  reorder(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) p: IdParams, @Body(new ZodPipe(OrderBody)) body: OrderInput) {
    return this.media.reorder(actor, p.id, body.mediaIds);
  }

  @Patch('creations/:id/media/:mediaId')
  @HttpCode(200)
  @Authenticated()
  edit(@CurrentActor() actor: User, @Param(new ZodPipe(MediaParam)) p: MediaParams, @Body(new ZodPipe(EditBody)) body: EditInput) {
    return this.media.edit(actor, p.id, p.mediaId, body);
  }

  @Delete('creations/:id/media/:mediaId')
  @HttpCode(200)
  @Authenticated()
  remove(@CurrentActor() actor: User, @Param(new ZodPipe(MediaParam)) p: MediaParams) {
    return this.media.remove(actor, p.id, p.mediaId);
  }
}
