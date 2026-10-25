import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post } from '@nestjs/common';
import { Authenticated, CurrentActor } from '../../core/auth.js';
import type { User } from '../../core/context.js';
import { RateLimit } from '../../core/throttle.js';
import { ZodPipe } from '../../core/zod.pipe.js';
import type { Actor } from '../../db.js';
import {
  BuildLogBody, BuildLogEdit, type BuildLogEditInput, type BuildLogInput, CommentBody, CommentEdit, type CommentEditInput, type CommentInput,
  EntryParam, type EntryParams, IdParam, type IdParams, PrefsBody, type PrefsInput, ProfileExtras, type ProfileExtrasInput, ReadBody,
  type ReadInput, SaveBody, type SaveInput,
} from './community.schemas.js';
import { CommunityService } from './community.service.js';

@Controller()
export class CommunityController {
  constructor(@Inject(CommunityService) private readonly community: CommunityService) {}

  // ------------------------------------------------------------- likes / saves
  @Post('creations/:id/likes')
  @HttpCode(200)
  @Authenticated()
  like(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) p: IdParams) {
    return this.community.like(actor, p.id, true);
  }

  @Delete('creations/:id/likes')
  @HttpCode(200)
  @Authenticated()
  unlike(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) p: IdParams) {
    return this.community.like(actor, p.id, false);
  }

  @Get('me/saved')
  @Authenticated()
  saved(@CurrentActor() actor: User) {
    return this.community.saved(actor);
  }

  @Post('me/saved')
  @HttpCode(200)
  @Authenticated()
  save(@CurrentActor() actor: User, @Body(new ZodPipe(SaveBody)) body: SaveInput) {
    return this.community.save(actor, body.creationId);
  }

  @Delete('me/saved/:id')
  @HttpCode(200)
  @Authenticated()
  unsave(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) p: IdParams) {
    return this.community.unsave(actor, p.id);
  }

  // ------------------------------------------------------------- comments
  @Get('creations/:id/comments')
  comments(@CurrentActor() actor: Actor, @Param(new ZodPipe(IdParam)) p: IdParams) {
    return this.community.comments(actor, p.id);
  }

  @Post('creations/:id/comments')
  @HttpCode(201)
  @RateLimit(20)
  @Authenticated()
  comment(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) p: IdParams, @Body(new ZodPipe(CommentBody)) body: CommentInput) {
    return this.community.comment(actor, p.id, body);
  }

  @Patch('comments/:id')
  @HttpCode(200)
  @Authenticated()
  editComment(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) p: IdParams, @Body(new ZodPipe(CommentEdit)) body: CommentEditInput) {
    return this.community.editComment(actor, p.id, body.body);
  }

  @Delete('comments/:id')
  @HttpCode(200)
  @Authenticated()
  deleteComment(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) p: IdParams) {
    return this.community.deleteComment(actor, p.id);
  }

  @Post('comments/:id/restore')
  @HttpCode(200)
  @Authenticated()
  restoreComment(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) p: IdParams) {
    return this.community.restoreComment(actor, p.id);
  }

  // ------------------------------------------------------------- creators + follow
  @Get('creators/:handle')
  creator(@CurrentActor() actor: Actor, @Param('handle') handle: string) {
    return this.community.creator(actor, handle);
  }

  @Post('creators/:id/follow')
  @HttpCode(200)
  @Authenticated()
  follow(@CurrentActor() actor: User, @Param('id') id: string) {
    return this.community.follow(actor.userId, id, true);
  }

  @Delete('creators/:id/follow')
  @HttpCode(200)
  @Authenticated()
  unfollow(@CurrentActor() actor: User, @Param('id') id: string) {
    return this.community.follow(actor.userId, id, false);
  }

  @Patch('me/profile/extras')
  @HttpCode(200)
  @Authenticated()
  profileExtras(@CurrentActor() actor: User, @Body(new ZodPipe(ProfileExtras)) body: ProfileExtrasInput) {
    return this.community.profileExtras(actor, body);
  }

  // ------------------------------------------------------------- notifications
  @Get('me/notifications')
  @Authenticated()
  notifications(@CurrentActor() actor: User) {
    return this.community.notifications(actor);
  }

  @Post('me/notifications/read')
  @HttpCode(200)
  @Authenticated()
  markRead(@CurrentActor() actor: User, @Body(new ZodPipe(ReadBody)) body: ReadInput) {
    return this.community.markRead(actor, body);
  }

  @Get('me/notification-prefs')
  @Authenticated()
  prefs(@CurrentActor() actor: User) {
    return this.community.prefs(actor);
  }

  @Patch('me/notification-prefs')
  @HttpCode(200)
  @Authenticated()
  updatePrefs(@CurrentActor() actor: User, @Body(new ZodPipe(PrefsBody)) body: PrefsInput) {
    return this.community.updatePrefs(actor, body);
  }

  // ------------------------------------------------------------- build log
  @Get('creations/:id/build-log')
  buildLog(@CurrentActor() actor: Actor, @Param(new ZodPipe(IdParam)) p: IdParams) {
    return this.community.buildLog(actor, p.id);
  }

  @Post('creations/:id/build-log')
  @HttpCode(201)
  @Authenticated()
  addBuildLog(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) p: IdParams, @Body(new ZodPipe(BuildLogBody)) body: BuildLogInput) {
    return this.community.addBuildLog(actor, p.id, body);
  }

  @Patch('creations/:id/build-log/:entryId')
  @HttpCode(200)
  @Authenticated()
  editBuildLog(@CurrentActor() actor: User, @Param(new ZodPipe(EntryParam)) p: EntryParams, @Body(new ZodPipe(BuildLogEdit)) body: BuildLogEditInput) {
    return this.community.editBuildLog(actor, p.id, p.entryId, body);
  }

  @Delete('creations/:id/build-log/:entryId')
  @HttpCode(200)
  @Authenticated()
  deleteBuildLog(@CurrentActor() actor: User, @Param(new ZodPipe(EntryParam)) p: EntryParams) {
    return this.community.deleteBuildLog(actor, p.id, p.entryId);
  }
}
