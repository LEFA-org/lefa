import { Controller, Get, Inject, Query } from '@nestjs/common';
import { CurrentActor } from '../../core/auth.js';
import { ZodPipe } from '../../core/zod.pipe.js';
import type { Actor } from '../../db.js';
import { ExploreQuery, type ExploreInput, SearchQuery, type SearchInput } from './explore.schemas.js';
import { ExploreService } from './explore.service.js';

@Controller()
export class ExploreController {
  constructor(@Inject(ExploreService) private readonly explore: ExploreService) {}

  @Get('explore')
  feed(@CurrentActor() actor: Actor, @Query(new ZodPipe(ExploreQuery)) q: ExploreInput) {
    return this.explore.explore(actor, q);
  }

  /** S0 alias of /explore. */
  @Get('creations')
  list(@CurrentActor() actor: Actor, @Query(new ZodPipe(ExploreQuery)) q: ExploreInput) {
    return this.explore.explore(actor, q);
  }

  @Get('search')
  search(@CurrentActor() actor: Actor, @Query(new ZodPipe(SearchQuery)) { q }: SearchInput) {
    return this.explore.search(actor, q);
  }
}
