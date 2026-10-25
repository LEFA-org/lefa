import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import { Authenticated, CurrentActor } from '../../core/auth.js';
import type { User } from '../../core/context.js';
import { RateLimit } from '../../core/throttle.js';
import { ZodPipe } from '../../core/zod.pipe.js';
import type { Actor } from '../../db.js';
import { IdParam, type IdInput, ReportBody, type ReportInput, StatementBody, type StatementInput, TrackQuery, type TrackInput } from './reports.schemas.js';
import { ReportsService } from './reports.service.js';

/** Reports (anyone, including guests) and the respondent's side of a case. */
@Controller()
export class ReportsController {
  constructor(@Inject(ReportsService) private readonly reports: ReportsService) {}

  @Post('reports')
  @HttpCode(201)
  @RateLimit(10)
  create(@CurrentActor() actor: Actor, @Body(new ZodPipe(ReportBody)) body: ReportInput) {
    return this.reports.create(actor, body);
  }

  @Get('reports/mine')
  @Authenticated()
  mine(@CurrentActor() actor: User) {
    return this.reports.mine(actor);
  }

  @Get('reports/track')
  @RateLimit(30)
  track(@Query(new ZodPipe(TrackQuery)) { code }: TrackInput) {
    return this.reports.track(code);
  }

  @Get('studio/cases')
  @Authenticated()
  ownedCases(@CurrentActor() actor: User) {
    return this.reports.ownedCases(actor);
  }

  @Post('studio/cases/:id/statement')
  @HttpCode(200)
  @Authenticated()
  submitStatement(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: IdInput, @Body(new ZodPipe(StatementBody)) { statement }: StatementInput) {
    return this.reports.submitStatement(actor, id, statement);
  }
}
