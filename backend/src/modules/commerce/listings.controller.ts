import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post } from '@nestjs/common';
import { Authenticated, CurrentActor, Roles } from '../../core/auth.js';
import type { User } from '../../core/context.js';
import { ZodPipe } from '../../core/zod.pipe.js';
import type { Actor } from '../../db.js';
import { IdParam, ListingBody, type ListingInput, ListingPatch, type ListingPatchInput } from './commerce.schemas.js';
import { ListingsService } from './listings.service.js';

type Id = { id: string };

/** Paid instruction listings (COMR-01, COMR-03). */
@Controller()
export class ListingsController {
  constructor(@Inject(ListingsService) private readonly listings: ListingsService) {}

  @Get('creations/:id/listings')
  ofCreation(@CurrentActor() actor: Actor, @Param(new ZodPipe(IdParam)) { id }: Id) {
    return this.listings.ofCreation(actor, id);
  }

  /** Product view: what the buyer gets — instructions only, never parts (PRD §7). */
  @Get('listings/:id')
  product(@CurrentActor() actor: Actor, @Param(new ZodPipe(IdParam)) { id }: Id) {
    return this.listings.product(actor, id);
  }

  @Post('listings')
  @HttpCode(201)
  @Roles('creator')
  create(@CurrentActor() actor: User, @Body(new ZodPipe(ListingBody)) body: ListingInput) {
    return this.listings.create(actor, body);
  }

  @Patch('listings/:id')
  @HttpCode(200)
  @Authenticated()
  update(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: Id, @Body(new ZodPipe(ListingPatch)) body: ListingPatchInput) {
    return this.listings.update(actor, id, body);
  }

  @Post('listings/:id/submit-review')
  @HttpCode(200)
  @Authenticated()
  submitReview(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: Id) {
    return this.listings.transition(actor, id, 'submit-review');
  }

  @Post('listings/:id/withdraw')
  @HttpCode(200)
  @Authenticated()
  withdraw(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: Id) {
    return this.listings.transition(actor, id, 'withdraw');
  }

  @Post('listings/:id/pause')
  @HttpCode(200)
  @Authenticated()
  pause(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: Id) {
    return this.listings.transition(actor, id, 'pause');
  }

  @Post('listings/:id/resume')
  @HttpCode(200)
  @Authenticated()
  resume(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: Id) {
    return this.listings.transition(actor, id, 'resume');
  }

  @Delete('listings/:id')
  @HttpCode(200)
  @Authenticated()
  remove(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: Id) {
    return this.listings.remove(actor, id);
  }
}
