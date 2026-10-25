import 'reflect-metadata';
import cookie from '@fastify/cookie';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from './app.module.js';
import type { Config } from './config.js';
import type { AppContext } from './core/context.js';
import { ApiExceptionFilter, sendInternal, toErrorBody } from './core/exception.filter.js';
import { Db } from './db.js';
import { LocalObjectStore, UrlSigner } from './files/storage.js';
import { LDrawLibrary } from './ldraw/library.js';
import { registerLegacyRoutes } from './legacy.js';

export type App = NestFastifyApplication;
export type InjectResponse = Awaited<ReturnType<App['inject']>>;
export { type AppContext, assertRole, assertUser, isStaff } from './core/context.js';
export { parse } from './core/zod.pipe.js';
export { requireRole, requireUser } from './legacy.js';

/** Raw bodies are accepted for signed uploads only; everything else must be JSON (blocks form-based CSRF). */
const RAW_UPLOAD_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'application/x-ldraw', 'application/x-bricklink-studio', 'application/vnd.lefa+json', 'application/octet-stream'];

export async function buildApp(config: Config, overrides: Partial<AppContext> = {}): Promise<App> {
  const ctx: AppContext = {
    config,
    db: overrides.db ?? new Db(config.databaseUrl),
    store: overrides.store ?? new LocalObjectStore(config.storageDir),
    signer: overrides.signer ?? new UrlSigner(config.signingSecret),
    ldraw: overrides.ldraw !== undefined ? overrides.ldraw : config.ldrawDir ? new LDrawLibrary(config.ldrawDir) : null,
  };
  const quiet = process.env.NODE_ENV === 'test' || !!process.env.LEFA_QUIET;
  const adapter = new FastifyAdapter({ logger: quiet ? false : { level: 'info' }, trustProxy: true, bodyLimit: 1024 * 1024 });
  // bodyParser: false — Nest would otherwise register a form-urlencoded parser; Fastify's own JSON parser stays.
  const app = await NestFactory.create<NestFastifyApplication>(AppModule.forContext(ctx), adapter, { logger: quiet ? false : ['error', 'warn', 'log'], bodyParser: false });

  const fastify = app.getHttpAdapter().getInstance();
  await app.register(cookie);
  fastify.addContentTypeParser(RAW_UPLOAD_TYPES, { parseAs: 'buffer', bodyLimit: Math.max(...Object.values(config.maxBytes)) + 1 }, (_req, body, done) => done(null, body));
  fastify.addHook('onSend', async (_req, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Referrer-Policy', 'same-origin');
    if (!reply.hasHeader('Cache-Control')) reply.header('Cache-Control', 'no-store');
  });
  // Errors raised outside Nest handlers (body parsing, size limits) get the same shape as the filter's.
  fastify.setErrorHandler((err, req, reply) => {
    const mapped = toErrorBody(err);
    if (mapped) return reply.status(mapped.status).send(mapped.body);
    req.log.error(err);
    return sendInternal(reply);
  });

  app.setGlobalPrefix('api/v1', { exclude: ['healthz'] });
  app.useGlobalFilters(new ApiExceptionFilter());
  await registerLegacyRoutes(fastify, ctx);
  if (!overrides.db) fastify.addHook('onClose', async () => ctx.db.close());
  await app.init();
  await fastify.ready();
  return app;
}
