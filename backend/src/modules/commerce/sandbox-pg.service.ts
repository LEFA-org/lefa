import { Inject, Injectable } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import type { FastifyInstance } from 'fastify';
import { type ProviderEvent, sign, SIGNATURE_HEADER } from '../../commerce/provider.js';
import type { Config } from '../../config.js';
import { CONFIG } from '../../core/context.js';
import { HttpError } from '../../errors.js';

/** Sandbox stand-in for the PG's server-to-server call: same signed webhook path as production. */
@Injectable()
export class SandboxPg {
  constructor(@Inject(HttpAdapterHost) private readonly host: HttpAdapterHost, @Inject(CONFIG) private readonly config: Config) {}

  async deliver(ev: ProviderEvent) {
    const body = JSON.stringify(ev);
    const fastify = this.host.httpAdapter.getInstance<FastifyInstance>();
    const res = await fastify.inject({ method: 'POST', url: '/api/v1/payments/webhook', headers: { 'content-type': 'application/json', [SIGNATURE_HEADER]: sign(this.config.commerce.webhookSecret, body) }, payload: body });
    if (res.statusCode !== 200) throw new HttpError(502, 'provider_error', '결제대행사 응답을 처리하지 못했어요.');
    return res.json() as { duplicate: boolean; outcome: string };
  }
}
