import { createHash } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { type AppContext, parse, requireRole, requireUser } from '../app.js';
import { audit, auditDetached } from '../audit.js';
import { INTEGRATION_TTL_DAYS, newIntegrationToken } from '../auth/integration.js';
import { diffBom } from '../builds/bom.js';
import { attachModel, attachStepGraph } from '../builds/model.js';
import { refreshReadiness } from '../builds/readiness.js';
import type { Tx } from '../db.js';
import { HttpError, notFound, unauthorized } from '../errors.js';
import { partIdOf } from '../ldraw/parse.js';

import { findCreation, slugify } from '../shared/common.js';
import { computeDiff, permissions } from '../builds/access.js';

const IdParam = z.object({ id: z.uuid() });
const ConnectBody = z.object({ deviceLabel: z.string().trim().max(60).default(''), grants: z.array(z.literal('publish_drafts')).min(1), agree: z.literal(true) });
const DisconnectBody = z.object({ connectionId: z.uuid() });
/** Publish contract (PRD S7 §5). Litor never publishes: whatever it asks, LEFA makes a private draft. */
const PublishBody = z.object({
  schema_version: z.literal('1.0'),
  creation_id: z.uuid().nullable().optional(),
  local_project_ref: z.string().trim().min(1).max(200),
  model_hash: z.string().regex(/^[0-9a-f]{64}$/),
  title: z.string().trim().min(1).max(120).optional(),
  version: z.string().regex(/^[0-9]+\.[0-9]+(\.[0-9]+)?$/).optional(),
  changelog: z.string().max(5000).optional(),
  manifest: z.object({
    model_asset: z.uuid(),
    render_assets: z.array(z.uuid()).max(10).default([]),
    bom_asset: z.uuid(),
    step_graph_asset: z.uuid().nullable().optional(),
    revision_delta_asset: z.uuid().nullable().optional(),
    /** Litor ANALYZE output, passed through as labelled warnings — LEFA does not recompute it. */
    analysis: z.object({
      tool: z.string().max(60), version: z.string().max(40),
      warnings: z.array(z.object({ code: z.string().max(60), message: z.string().max(500), step: z.number().int().optional() })).max(100),
    }).optional(),
  }),
  permissions: z.object({ visibility: z.enum(['private']).default('private'), publish_requested: z.boolean().default(false) }).default({ visibility: 'private', publish_requested: false }),
});
type PublishBody = z.infer<typeof PublishBody>;
const BuildLogBody = z.object({ title: z.string().trim().min(1).max(120), body: z.string().max(5000).default('') });

class PublishRejected extends Error {
  constructor(readonly code: string, message: string, readonly detail: unknown = null) { super(message); }
}

const mapJob = (j: Record<string, any>) => ({
  id: j.id, status: j.status, projectRef: j.project_ref, schemaVersion: j.schema_version, errorCode: j.error_code, errorDetail: j.error_detail,
  creationId: j.creation_id, releaseId: j.release_id, warnings: j.warnings, createdAt: j.created_at, updatedAt: j.updated_at,
  manifest: { renders: j.manifest?.manifest?.render_assets?.length ?? 0, stepGraph: !!j.manifest?.manifest?.step_graph_asset, revisionDelta: !!j.manifest?.manifest?.revision_delta_asset },
});

const nextVersion = (versions: string[]) => {
  if (!versions.length) return '1.0';
  const [maj, min] = versions.map((v) => v.split('.').map(Number) as [number, number])
    .sort((a, b) => b[0] - a[0] || b[1] - a[1])[0]!;
  return `${maj}.${min + 1}`;
};

export async function litorRoutes(app: FastifyInstance, ctx: AppContext) {
  const { db, store } = ctx;
  const viaLitor = (req: FastifyRequest) => {
    if (!req.integration) throw unauthorized('Litor 연결 토큰이 필요해요.');
    return req.integration;
  };

  // ------------------------------------------------------------- connect / disconnect (ECO-01, explicit, revocable)
  app.post('/integrations/litor/connect', async (req, reply) => {
    if (req.integration) throw new HttpError(403, 'forbidden', '연결은 LEFA에 로그인한 상태에서만 만들 수 있어요.');
    const actor = requireRole(req, 'creator');
    const b = parse(ConnectBody, req.body);
    const t = newIntegrationToken();
    const conn = await db.asActor(actor, async (tx) => {
      const { rows } = await tx.query(
        `INSERT INTO integration_connections (user_id, provider, grants, device_label, token_hash, token_hint, expires_at)
         VALUES ($1, 'litor', $2, $3, $4, $5, now() + make_interval(days => $6)) RETURNING id, grants, device_label, token_hint, created_at, expires_at`,
        [actor.userId, b.grants, b.deviceLabel, t.hash, t.hint, INTEGRATION_TTL_DAYS]);
      await audit(tx, { actorId: actor.userId, action: 'integration.connected', objectType: 'integration_connection', objectId: rows[0].id, metadata: { provider: 'litor', grants: b.grants } });
      return rows[0];
    });
    // The token is shown exactly once; only its hash is kept.
    return reply.status(201).send({ connection: mapConn(conn), token: t.token });
  });

  app.get('/integrations/litor/connections', async (req) => {
    const actor = requireUser(req);
    return db.asActor(actor, async (tx) => ({
      items: (await tx.query('SELECT * FROM integration_connections WHERE user_id = $1 ORDER BY created_at DESC', [actor.userId])).rows.map(mapConn),
    }));
  });

  app.post('/integrations/litor/disconnect', async (req) => {
    const actor = requireUser(req);
    const { connectionId } = parse(DisconnectBody, req.body);
    return db.asActor(actor, async (tx) => {
      const { rowCount } = await tx.query('UPDATE integration_connections SET revoked_at = now() WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL', [connectionId, actor.userId]);
      if (!rowCount) throw notFound();
      await audit(tx, { actorId: actor.userId, action: 'integration.revoked', objectType: 'integration_connection', objectId: connectionId });
      return { ok: true };
    });
  });

  /** Litor asks "who am I connected as?" */
  app.get('/integrations/litor/me', async (req) => {
    const conn = viaLitor(req);
    return db.asActor(req.actor, async (tx) => {
      const me = (await tx.query('SELECT handle FROM profiles WHERE user_id = $1', [req.actor.userId])).rows[0];
      const c = (await tx.query('SELECT grants, expires_at FROM integration_connections WHERE id = $1', [conn.connectionId])).rows[0];
      return { handle: me?.handle, connectionId: conn.connectionId, grants: c.grants, expiresAt: c.expires_at };
    });
  });

  // ------------------------------------------------------------- publish jobs (ECO-02, ECO-03)
  const publish = async (tx: Tx, userId: string, b: PublishBody) => {
    const ids = [b.manifest.model_asset, b.manifest.bom_asset, ...b.manifest.render_assets, b.manifest.step_graph_asset, b.manifest.revision_delta_asset].filter(Boolean) as string[];
    const assets = new Map((await tx.query("SELECT * FROM assets WHERE id = ANY($1) AND owner_id = $2 AND status = 'ready'", [ids, userId])).rows.map((a) => [a.id, a]));
    const need = (id: string | null | undefined, purpose: string, label: string) => {
      if (!id) return null;
      const a = assets.get(id);
      if (!a || a.purpose !== purpose) throw new PublishRejected('asset_invalid', `${label} 파일을 찾을 수 없거나 용도가 달라요.`, { assetId: id, purpose });
      return a;
    };
    const model = need(b.manifest.model_asset, 'model', '모델')!;
    const bomAsset = need(b.manifest.bom_asset, 'litor_bom', '부품표')!;
    const renders = b.manifest.render_assets.map((id) => need(id, 'gallery', '렌더')!);
    const stepGraph = need(b.manifest.step_graph_asset, 'step_graph', '단계 데이터');
    const delta = need(b.manifest.revision_delta_asset, 'revision_delta', '리비전 기록');

    // 1. The model must be exactly what Litor hashed.
    if (model.content_hash !== b.model_hash) throw new PublishRejected('model_hash_mismatch', '보낸 모델 파일의 해시가 manifest와 달라요. 업로드 중 파일이 바뀌었을 수 있어요.', { expected: b.model_hash, actual: model.content_hash });
    // 2. Litor's BOM must equal what the model contains.
    let litorBom: Array<{ partId: string; colorId: number; quantity: number }>;
    try {
      const raw = JSON.parse((await store.get(bomAsset.storage_key)).toString('utf8'));
      const rows = Array.isArray(raw) ? raw : raw.parts;
      litorBom = z.array(z.object({ part: z.string().min(1), color: z.number().int(), quantity: z.number().int().positive() })).parse(rows)
        .map((r) => ({ partId: partIdOf(r.part), colorId: r.color, quantity: r.quantity }));
    } catch {
      throw new PublishRejected('bom_unreadable', '부품표 파일을 읽을 수 없어요. [{part, color, quantity}] 형식이어야 해요.');
    }

    // 3. Creation: an existing one of the user's, or a new private draft — never a public page mid-transfer.
    let creationId = b.creation_id ?? null;
    let newCreation = false;
    if (creationId) {
      const c = await findCreation(tx, creationId);
      if (!c || c.owner_id !== userId) throw new PublishRejected('creation_not_found', '연결할 작품을 찾을 수 없어요.');
    } else {
      if (!b.title) throw new PublishRejected('title_required', '새 작품으로 보낼 때는 제목이 필요해요.');
      const { rows } = await tx.query("INSERT INTO creations (owner_id, slug, title, summary) VALUES ($1, $2, $3, 'Litor에서 보낸 작품 초안입니다.') RETURNING id",
        [userId, slugify(b.title), b.title]);
      creationId = rows[0].id as string;
      newCreation = true;
    }
    const versions = (await tx.query('SELECT version FROM creation_releases WHERE creation_id = $1', [creationId])).rows.map((r) => r.version as string);
    const version = b.version ?? nextVersion(versions);
    if (versions.includes(version)) throw new PublishRejected('version_exists', `v${version}은 이미 있어요. 다른 버전 번호로 보내 주세요.`);
    const rel = (await tx.query("INSERT INTO creation_releases (creation_id, version, changelog, manifest) VALUES ($1, $2, $3, $4) RETURNING id",
      [creationId, version, b.changelog ?? `Litor에서 보냄 (${b.local_project_ref})`, JSON.stringify({ source: 'litor', projectRef: b.local_project_ref, schemaVersion: b.schema_version })])).rows[0];

    // 4. Model on the server; the BOM comes from the model, and must match Litor's.
    const m = await attachModel(ctx, tx, rel.id, model);
    if (m.parseState !== 'parsed') throw new PublishRejected('model_unreadable', m.parseError ?? '모델을 해석하지 못했어요.');
    const d = diffBom(m.extracted as typeof litorBom, litorBom);
    if (!d.identical) throw new PublishRejected('bom_mismatch', '모델 파일의 부품과 Litor 부품표가 달라요.', d);
    const rows = m.extracted as typeof litorBom;
    await tx.query(
      `INSERT INTO part_requirements (release_id, part_id, color_id, quantity, source) SELECT $1, * , 'model' FROM unnest($2::text[], $3::int[], $4::int[])`,
      [rel.id, rows.map((r) => r.partId), rows.map((r) => r.colorId), rows.map((r) => r.quantity)]);

    // 5. Step graph: stored with its verdict; an invalid one only means "PDF steps only".
    const warnings: Array<Record<string, unknown>> = [];
    if (stepGraph) {
      const v = await attachStepGraph(ctx, tx, rel.id, stepGraph);
      if (v.state === 'invalid') warnings.push({ code: 'step_graph_invalid', message: '단계 데이터가 모델과 맞지 않아 3D 단계 없이 PDF로만 조립해요.', errors: v.errors });
      warnings.push(...v.warnings.map((w) => ({ ...w })));
    }
    for (const w of b.manifest.analysis?.warnings ?? []) {
      warnings.push({ ...w, source: 'litor', limit: `${b.manifest.analysis!.tool} ${b.manifest.analysis!.version} 분석 결과를 옮겼어요. LEFA가 다시 계산하지 않았어요.` });
    }
    if (b.permissions.publish_requested) warnings.push({ code: 'publish_not_automatic', message: 'LEFA에서는 Litor가 바로 공개하지 않아요. Studio에서 설명서를 붙이고 검토를 요청해 주세요.' });

    // 6. Renders: into the gallery only for a brand-new private draft; otherwise kept for the creator to pick.
    if (newCreation) {
      for (const [i, r] of renders.entries()) {
        await tx.query('INSERT INTO creation_media (creation_id, asset_id, sort_order, alt_text) VALUES ($1, $2, $3, $4)', [creationId, r.id, i, 'Litor 렌더']);
      }
    } else if (renders.length) {
      warnings.push({ code: 'renders_pending', message: `렌더 ${renders.length}장은 공개 갤러리에 자동으로 넣지 않았어요. Studio에서 골라 추가해 주세요.` });
    }

    // 7. Revision history stays private until the creator chooses to publish a build log from it.
    if (delta) {
      const bytes = await store.get(delta.storage_key);
      let records: Array<{ revision?: number; note?: string; stats?: Record<string, number> }> = [];
      try { const raw = JSON.parse(bytes.toString('utf8')); records = Array.isArray(raw) ? raw : raw.records ?? []; } catch { /* stored as-is, summarised as empty */ }
      const sum = (k: string) => records.reduce((s, r) => s + (Number(r.stats?.[k]) || 0), 0);
      await tx.query(
        'INSERT INTO revision_deltas (creation_id, asset_id, revisions, base_hash, delta_hash, summary) VALUES ($1, $2, $3, $4, $5, $6)',
        [creationId, delta.id, records.length, null, createHash('sha256').update(bytes).digest('hex'),
         JSON.stringify({ added: sum('added'), removed: sum('removed'), moved: sum('moved'), painted: sum('painted'), restepped: sum('restepped'), notes: records.map((r) => r.note).filter(Boolean).slice(0, 20) })]);
    }
    return { creationId: creationId!, releaseId: rel.id as string, warnings };
  };

  app.post('/integrations/litor/publish-jobs', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req, reply) => {
    const conn = viaLitor(req);
    const actor = requireUser(req);
    const parsed = PublishBody.safeParse(req.body);
    const fail = async (code: string, message: string, detail: unknown) => {
      // The failed attempt is recorded on its own; nothing it touched survives (one transaction above).
      const job = await db.asService(async (tx) => (await tx.query(
        `INSERT INTO litor_publish_jobs (user_id, connection_id, project_ref, schema_version, manifest, status, error_code, error_detail)
         VALUES ($1, $2, $3, $4, $5, 'failed', $6, $7) RETURNING *`,
        [actor.userId, conn.connectionId, String((req.body as { local_project_ref?: unknown })?.local_project_ref ?? 'unknown').slice(0, 200),
         String((req.body as { schema_version?: unknown })?.schema_version ?? 'unknown').slice(0, 20), JSON.stringify(req.body ?? {}), code, JSON.stringify({ message, detail })])).rows[0]);
      await auditDetached(db, { actorId: actor.userId, action: 'litor.publish_failed', objectType: 'litor_publish_job', objectId: job.id, metadata: { code } });
      return reply.status(422).send({ job: mapJob(job), error: { code, message, details: detail } });
    };
    if (!parsed.success) return fail('manifest_invalid', 'manifest 형식이 맞지 않아요.', z.flattenError(parsed.error).fieldErrors);
    const b = parsed.data;
    try {
      const result = await db.asActor(actor, (tx) => publish(tx, actor.userId, b));
      await db.asService((tx) => refreshReadiness(ctx, tx, result.releaseId));
      const job = await db.asActor(actor, async (tx) => {
        const { rows } = await tx.query(
          `INSERT INTO litor_publish_jobs (user_id, connection_id, project_ref, schema_version, manifest, status, creation_id, release_id, warnings)
           VALUES ($1, $2, $3, $4, $5, 'draft_created', $6, $7, $8) RETURNING *`,
          [actor.userId, conn.connectionId, b.local_project_ref, b.schema_version, JSON.stringify(b), result.creationId, result.releaseId, JSON.stringify(result.warnings)]);
        await tx.query('UPDATE revision_deltas SET job_id = $2 WHERE creation_id = $1 AND job_id IS NULL', [result.creationId, rows[0].id]);
        await audit(tx, { actorId: actor.userId, action: 'litor.draft_created', objectType: 'litor_publish_job', objectId: rows[0].id, metadata: { releaseId: result.releaseId, warnings: result.warnings.length } });
        return rows[0];
      });
      return reply.status(201).send({ job: mapJob(job), studioUrl: `/studio/${result.creationId}/releases/${result.releaseId}` });
    } catch (err) {
      if (err instanceof PublishRejected) return fail(err.code, err.message, err.detail);
      if (err instanceof HttpError && err.status < 500) return fail(err.code, err.message, err.details ?? null);
      throw err;
    }
  });

  app.get('/integrations/litor/publish-jobs', async (req) => {
    const actor = requireUser(req);
    return db.asActor(actor, async (tx) => ({ items: (await tx.query('SELECT * FROM litor_publish_jobs WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100', [actor.userId])).rows.map(mapJob) }));
  });

  app.get('/integrations/litor/publish-jobs/:id', async (req) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    return db.asActor(actor, async (tx) => {
      const j = (await tx.query('SELECT * FROM litor_publish_jobs WHERE id = $1', [id])).rows[0];
      if (!j) throw notFound();
      let diff = null;
      if (j.release_id) {
        const prev = (await tx.query(
          `SELECT p.id FROM creation_releases p JOIN creation_releases r ON r.creation_id = p.creation_id
            WHERE r.id = $1 AND p.id <> r.id AND p.status IN ('published', 'paused') ORDER BY p.created_at DESC LIMIT 1`, [j.release_id])).rows[0];
        if (prev) diff = await db.asService((s) => computeDiff(s, prev.id, j.release_id));
      }
      return { job: mapJob(j), diff };
    });
  });

  /** Rollback = throw the draft away. Earlier releases were never touched, so nothing else changes. */
  app.post('/integrations/litor/publish-jobs/:id/discard', async (req) => {
    if (req.integration) throw new HttpError(403, 'forbidden', '초안 삭제는 LEFA Studio에서 해 주세요.');
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    return db.asActor(actor, async (tx) => {
      const j = (await tx.query("SELECT * FROM litor_publish_jobs WHERE id = $1 AND status = 'draft_created'", [id])).rows[0];
      if (!j) throw notFound();
      if (j.release_id) {
        const { rowCount } = await tx.query("DELETE FROM creation_releases WHERE id = $1 AND status = 'draft'", [j.release_id]);
        if (!rowCount) throw new HttpError(409, 'not_draft', '이미 검토를 요청한 릴리즈는 버릴 수 없어요.');
      }
      const { rows } = await tx.query("UPDATE litor_publish_jobs SET status = 'discarded' WHERE id = $1 RETURNING *", [id]);
      await audit(tx, { actorId: actor.userId, action: 'litor.draft_discarded', objectType: 'litor_publish_job', objectId: id });
      return { job: mapJob(rows[0]) };
    });
  });

  // ------------------------------------------------------------- revision history → build log (opt-in)
  app.get('/creations/:id/revision-deltas', async (req) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    return db.asActor(actor, async (tx) => ({
      items: (await tx.query('SELECT * FROM revision_deltas WHERE creation_id = $1 ORDER BY created_at DESC', [id])).rows
        .map((r) => ({ id: r.id, revisions: r.revisions, summary: r.summary, publishedBuildLogId: r.published_build_log_id, createdAt: r.created_at })),
    }));
  });

  app.post('/revision-deltas/:id/publish', async (req, reply) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    const b = parse(BuildLogBody, req.body);
    const entry = await db.asActor(actor, async (tx) => {
      const r = (await tx.query('SELECT * FROM revision_deltas WHERE id = $1', [id])).rows[0];
      if (!r) throw notFound();
      if (r.published_build_log_id) throw new HttpError(409, 'already_published', '이미 제작일지로 올린 기록이에요.');
      const s = r.summary as Record<string, number>;
      const facts = `Litor 기록 ${r.revisions}개 · 추가 ${s.added ?? 0} · 제거 ${s.removed ?? 0} · 이동 ${s.moved ?? 0} · 색 변경 ${s.painted ?? 0}`;
      const { rows } = await tx.query('INSERT INTO build_log_entries (creation_id, title, body) VALUES ($1, $2, $3) RETURNING id',
        [r.creation_id, b.title, [b.body, facts].filter(Boolean).join('\n\n')]);
      await tx.query('UPDATE revision_deltas SET published_build_log_id = $2 WHERE id = $1', [id, rows[0].id]);
      await audit(tx, { actorId: actor.userId, action: 'litor.history_published', objectType: 'creation', objectId: r.creation_id, metadata: { deltaId: id } });
      return rows[0];
    });
    return reply.status(201).send({ buildLogId: entry.id });
  });
}

const mapConn = (c: Record<string, any>) => ({
  id: c.id, grants: c.grants, deviceLabel: c.device_label, tokenHint: c.token_hint, createdAt: c.created_at,
  expiresAt: c.expires_at, lastUsedAt: c.last_used_at ?? null, revokedAt: c.revoked_at ?? null,
});
