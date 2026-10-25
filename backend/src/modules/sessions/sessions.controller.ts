import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post, Query, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { Authenticated, CurrentActor } from '../../core/auth.js';
import type { User } from '../../core/context.js';
import { RateLimit } from '../../core/throttle.js';
import { ZodPipe } from '../../core/zod.pipe.js';
import {
  IdParam, type IdParams, ListQuery, type ListQueryInput, NoteBody, NoteEdit, type NoteEditInput, type NoteInput, NoteParam, type NoteParams,
  ProgressBody, type ProgressInput, ReviewBody, ReviewEdit, type ReviewEditInput, type ReviewInput, SessionPatch, type SessionPatchInput,
  StartBody, type StartInput, UpgradeBody, type UpgradeInput,
} from './sessions.schemas.js';
import { SessionsService } from './sessions.service.js';

@Controller('build-sessions')
@Authenticated()
export class SessionsController {
  constructor(@Inject(SessionsService) private readonly sessions: SessionsService) {}

  // ------------------------------------------------------------- start / resume (EXP-01)
  /** 201 for a new session, 200 when an open one is resumed. */
  @Post()
  @HttpCode(200)
  async start(@CurrentActor() actor: User, @Body(new ZodPipe(StartBody)) body: StartInput, @Res({ passthrough: true }) reply: FastifyReply) {
    const r = await this.sessions.start(actor, body);
    reply.status(r.created ? 201 : 200);
    return r.body;
  }

  @Get()
  list(@CurrentActor() actor: User, @Query(new ZodPipe(ListQuery)) { status }: ListQueryInput) {
    return this.sessions.list(actor, status);
  }

  @Get(':id')
  detail(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: IdParams) {
    return this.sessions.detail(actor, id);
  }

  // ------------------------------------------------------------- progress (EXP-03)
  @Patch(':id/progress')
  @HttpCode(200)
  progress(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: IdParams, @Body(new ZodPipe(ProgressBody)) body: ProgressInput) {
    return this.sessions.progress(actor, id, body);
  }

  @Patch(':id')
  @HttpCode(200)
  update(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: IdParams, @Body(new ZodPipe(SessionPatch)) body: SessionPatchInput) {
    return this.sessions.update(actor, id, body);
  }

  // ------------------------------------------------------------- notes / bookmarks (EXP-06, private)
  @Post(':id/notes')
  @HttpCode(201)
  addNote(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: IdParams, @Body(new ZodPipe(NoteBody)) body: NoteInput) {
    return this.sessions.addNote(actor, id, body);
  }

  @Patch(':id/notes/:noteId')
  @HttpCode(200)
  editNote(@CurrentActor() actor: User, @Param(new ZodPipe(NoteParam)) { id, noteId }: NoteParams, @Body(new ZodPipe(NoteEdit)) body: NoteEditInput) {
    return this.sessions.editNote(actor, id, noteId, body);
  }

  @Delete(':id/notes/:noteId')
  @HttpCode(200)
  removeNote(@CurrentActor() actor: User, @Param(new ZodPipe(NoteParam)) { id, noteId }: NoteParams) {
    return this.sessions.removeNote(actor, id, noteId);
  }

  // ------------------------------------------------------------- explicit upgrade (EXP-05)
  @Post(':id/upgrade')
  @HttpCode(201)
  upgrade(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: IdParams, @Body(new ZodPipe(UpgradeBody)) body: UpgradeInput) {
    return this.sessions.upgrade(actor, id, body);
  }

  // ------------------------------------------------------------- completion + review (EXP-07)
  @Post(':id/complete')
  @HttpCode(200)
  complete(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: IdParams) {
    return this.sessions.complete(actor, id);
  }

  @Post(':id/review')
  @HttpCode(201)
  @RateLimit(5)
  review(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: IdParams, @Body(new ZodPipe(ReviewBody)) body: ReviewInput) {
    return this.sessions.review(actor, id, body);
  }

  @Patch(':id/review')
  @HttpCode(200)
  editReview(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: IdParams, @Body(new ZodPipe(ReviewEdit)) body: ReviewEditInput) {
    return this.sessions.editReview(actor, id, body);
  }
}
