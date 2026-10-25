import 'reflect-metadata';
import cookie from '@fastify/cookie';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from './app.module.js';
import type { Config } from './config.js';
import type { AppContext } from './core/context.js';
import { ApiExceptionFilter } from './core/exception.filter.js';
import { Db } from './db.js';
import { LocalObjectStore, UrlSigner } from './files/storage.js';
import { LDrawLibrary } from './ldraw/library.js';

export type App = NestFastifyApplication;
export type InjectResponse = Awaited<ReturnType<App['inject']>>;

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

  app.setGlobalPrefix('api/v1', { exclude: ['healthz'] });
  // Also receives Fastify-level errors (body parsing, size limits): Nest routes them through its filters.
  app.useGlobalFilters(new ApiExceptionFilter());
  if (!overrides.db) fastify.addHook('onClose', async () => ctx.db.close());
  await app.init();
  await fastify.ready();
  return app;
}
