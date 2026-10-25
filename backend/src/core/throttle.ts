import { type ExecutionContext, Injectable } from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { FastifyRequest } from 'fastify';
import { HttpError } from '../errors.js';

const THROTTLED = 'lefa:throttled';

/** Per-route limit, counted per signed-in user (else per IP). Routes without it are not limited. */
export const RateLimit = (limit: number, ttlMs = 60_000) => (target: object, key?: string | symbol, desc?: PropertyDescriptor) => {
  Throttle({ default: { limit, ttl: ttlMs } })(target, key!, desc!);
  Reflect.defineMetadata(THROTTLED, true, desc!.value);
};

@Injectable()
export class UserThrottlerGuard extends ThrottlerGuard {
  protected override async shouldSkip(ctx: ExecutionContext): Promise<boolean> {
    return !Reflect.getMetadata(THROTTLED, ctx.getHandler());
  }
  protected override async getTracker(req: Record<string, any>): Promise<string> {
    const r = req as FastifyRequest;
    return r.actor?.userId ?? r.ip;
  }
  protected override async throwThrottlingException(): Promise<void> {
    // Our own error type: ThrottlerException's HttpException base may come from another copy of @nestjs/common.
    throw new HttpError(429, 'rate_limited', '요청이 너무 많아요. 잠시 후 다시 시도해 주세요.');
  }
}
