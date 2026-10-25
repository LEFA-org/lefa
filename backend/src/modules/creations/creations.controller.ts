import { Body, Controller, Get, HttpCode, Inject, Param, Patch, Post } from '@nestjs/common';
import { Authenticated, CurrentActor, Roles } from '../../core/auth.js';
import type { User } from '../../core/context.js';
import { ZodPipe } from '../../core/zod.pipe.js';
import type { Actor } from '../../db.js';
import {
  CreateBody, type CreateInput, IdParam, type IdParams, PublishBody, type PublishInput, UpdateBody, type UpdateInput,
} from './creations.schemas.js';
import { CreationsService } from './creations.service.js';

@Controller()
export class CreationsController {
  constructor(@Inject(CreationsService) private readonly creations: CreationsService) {}

  @Get('studio/creations')
  @Authenticated()
  studio(@CurrentActor() actor: User) {
    return this.creations.studioList(actor);
  }

  @Post('creations')
  @HttpCode(201)
  @Roles('creator')
  create(@CurrentActor() actor: User, @Body(new ZodPipe(CreateBody)) body: CreateInput) {
    return this.creations.create(actor, body);
  }

  @Get('creations/:idOrSlug')
  detail(@CurrentActor() actor: Actor, @Param('idOrSlug') idOrSlug: string) {
    return this.creations.detail(actor, idOrSlug);
  }

  @Patch('creations/:id')

  @HttpCode(200)
  @Authenticated()
  update(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) p: IdParams, @Body(new ZodPipe(UpdateBody)) body: UpdateInput) {
    return this.creations.update(actor, p.id, body);
  }

  @Post('creations/:id/publish')
  @HttpCode(200)
  @Authenticated()
  publish(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) p: IdParams, @Body(new ZodPipe(PublishBody)) { visibility }: PublishInput) {
    return this.creations.update(actor, p.id, { lifecycleStatus: 'active', visibility });
  }

  @Post('creations/:id/archive')
  @HttpCode(200)
  @Authenticated()
  archive(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) p: IdParams) {
    return this.creations.update(actor, p.id, { lifecycleStatus: 'archived' });
  }

  @Post('creations/:id/unarchive')
  @HttpCode(200)
  @Authenticated()
  unarchive(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) p: IdParams) {
    return this.creations.update(actor, p.id, { lifecycleStatus: 'active' });
  }
}
