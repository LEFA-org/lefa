import { Controller, Get, Module, type DynamicModule } from '@nestjs/common';
import { CoreModule } from './core/core.module.js';
import type { AppContext } from './core/context.js';
import { DOMAIN_MODULES } from './modules/index.js';

@Controller()
class HealthController {
  @Get('healthz')
  health() {
    return { ok: true };
  }
}

@Module({})
export class AppModule {
  static forContext(ctx: AppContext): DynamicModule {
    return { module: AppModule, imports: [CoreModule.forContext(ctx), ...DOMAIN_MODULES], controllers: [HealthController] };
  }
}
