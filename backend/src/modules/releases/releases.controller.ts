import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post } from '@nestjs/common';
import { Authenticated, CurrentActor } from '../../core/auth.js';
import type { User } from '../../core/context.js';
import { ZodPipe } from '../../core/zod.pipe.js';
import type { Actor } from '../../db.js';
import { IdParam, ReleaseBody, type ReleaseInput, ReleaseUpdate, type ReleaseUpdateInput } from './releases.schemas.js';
import { ReleasesService } from './releases.service.js';

@Controller()
export class ReleasesController {
  constructor(@Inject(ReleasesService) private readonly releases: ReleasesService) {}

  @Get('creations/:id/releases')
  list(@CurrentActor() actor: Actor, @Param(new ZodPipe(IdParam)) { id }: { id: string }) {
    return this.releases.list(actor, id);
  }

  @Post('creations/:id/releases')
  @HttpCode(201)
  @Authenticated()
  create(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: { id: string }, @Body(new ZodPipe(ReleaseBody)) body: ReleaseInput) {
    return this.releases.create(actor, id, body);
  }

  @Patch('releases/:id')
  @HttpCode(200)
  @Authenticated()
  update(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: { id: string }, @Body(new ZodPipe(ReleaseUpdate)) body: ReleaseUpdateInput) {
    return this.releases.update(actor, id, body);
  }

  @Delete('releases/:id')
  @HttpCode(200)
  @Authenticated()
  remove(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: { id: string }) {
    return this.releases.remove(actor, id);
  }
}
