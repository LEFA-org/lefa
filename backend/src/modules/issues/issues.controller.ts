import { Body, Controller, Get, HttpCode, Inject, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { Authenticated, CurrentActor, Roles } from '../../core/auth.js';
import type { User } from '../../core/context.js';
import { RateLimit } from '../../core/throttle.js';
import { ZodPipe } from '../../core/zod.pipe.js';
import type { Actor } from '../../db.js';
import {
  AdminQuery, type AdminQueryInput, CommentBody, type CommentInput, EscalateBody, type EscalateInput, FaqPut, type FaqPutInput,
  IdParam, type IdParams, IssueBody, type IssueInput, IssuePatch, type IssuePatchInput, IssueQuery, type IssueQueryInput,
  StaffPatch, type StaffPatchInput,
} from './issues.schemas.js';
import { IssuesService } from './issues.service.js';

@Controller()
export class IssuesController {
  constructor(@Inject(IssuesService) private readonly issues: IssuesService) {}

  // ------------------------------------------------------------- report from build mode (EXP-04)
  @Post('build-sessions/:id/issues')
  @HttpCode(201)
  @RateLimit(10)
  @Authenticated()
  report(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: IdParams, @Body(new ZodPipe(IssueBody)) body: IssueInput) {
    return this.issues.report(actor, id, body);
  }

  @Get('build-issues/:id')
  @Authenticated()
  get(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: IdParams) {
    return this.issues.get(actor, id);
  }

  @Get('me/build-issues')
  @Authenticated()
  mine(@CurrentActor() actor: User) {
    return this.issues.mine(actor);
  }

  @Patch('build-issues/:id')
  @HttpCode(200)
  @Authenticated()
  update(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: IdParams, @Body(new ZodPipe(IssuePatch)) body: IssuePatchInput) {
    return this.issues.update(actor, id, body);
  }

  @Post('build-issues/:id/comments')
  @HttpCode(201)
  @Authenticated()
  comment(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: IdParams, @Body(new ZodPipe(CommentBody)) { comment }: CommentInput) {
    return this.issues.comment(actor, id, comment);
  }

  @Post('build-issues/:id/escalate')
  @HttpCode(200)
  @Authenticated()
  escalate(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: IdParams, @Body(new ZodPipe(EscalateBody)) { note }: EscalateInput) {
    return this.issues.escalate(actor, id, note);
  }

  // ------------------------------------------------------------- creator inbox / staff queue
  @Get('studio/creations/:id/issues')
  @Authenticated()
  creatorInbox(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: IdParams, @Query(new ZodPipe(IssueQuery)) { status }: IssueQueryInput) {
    return this.issues.creatorInbox(actor, id, status);
  }

  @Get('admin/build-issues')
  @Roles('moderator', 'admin')
  staffQueue(@CurrentActor() actor: User, @Query(new ZodPipe(AdminQuery)) { filter }: AdminQueryInput) {
    return this.issues.staffQueue(actor, filter);
  }

  @Patch('admin/build-issues/:id')
  @HttpCode(200)
  @Roles('moderator', 'admin')
  staffUpdate(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: IdParams, @Body(new ZodPipe(StaffPatch)) body: StaffPatchInput) {
    return this.issues.staffUpdate(actor, id, body);
  }

  // ------------------------------------------------------------- public: FAQ, solved reports, reviews (EXP-07, EXP-08)
  @Get('creations/:id/issues/summary')
  summary(@CurrentActor() actor: Actor, @Param(new ZodPipe(IdParam)) { id }: IdParams) {
    return this.issues.summary(actor, id);
  }

  @Get('creations/:id/faqs')
  faqs(@CurrentActor() actor: Actor, @Param(new ZodPipe(IdParam)) { id }: IdParams) {
    return this.issues.faqs(actor, id);
  }

  @Put('creations/:id/faqs')
  @HttpCode(200)
  @Authenticated()
  saveFaqs(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: IdParams, @Body(new ZodPipe(FaqPut)) { items }: FaqPutInput) {
    return this.issues.saveFaqs(actor, id, items);
  }

  @Get('creations/:id/reviews')
  reviews(@CurrentActor() actor: Actor, @Param(new ZodPipe(IdParam)) { id }: IdParams) {
    return this.issues.reviews(actor, id);
  }

  // ------------------------------------------------------------- release update history (EXP-05)
  @Get('releases/:id/updates')
  updates(@CurrentActor() actor: Actor, @Param(new ZodPipe(IdParam)) { id }: IdParams) {
    return this.issues.updates(actor, id);
  }
}
