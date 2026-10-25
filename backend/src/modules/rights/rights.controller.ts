import { Body, Controller, Get, HttpCode, Inject, Param, Patch, Post } from '@nestjs/common';
import { Authenticated, CurrentActor } from '../../core/auth.js';
import type { User } from '../../core/context.js';
import { ZodPipe } from '../../core/zod.pipe.js';
import { CreationParam, IdParam, RightsFields, type RightsInput, RightsUpdate, type RightsUpdateInput } from './rights.schemas.js';
import { RightsService } from './rights.service.js';

@Controller('rights')
@Authenticated()
export class RightsController {
  constructor(@Inject(RightsService) private readonly rights: RightsService) {}

  @Get(':creationId')
  list(@CurrentActor() actor: User, @Param(new ZodPipe(CreationParam)) { creationId }: { creationId: string }) {
    return this.rights.list(actor, creationId);
  }

  @Post(':creationId')
  @HttpCode(201)
  create(
    @CurrentActor() actor: User,
    @Param(new ZodPipe(CreationParam)) { creationId }: { creationId: string },
    @Body(new ZodPipe(RightsFields)) body: RightsInput,
  ) {
    return this.rights.create(actor, creationId, body);
  }

  @Patch('record/:id')
  @HttpCode(200)
  update(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: { id: string }, @Body(new ZodPipe(RightsUpdate)) body: RightsUpdateInput) {
    return this.rights.update(actor, id, body);
  }
}
