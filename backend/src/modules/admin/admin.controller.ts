import { Body, Controller, Get, HttpCode, Inject, Param, Patch, Query } from '@nestjs/common';
import { CurrentActor, Roles } from '../../core/auth.js';
import type { User } from '../../core/context.js';
import { ZodPipe } from '../../core/zod.pipe.js';
import {
  AuditQuery, type AuditInput, CaseUpdate, type CaseUpdateInput, IdParam, type IdInput, QueueQuery, type QueueInput,
  ReleaseReview, type ReleaseReviewInput, RightsReview, type RightsReviewInput,
} from './admin.schemas.js';
import { AdminService } from './admin.service.js';

/** Staff only: every route needs moderator or admin, checked before any input is read. */
@Controller('admin')
@Roles('moderator', 'admin')
export class AdminController {
  constructor(@Inject(AdminService) private readonly admin: AdminService) {}

  @Get('reviews')
  queue(@CurrentActor() actor: User, @Query(new ZodPipe(QueueQuery)) q: QueueInput) {
    return this.admin.queue(actor, q);
  }

  @Get('reviews/cases/:id')
  caseDetail(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: IdInput) {
    return this.admin.caseDetail(actor, id);
  }

  @Patch('reviews/cases/:id')
  @HttpCode(200)
  updateCase(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: IdInput, @Body(new ZodPipe(CaseUpdate)) body: CaseUpdateInput) {
    return this.admin.updateCase(actor, id, body);
  }

  @Patch('reviews/rights/:id')
  @HttpCode(200)
  reviewRights(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: IdInput, @Body(new ZodPipe(RightsReview)) body: RightsReviewInput) {
    return this.admin.reviewRights(actor, id, body);
  }

  @Patch('reviews/releases/:id')
  @HttpCode(200)
  reviewRelease(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: IdInput, @Body(new ZodPipe(ReleaseReview)) body: ReleaseReviewInput) {
    return this.admin.reviewRelease(actor, id, body);
  }

  @Get('audit')
  auditLog(@CurrentActor() actor: User, @Query(new ZodPipe(AuditQuery)) q: AuditInput) {
    return this.admin.auditLog(actor, q);
  }
}
