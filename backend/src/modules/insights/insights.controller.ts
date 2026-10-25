import { Controller, Get, Inject, Param } from '@nestjs/common';
import { Authenticated, CurrentActor } from '../../core/auth.js';
import type { User } from '../../core/context.js';
import { ZodPipe } from '../../core/zod.pipe.js';
import type { Actor } from '../../db.js';
import { IdParam } from './insights.schemas.js';
import { InsightsService } from './insights.service.js';

@Controller()
export class InsightsController {
  constructor(@Inject(InsightsService) private readonly insights: InsightsService) {}

  @Get('releases/:id/step-graph')
  stepGraph(@CurrentActor() actor: Actor, @Param(new ZodPipe(IdParam)) { id }: { id: string }) {
    return this.insights.stepGraph(actor, id);
  }

  @Get('studio/creations/:id/analytics')
  @Authenticated()
  analytics(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: { id: string }) {
    return this.insights.analytics(actor, id);
  }
}
