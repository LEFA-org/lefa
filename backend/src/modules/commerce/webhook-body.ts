import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import type { FastifyInstance } from 'fastify';

/** Content type the signed webhook routes are re-labelled with, so their JSON reaches the handler unparsed. */
const RAW_WEBHOOK = 'application/x-lefa-signed-webhook';
/** Signed webhooks: the PG (payments) and kit partners (shipping/support events). */
const WEBHOOK_ROUTES = /^\/api\/v1\/(payments\/webhook|kit-partners\/[^/?]+\/events)(\?|$)/;

/**
 * Webhook signatures are HMACs over the exact request bytes, so these routes must see the raw body,
 * not re-serialized JSON. Fastify has no per-route body parser under Nest, so their JSON is
 * re-labelled on arrival and read as a string (max 64 KB) — what the encapsulated parser did before.
 */
@Injectable()
export class SignedWebhookBody implements OnModuleInit {
  constructor(@Inject(HttpAdapterHost) private readonly host: HttpAdapterHost) {}

  onModuleInit() {
    const fastify = this.host.httpAdapter.getInstance<FastifyInstance>();
    fastify.addContentTypeParser(RAW_WEBHOOK, { parseAs: 'string', bodyLimit: 64 * 1024 }, (_req, body, done) => done(null, body));
    fastify.addHook('onRequest', async (req) => {
      if (req.method === 'POST' && WEBHOOK_ROUTES.test(req.url) && /^application\/json\b/i.test(req.headers['content-type'] ?? '')) {
        req.headers['content-type'] = RAW_WEBHOOK;
      }
    });
  }
}
