import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { type AppContext, parse, requireUser } from '../app.js';
import type { Tx } from '../db.js';
import { HttpError, notFound } from '../errors.js';
import { loadRelease, permissions } from './builds.js';
import { findCreation } from './common.js';

const IdParam = z.object({ id: z.uuid() });

/** Smallest group whose numbers are shown; anything smaller is reported as "<5" (ECO-07). */
export const MIN_GROUP = 5;
const suppress = (n: number) => (n >= MIN_GROUP ? n : null);

/** Step graph status for a release as the viewer may see it (null = none uploaded). */
export async function stepGraphStatus(tx: Tx, releaseId: string, owner: boolean) {
  const g = (await tx.query('SELECT validation_state, errors, warnings, step_count, schema_version FROM step_graph_assets WHERE release_id = $1', [releaseId])).rows[0];
  if (!g) return null;
  return { state: g.validation_state as 'valid' | 'invalid', stepCount: g.step_count, schemaVersion: g.schema_version, warnings: g.warnings, ...(owner && { errors: g.errors }) };
}

export async function insightRoutes(app: FastifyInstance, { db }: AppContext) {
  // ------------------------------------------------------------- 3D steps (ECO-04, ECO-05)
  /** Only for a validated graph and a viewer allowed to see the 3D model (rights, entitlement). */
  app.get('/releases/:id/step-graph', async (req) => {
    const { id } = parse(IdParam, req.params);
    return db.asActor(req.actor, async (tx) => {
      const rel = await loadRelease(tx, id);
      const perm = await permissions(tx, req.actor, rel);
      const g = (await tx.query('SELECT * FROM step_graph_assets WHERE release_id = $1', [id])).rows[0];
      if (!g || g.validation_state !== 'valid') throw new HttpError(404, 'no_step_graph', '이 버전에는 확인된 3D 단계 데이터가 없어요. 설명서로 조립해 주세요.');
      if (!perm.model) throw new HttpError(perm.paid && !perm.entitled ? 402 : 403, 'model_not_permitted', '3D 모델을 볼 수 있는 권한이 없어요.');
      const packed = (await tx.query('SELECT packed_key FROM model_assets WHERE release_id = $1', [id])).rows[0]?.packed_key;
      const names = new Map<string, string>((await tx.query('SELECT id, name FROM parts WHERE id = ANY($1)',
        [[...new Set((g.normalized.steps as Array<{ parts: Array<{ partId: string }> }>).flatMap((s) => s.parts.map((p) => p.partId)))]])).rows.map((r) => [r.id, r.name]));
      const colors = new Map<number, { name: string; rgb: string }>((await tx.query('SELECT id, name, rgb FROM colors')).rows.map((r) => [r.id, { name: r.name, rgb: r.rgb }]));
      return {
        releaseId: id, stepCount: g.step_count, warnings: g.warnings,
        modelUrl: packed ? `/api/v1/releases/${id}/model/packed` : null,
        steps: (g.normalized.steps as Array<{ index: number; name: string; note: string; camera?: number[]; refs: number; parts: Array<{ partId: string; colorId: number; quantity: number }> }>).map((s) => ({
          ...s, parts: s.parts.map((p) => ({ ...p, partName: names.get(p.partId) ?? null, colorName: colors.get(p.colorId)?.name ?? null, colorRgb: colors.get(p.colorId)?.rgb ?? null })),
        })),
      };
    });
  });

  // ------------------------------------------------------------- creator analytics (ECO-07)
  /**
   * Aggregates only: no per-user rows, no timestamps of individuals, and every count below MIN_GROUP
   * is withheld. Read on the service path after an ownership check (sessions are private by RLS).
   */
  app.get('/studio/creations/:id/analytics', async (req) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    const c = await db.asActor(actor, (tx) => findCreation(tx, id));
    if (!c || c.owner_id !== actor.userId) throw notFound();
    return db.asService(async (tx) => {
      const rels = (await tx.query("SELECT id, version FROM creation_releases WHERE creation_id = $1 AND status IN ('published', 'paused') ORDER BY created_at", [id])).rows;
      const releases = [];
      for (const r of rels) {
        const s = (await tx.query(
          `SELECT count(*)::int AS sessions,
                  count(*) FILTER (WHERE status <> 'not_started')::int AS started,
                  count(*) FILTER (WHERE status = 'completed')::int AS completed,
                  count(*) FILTER (WHERE blocked)::int AS blocked,
                  percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM completed_at - started_at) / 60) FILTER (WHERE status = 'completed') AS median_minutes
             FROM build_sessions WHERE release_id = $1 AND superseded_by IS NULL`, [r.id])).rows[0];
        // Where unfinished builds stopped (sessions idle for 7+ days), per page.
        const stalls = (await tx.query(
          `SELECT last_page, count(*)::int AS n FROM build_sessions
            WHERE release_id = $1 AND status <> 'completed' AND superseded_by IS NULL AND updated_at < now() - interval '7 days'
            GROUP BY last_page ORDER BY last_page`, [r.id])).rows;
        const issues = (await tx.query(
          `SELECT step_ref, category, count(*)::int AS n FROM build_issues WHERE release_id = $1 AND NOT hidden GROUP BY step_ref, category ORDER BY count(*) DESC`, [r.id])).rows;
        const reviews = (await tx.query(
          "SELECT count(*)::int AS n, avg(accuracy) AS accuracy, avg(difficulty) AS difficulty FROM build_reviews WHERE release_id = $1 AND state = 'visible'", [r.id])).rows[0];
        const enough = s.started >= MIN_GROUP;
        releases.push({
          releaseId: r.id, version: r.version,
          sessions: suppress(s.sessions), started: suppress(s.started), completed: suppress(s.completed), blocked: suppress(s.blocked),
          completionRate: enough ? Math.round((s.completed / s.started) * 100) : null,
          medianMinutes: s.completed >= MIN_GROUP && s.median_minutes !== null ? Math.round(Number(s.median_minutes)) : null,
          stalledAt: stalls.filter((x) => x.n >= MIN_GROUP).map((x) => ({ page: x.last_page, sessions: x.n })),
          // Reports were made to the creator anyway; counts per page help find the confusing page.
          issuesByPage: issues.map((x) => ({ page: Number(String(x.step_ref).slice(1)), category: x.category, count: x.n })),
          reviews: reviews.n >= MIN_GROUP ? { count: reviews.n, accuracy: Math.round(Number(reviews.accuracy) * 10) / 10, difficulty: Math.round(Number(reviews.difficulty) * 10) / 10 } : { count: suppress(reviews.n) },
        });
      }
      return { creation: { id, title: c.title, slug: c.slug }, minGroup: MIN_GROUP, releases };
    });
  });
}
