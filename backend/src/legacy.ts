// TRANSITIONAL: Fastify route plugins not yet converted to Nest modules. Deleted when the last one moves.
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { resolveIntegration } from './auth/integration.js';
import { resolveSession, SESSION_COOKIE } from './auth/session.js';
import { type AppContext, assertRole, assertUser } from './core/context.js';
import { GUEST, type Role } from './db.js';
import { forbidden, unauthorized } from './errors.js';
import { adminRoutes } from './routes/admin.js';
import { assetRoutes } from './routes/assets.js';
import { authRoutes } from './routes/auth.js';
import { buildRoutes } from './routes/builds.js';
import { commerceRoutes } from './routes/commerce.js';
import { communityRoutes } from './routes/community.js';
import { creationRoutes } from './routes/creations.js';
import { editorialRoutes } from './routes/editorial.js';
import { exploreRoutes } from './routes/explore.js';
import { insightRoutes } from './routes/insights.js';
import { issueRoutes } from './routes/issues.js';
import { kitRoutes } from './routes/kits.js';
import { litorRoutes } from './routes/litor.js';
import { mediaRoutes } from './routes/media.js';
import { partRoutes } from './routes/parts.js';
import { procurementRoutes } from './routes/procurement.js';
import { releaseRoutes } from './routes/releases.js';
import { reportRoutes } from './routes/reports.js';
import { rightsRoutes } from './routes/rights.js';
import { sessionRoutes } from './routes/sessions.js';

export const requireUser = (req: FastifyRequest) => assertUser(req.actor);
export const requireRole = (req: FastifyRequest, ...roles: Role[]) => assertRole(req.actor, ...roles);

const INTEGRATION_ROUTES = /^\/api\/v1\/(assets\/presign|assets\/[0-9a-f-]{36}\/upload|integrations\/litor\/(me|publish-jobs(\/[0-9a-f-]{36})?))$/;
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

const LEGACY: Array<(app: FastifyInstance, ctx: AppContext) => Promise<void>> = [
  authRoutes, exploreRoutes, creationRoutes, mediaRoutes, communityRoutes, releaseRoutes, buildRoutes, partRoutes,
  procurementRoutes, sessionRoutes, issueRoutes, commerceRoutes, kitRoutes, litorRoutes, insightRoutes, editorialRoutes,
  assetRoutes, rightsRoutes, reportRoutes, adminRoutes,
];

export async function registerLegacyRoutes(fastify: FastifyInstance, ctx: AppContext) {
  await fastify.register(async (api) => {
    // Same identity resolution as AuthContextGuard, for routes Nest does not handle yet.
    api.addHook('onRequest', async (req) => {
      req.integration = null;
      const bearer = /^Bearer\s+(litor_[A-Za-z0-9_-]{20,})$/.exec(req.headers.authorization ?? '');
      if (bearer) {
        const conn = await resolveIntegration(ctx.db, bearer[1]!);
        if (!conn) throw unauthorized('Litor 연결이 끊겼거나 만료됐어요. LEFA 설정에서 다시 연결해 주세요.');
        if (!INTEGRATION_ROUTES.test(req.url.split('?')[0]!)) throw forbidden('Litor 연결로는 이 기능을 쓸 수 없어요.');
        req.actor = conn.actor;
        req.integration = { connectionId: conn.connectionId, provider: 'litor' };
        return;
      }
      if (!SAFE_METHODS.has(req.method)) {
        const origin = req.headers.origin;
        if (origin && !ctx.config.allowedOrigins.includes(origin)) throw forbidden('허용되지 않은 출처의 요청입니다.');
      }
      req.actor = (await resolveSession(ctx.db, req.cookies[SESSION_COOKIE])) ?? GUEST;
    });
    for (const register of LEGACY) await register(api, ctx);
  }, { prefix: '/api/v1' });
}
