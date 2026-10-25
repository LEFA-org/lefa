import {
  applyDecorators, type CanActivate, createParamDecorator, type ExecutionContext, Inject, Injectable, SetMetadata, UseGuards,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyRequest } from 'fastify';
import { resolveIntegration } from '../auth/integration.js';
import { resolveSession, SESSION_COOKIE } from '../auth/session.js';
import type { Config } from '../config.js';
import { type Actor, Db, GUEST, type Role } from '../db.js';
import { forbidden, unauthorized } from '../errors.js';
import { assertRole, assertUser, CONFIG } from './context.js';

declare module 'fastify' {
  interface FastifyRequest {
    actor: Actor;
    /** Set when the request authenticated with a Litor connection token instead of a session. */
    integration: { connectionId: string; provider: 'litor' } | null;
  }
}

const ALLOW_INTEGRATION = 'lefa:allow-integration';
/** Marks the only endpoints a Litor connection token may reach (S7 ECO-01). */
export const AllowIntegration = () => SetMetadata(ALLOW_INTEGRATION, true);

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const BEARER = /^Bearer\s+(litor_[A-Za-z0-9_-]{20,})$/;

/**
 * Global, first guard: establishes who is calling. A Litor bearer token (scoped, revocable) or the
 * session cookie; guests get GUEST. Cookie requests also pass a CSRF origin check on mutations.
 */
@Injectable()
export class AuthContextGuard implements CanActivate {
  constructor(@Inject(Db) private readonly db: Db, @Inject(CONFIG) private readonly config: Config, @Inject(Reflector) private readonly reflector: Reflector) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<FastifyRequest>();
    req.integration = null;
    const bearer = BEARER.exec(req.headers.authorization ?? '');
    if (bearer) {
      const conn = await resolveIntegration(this.db, bearer[1]!);
      if (!conn) throw unauthorized('Litor 연결이 끊겼거나 만료됐어요. LEFA 설정에서 다시 연결해 주세요.');
      if (!this.reflector.getAllAndOverride<boolean>(ALLOW_INTEGRATION, [ctx.getHandler(), ctx.getClass()])) {
        throw forbidden('Litor 연결로는 이 기능을 쓸 수 없어요.');
      }
      req.actor = conn.actor;
      req.integration = { connectionId: conn.connectionId, provider: 'litor' };
      return true;
    }
    // Cookie-auth CSRF guard: cross-site browsers always send Origin on mutations.
    if (!SAFE_METHODS.has(req.method)) {
      const origin = req.headers.origin;
      if (origin && !this.config.allowedOrigins.includes(origin)) throw forbidden('허용되지 않은 출처의 요청입니다.');
    }
    req.actor = (await resolveSession(this.db, req.cookies[SESSION_COOKIE])) ?? GUEST;
    return true;
  }
}

const ROLES = 'lefa:roles';

@Injectable()
class SignedInGuard implements CanActivate {
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}
  canActivate(ctx: ExecutionContext): boolean {
    const actor = ctx.switchToHttp().getRequest<FastifyRequest>().actor;
    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES, [ctx.getHandler(), ctx.getClass()]);
    if (roles?.length) assertRole(actor, ...roles);
    else assertUser(actor);
    return true;
  }
}

/** 401 for guests. Runs before pipes, so a guest never sees validation errors. */
export const Authenticated = () => UseGuards(SignedInGuard);
/** 401 for guests, 403 unless the user has one of the roles. */
export const Roles = (...roles: Role[]) => applyDecorators(SetMetadata(ROLES, roles), UseGuards(SignedInGuard));

/** The caller (GUEST when signed out). Behind @Authenticated()/@Roles() it is always a signed-in user. */
export const CurrentActor = createParamDecorator((_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<FastifyRequest>().actor);
/** The Litor connection, when the request came from Litor. */
export const Integration = createParamDecorator((_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<FastifyRequest>().integration);
