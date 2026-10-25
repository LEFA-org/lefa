import { Body, Controller, Get, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { Authenticated, CurrentActor, Roles } from '../../core/auth.js';
import type { User } from '../../core/context.js';
import { ZodPipe } from '../../core/zod.pipe.js';
import { GrantBody, type GrantInput, IdParam, Onboarding, type OnboardingInput } from './commerce.schemas.js';
import { SellersService } from './sellers.service.js';

@Controller()
export class SellersController {
  constructor(@Inject(SellersService) private readonly sellers: SellersService) {}

  // ------------------------------------------------------------- seller onboarding (COMR-02)
  @Get('sellers/me')
  @Authenticated()
  me(@CurrentActor() actor: User) {
    return this.sellers.me(actor);
  }

  @Post('sellers/onboarding')
  @HttpCode(200)
  @Roles('creator')
  onboard(@CurrentActor() actor: User, @Body(new ZodPipe(Onboarding)) body: OnboardingInput) {
    return this.sellers.onboard(actor, body);
  }

  // ------------------------------------------------------------- creator license grant
  @Get('creations/:id/license-grants')
  @Authenticated()
  grants(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: { id: string }) {
    return this.sellers.grants(actor, id);
  }

  @Post('creations/:id/license-grants')
  @HttpCode(201)
  @Authenticated()
  grant(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: { id: string }, @Body(new ZodPipe(GrantBody)) body: GrantInput) {
    return this.sellers.grant(actor, id, body);
  }

  @Post('license-grants/:id/end')
  @HttpCode(200)
  @Authenticated()
  endGrant(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: { id: string }) {
    return this.sellers.endGrant(actor, id);
  }
}
