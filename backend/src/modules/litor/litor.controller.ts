import { Body, Controller, Get, HttpCode, Inject, Param, Post, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { AllowIntegration, Authenticated, CurrentActor, Integration, Roles } from '../../core/auth.js';
import { assertUser, type User } from '../../core/context.js';
import { RateLimit } from '../../core/throttle.js';
import { parse, ZodPipe } from '../../core/zod.pipe.js';
import type { Actor } from '../../db.js';
import { HttpError, unauthorized } from '../../errors.js';
import { BuildLogBody, type BuildLogInput, ConnectBody, type ConnectInput, DisconnectBody, type DisconnectInput, IdParam, type IdInput } from './litor.schemas.js';
import { LitorService } from './litor.service.js';

type Connection = { connectionId: string; provider: 'litor' } | null;

const viaLitor = (conn: Connection) => {
  if (!conn) throw unauthorized('Litor 연결 토큰이 필요해요.');
  return conn;
};

/**
 * Litor integration (S7). A Litor token reaches only the handlers marked @AllowIntegration();
 * creating a connection and discarding drafts stay browser-only.
 */
@Controller()
export class LitorController {
  constructor(@Inject(LitorService) private readonly litor: LitorService) {}

  // ------------------------------------------------------------- connect / disconnect (ECO-01, explicit, revocable)
  @Post('integrations/litor/connect')
  @HttpCode(201)
  @Roles('creator')
  connect(@Integration() conn: Connection, @CurrentActor() actor: User, @Body(new ZodPipe(ConnectBody)) body: ConnectInput) {
    if (conn) throw new HttpError(403, 'forbidden', '연결은 LEFA에 로그인한 상태에서만 만들 수 있어요.');
    return this.litor.connect(actor, body);
  }

  @Get('integrations/litor/connections')
  @Authenticated()
  connections(@CurrentActor() actor: User) {
    return this.litor.connections(actor);
  }

  @Post('integrations/litor/disconnect')
  @HttpCode(200)
  @Authenticated()
  disconnect(@CurrentActor() actor: User, @Body(new ZodPipe(DisconnectBody)) body: DisconnectInput) {
    return this.litor.disconnect(actor, body.connectionId);
  }

  @Get('integrations/litor/me')
  @AllowIntegration()
  me(@Integration() conn: Connection, @CurrentActor() actor: Actor) {
    return this.litor.whoAmI(actor, viaLitor(conn).connectionId);
  }

  // ------------------------------------------------------------- publish jobs (ECO-02, ECO-03)
  /** 201 with the draft, or 422 with the recorded failed job (the manifest is validated in the service). */
  @Post('integrations/litor/publish-jobs')
  @HttpCode(201)
  @AllowIntegration()
  @RateLimit(20)
  async submit(@Integration() conn: Connection, @CurrentActor() actor: Actor, @Body() raw: unknown, @Res({ passthrough: true }) reply: FastifyReply) {
    const { connectionId } = viaLitor(conn);
    const result = await this.litor.submitPublishJob(assertUser(actor), connectionId, raw);
    reply.status(result.status);
    return result.body;
  }

  @Get('integrations/litor/publish-jobs')
  @AllowIntegration()
  @Authenticated()
  jobs(@CurrentActor() actor: User) {
    return this.litor.jobs(actor);
  }

  @Get('integrations/litor/publish-jobs/:id')
  @AllowIntegration()
  @Authenticated()
  job(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: IdInput) {
    return this.litor.job(actor, id);
  }

  @Post('integrations/litor/publish-jobs/:id/discard')
  @HttpCode(200)
  discard(@Integration() conn: Connection, @CurrentActor() actor: Actor, @Param() params: unknown) {
    if (conn) throw new HttpError(403, 'forbidden', '초안 삭제는 LEFA Studio에서 해 주세요.');
    const user = assertUser(actor);
    const { id } = parse(IdParam, params);
    return this.litor.discard(user, id);
  }

  // ------------------------------------------------------------- revision history → build log (opt-in)
  @Get('creations/:id/revision-deltas')
  @Authenticated()
  revisionDeltas(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: IdInput) {
    return this.litor.revisionDeltas(actor, id);
  }

  @Post('revision-deltas/:id/publish')
  @HttpCode(201)
  @Authenticated()
  publishHistory(@CurrentActor() actor: User, @Param(new ZodPipe(IdParam)) { id }: IdInput, @Body(new ZodPipe(BuildLogBody)) body: BuildLogInput) {
    return this.litor.publishHistory(actor, id, body);
  }
}
