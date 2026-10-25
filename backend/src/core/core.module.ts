import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { Db } from '../db.js';
import { UrlSigner } from '../files/storage.js';
import { AuthContextGuard } from './auth.js';
import { APP_CONTEXT, type AppContext, CONFIG, LDRAW, OBJECT_STORE } from './context.js';
import { UserThrottlerGuard } from './throttle.js';

/** Global infrastructure: the AppContext pieces as providers, plus the two global guards (order matters). */
@Global()
@Module({})
export class CoreModule {
  static forContext(ctx: AppContext) {
    return {
      module: CoreModule,
      imports: [ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: Number.MAX_SAFE_INTEGER }])],
      providers: [
        { provide: APP_CONTEXT, useValue: ctx },
        { provide: CONFIG, useValue: ctx.config },
        { provide: Db, useValue: ctx.db },
        { provide: OBJECT_STORE, useValue: ctx.store },
        { provide: UrlSigner, useValue: ctx.signer },
        { provide: LDRAW, useValue: ctx.ldraw },
        // Who is calling, then rate limits keyed by that user.
        { provide: APP_GUARD, useClass: AuthContextGuard },
        { provide: APP_GUARD, useClass: UserThrottlerGuard },
      ],
      exports: [APP_CONTEXT, CONFIG, Db, OBJECT_STORE, UrlSigner, LDRAW],
    };
  }
}
