import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { z } from 'zod';
import { resolveSession, SESSION_COOKIE } from './auth/session.js';
import type { Config } from './config.js';
import { type Actor, Db, GUEST, type Role } from './db.js';
import { badRequest, forbidden, fromPgError, HttpError, unauthorized } from './errors.js';
import { LocalObjectStore, type ObjectStore, UrlSigner } from './files/storage.js';
import { LDrawLibrary } from './ldraw/library.js';
import { adminRoutes } from './routes/admin.js';
import { buildRoutes } from './routes/builds.js';
import { assetRoutes } from './routes/assets.js';
import { authRoutes } from './routes/auth.js';
import { commerceRoutes } from './routes/commerce.js';
import { communityRoutes } from './routes/community.js';
import { creationRoutes } from './routes/creations.js';
import { editorialRoutes } from './routes/editorial.js';
import { exploreRoutes } from './routes/explore.js';
import { mediaRoutes } from './routes/media.js';
import { partRoutes } from './routes/parts.js';
import { issueRoutes } from './routes/issues.js';
import { kitRoutes } from './routes/kits.js';
import { procurementRoutes } from './routes/procurement.js';
import { sessionRoutes } from './routes/sessions.js';
import { releaseRoutes } from './routes/releases.js';
import { reportRoutes } from './routes/reports.js';
import { rightsRoutes } from './routes/rights.js';

export interface AppContext {
  config: Config;
  db: Db;
  store: ObjectStore;
  signer: UrlSigner;
  /** Local LDraw library; null disables part-name lookup by file, model packing and 3D. */
  ldraw: LDrawLibrary | null;
}

declare module 'fastify' {
  interface FastifyRequest {
    actor: Actor;
  }
}

export function parse<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  const r = schema.safeParse(data);
  if (!r.success) throw badRequest('입력값을 확인해 주세요.', z.flattenError(r.error).fieldErrors);
  return r.data;
}

export function requireUser(req: FastifyRequest): Actor & { userId: string } {
  if (!req.actor.userId) throw unauthorized();
  return req.actor as Actor & { userId: string };
}

export function requireRole(req: FastifyRequest, ...roles: Role[]): Actor & { userId: string } {
  const actor = requireUser(req);
  if (!roles.some((r) => actor.roles.includes(r))) throw forbidden();
  return actor;
}

export const isStaff = (a: Actor) => a.roles.includes('moderator') || a.roles.includes('admin');

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export async function buildApp(config: Config, overrides: Partial<AppContext> = {}): Promise<FastifyInstance> {
  const ctx: AppContext = {
    config,
    db: overrides.db ?? new Db(config.databaseUrl),
    store: overrides.store ?? new LocalObjectStore(config.storageDir),
    signer: overrides.signer ?? new UrlSigner(config.signingSecret),
    ldraw: overrides.ldraw !== undefined ? overrides.ldraw : config.ldrawDir ? new LDrawLibrary(config.ldrawDir) : null,
  };

  const app = Fastify({
    logger: process.env.NODE_ENV === 'test' || process.env.LEFA_QUIET ? false : { level: 'info' },
    trustProxy: true,
    bodyLimit: 1024 * 1024,
  });

  await app.register(cookie);
  // Per-route limits; keyed by the signed-in user (after onRequest resolves the session), else by IP.
  await app.register(rateLimit, { global: false, hook: 'preHandler', keyGenerator: (req) => req.actor?.userId ?? req.ip });

  // Raw bodies for signed uploads only; everything else must be JSON (blocks form-based CSRF).
  app.addContentTypeParser(
    ['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'application/x-ldraw', 'application/x-bricklink-studio', 'application/octet-stream'],
    { parseAs: 'buffer', bodyLimit: Math.max(...Object.values(config.maxBytes)) + 1 },
    (_req, body, done) => done(null, body),
  );

  app.decorateRequest('actor', null as unknown as Actor);

  app.addHook('onRequest', async (req) => {
    // Cookie-auth CSRF guard: cross-site browsers always send Origin on mutations.
    if (!SAFE_METHODS.has(req.method)) {
      const origin = req.headers.origin;
      if (origin && !config.allowedOrigins.includes(origin)) throw forbidden('허용되지 않은 출처의 요청입니다.');
    }
    req.actor = (await resolveSession(ctx.db, req.cookies[SESSION_COOKIE])) ?? GUEST;
  });

  app.addHook('onSend', async (_req, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Referrer-Policy', 'same-origin');
    if (!reply.hasHeader('Cache-Control')) reply.header('Cache-Control', 'no-store');
  });

  app.setErrorHandler((err, req, reply: FastifyReply) => {
    const http = err instanceof HttpError ? err : fromPgError(err);
    if (http) {
      return reply.status(http.status).send({ error: { code: http.code, message: http.message, details: http.details } });
    }
    const e = err as { statusCode?: number; code?: string; message: string };
    if (e.statusCode && e.statusCode < 500) {
      return reply.status(e.statusCode).send({ error: { code: e.code ?? 'bad_request', message: e.message } });
    }
    req.log.error(err);
    return reply.status(500).send({ error: { code: 'internal', message: '일시적인 오류가 발생했습니다.' } });
  });

  app.get('/healthz', async () => ({ ok: true }));

  await app.register(
    async (api) => {
      await authRoutes(api, ctx);
      await exploreRoutes(api, ctx);
      await creationRoutes(api, ctx);
      await mediaRoutes(api, ctx);
      await communityRoutes(api, ctx);
      await releaseRoutes(api, ctx);
      await buildRoutes(api, ctx);
      await partRoutes(api, ctx);
      await procurementRoutes(api, ctx);
      await sessionRoutes(api, ctx);
      await issueRoutes(api, ctx);
      await commerceRoutes(api, ctx);
      await kitRoutes(api, ctx);
      await editorialRoutes(api, ctx);
      await assetRoutes(api, ctx);
      await rightsRoutes(api, ctx);
      await reportRoutes(api, ctx);
      await adminRoutes(api, ctx);
    },
    { prefix: '/api/v1' },
  );

  app.addHook('onClose', async () => {
    if (!overrides.db) await ctx.db.close();
  });

  return app;
}
