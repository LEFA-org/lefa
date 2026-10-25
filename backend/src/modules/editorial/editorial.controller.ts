import { Body, Controller, Get, HttpCode, Inject, Param, Patch, Post } from '@nestjs/common';
import { CurrentActor, Roles } from '../../core/auth.js';
import type { User } from '../../core/context.js';
import { ZodPipe } from '../../core/zod.pipe.js';
import type { Actor } from '../../db.js';
import {
  ArticleBody, type ArticleInput, ArticleUpdate, type ArticleUpdateInput, FeatureBody, type FeatureInput, IdParam, type IdParams,
} from './editorial.schemas.js';
import { EditorialService } from './editorial.service.js';

@Controller()
export class EditorialController {
  constructor(@Inject(EditorialService) private readonly editorial: EditorialService) {}

  @Get('editorial')
  published(@CurrentActor() actor: Actor) {
    return this.editorial.published(actor);
  }

  @Get('editorial/:slug')
  bySlug(@CurrentActor() actor: Actor, @Param('slug') slug: string) {
    return this.editorial.bySlug(actor, slug);
  }

  @Get('admin/editorial')
  @Roles('moderator', 'admin')
  all(@CurrentActor() actor: User) {
    return this.editorial.all(actor);
  }

  @Get('admin/editorial/:id')
  @Roles('moderator', 'admin')
  one(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) p: IdParams) {
    return this.editorial.one(actor, p.id);
  }

  @Post('admin/editorial')
  @HttpCode(201)
  @Roles('moderator', 'admin')
  create(@CurrentActor() actor: User, @Body(new ZodPipe(ArticleBody)) body: ArticleInput) {
    return this.editorial.create(actor, body);
  }

  @Patch('admin/editorial/:id')
  @HttpCode(200)
  @Roles('moderator', 'admin')
  update(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) p: IdParams, @Body(new ZodPipe(ArticleUpdate)) body: ArticleUpdateInput) {
    return this.editorial.update(actor, p.id, body);
  }

  @Patch('admin/creations/:id/feature')
  @HttpCode(200)
  @Roles('moderator', 'admin')
  feature(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) p: IdParams, @Body(new ZodPipe(FeatureBody)) body: FeatureInput) {
    return this.editorial.feature(actor, p.id, body.featured);
  }
}
