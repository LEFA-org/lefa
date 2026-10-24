import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { type AppContext, parse, requireRole } from '../app.js';
import { audit } from '../audit.js';
import type { Actor, Tx } from '../db.js';
import { badRequest, notFound } from '../errors.js';
import { refreshReadiness } from '../builds/readiness.js';
import { computeDiff } from './builds.js';
import { mapCreation } from './common.js';
import { CASE_STATUS_LABEL, camel } from './reports.js';
import { mapRights } from './rights.js';

const QueueQuery = z.object({
  type: z.enum(['rights', 'cases', 'releases']).default('cases'),
  status: z.string().max(40).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
const RightsReview = z.object({
  reviewState: z.enum(['approved', 'rejected', 'needs_info', 'revoked']),
  note: z.string().trim().min(1, '검토 의견을 남겨 주세요.').max(2000),
});
const CaseUpdate = z.object({
  status: z.enum(['in_review', 'temporary_action', 'awaiting_response', 'resolved_restored', 'resolved_removed', 'dismissed']).optional(),
  note: z.string().trim().max(4000).optional(),
  escalatedTo: z.enum(['ops_lead', 'legal', 'product']).nullable().optional(),
});
const ReleaseReview = z.object({
  status: z.enum(['draft', 'published', 'paused', 'removed']),
  note: z.string().trim().min(1).max(2000),
});
const IdParam = z.object({ id: z.uuid() });
const AuditQuery = z.object({
  objectType: z.string().max(40).optional(),
  objectId: z.uuid().optional(),
  actorId: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

const OPEN_STATES = {
  rights: ['submitted', 'needs_info'],
  cases: ['open', 'in_review', 'temporary_action', 'awaiting_response'],
  releases: ['in_review'],
};

/**
 * Applies the content-side effect of a moderation decision on the reported object, as the moderator,
 * through the same guarded paths (RLS + transition triggers) as any other write.
 */
async function applyCaseEffect(tx: Tx, actor: Actor, c: Record<string, any>, status: string) {
  if (!c.object_id) return null;
  const effects: Record<string, Record<string, [string, string, string[]]>> = {
    // status → [table, set clause, only-if current states]
    creation: {
      temporary_action: ['creations', "lifecycle_status = 'restricted'", ['active']],
      resolved_removed: ['creations', "lifecycle_status = 'removed'", ['draft', 'active', 'restricted']],
      resolved_restored: ['creations', "lifecycle_status = 'active'", ['restricted']],
    },
    release: {
      temporary_action: ['creation_releases', "status = 'paused'", ['published']],
      resolved_removed: ['creation_releases', "status = 'removed'", ['draft', 'in_review', 'published', 'paused']],
      resolved_restored: ['creation_releases', "status = 'published'", ['paused']],
    },
    comment: {
      temporary_action: ['comments', "state = 'held'", ['visible', 'hidden']],
      resolved_removed: ['comments', "state = 'removed'", ['visible', 'hidden', 'held']],
      resolved_restored: ['comments', "state = 'visible'", ['held']],
    },
    build_review: {
      temporary_action: ['build_reviews', "state = 'held'", ['visible']],
      resolved_removed: ['build_reviews', "state = 'removed'", ['visible', 'held']],
      resolved_restored: ['build_reviews', "state = 'visible'", ['held']],
    },
    asset: {
      temporary_action: ['assets', "visibility = 'private'", ['ready']],
      resolved_removed: ['assets', "visibility = 'private', status = 'rejected', reject_reason = 'moderation_removed'", ['ready', 'pending_upload']],
    },
  };
  if (c.object_type === 'build_log' && status === 'resolved_removed') {
    const { rowCount } = await tx.query('DELETE FROM build_log_entries WHERE id = $1', [c.object_id]);
    if (rowCount) {
      await audit(tx, { actorId: actor.userId, action: 'moderation.resolved_removed', objectType: 'build_log', objectId: c.object_id, metadata: { caseId: c.id, caseNumber: c.case_number } });
    }
    return rowCount ? 'deleted' : null;
  }
  if (c.object_type === 'build_issue' && ['temporary_action', 'resolved_removed', 'resolved_restored'].includes(status)) {
    const hide = status !== 'resolved_restored';
    const { rowCount } = await tx.query('UPDATE build_issues SET hidden = $2 WHERE id = $1 AND hidden <> $2', [c.object_id, hide]);
    if (rowCount) {
      await tx.query('INSERT INTO build_issue_events (issue_id, actor_id, state, comment) VALUES ($1, $2, $3, $4)',
        [c.object_id, actor.userId, hide ? 'hidden' : 'unhidden', `신고 ${c.case_number}`]);
      await audit(tx, { actorId: actor.userId, action: `moderation.${status}`, objectType: 'build_issue', objectId: c.object_id, metadata: { caseId: c.id, caseNumber: c.case_number } });
    }
    return rowCount ? `hidden = ${hide}` : null;
  }
  const e = effects[c.object_type]?.[status];
  if (!e) return null;
  const [table, set, from] = e;
  const stateCol = table === 'creations' ? 'lifecycle_status' : table === 'comments' || table === 'build_reviews' ? 'state' : 'status';
  const { rowCount } = await tx.query(`UPDATE ${table} SET ${set} WHERE id = $1 AND ${stateCol} = ANY($2)`, [c.object_id, from]);
  if (rowCount) {
    await audit(tx, {
      actorId: actor.userId, action: `moderation.${status}`, objectType: c.object_type, objectId: c.object_id,
      metadata: { caseId: c.id, caseNumber: c.case_number },
    });
  }
  return rowCount ? set : null;
}

export async function adminRoutes(app: FastifyInstance, ctx: AppContext) {
  const { db } = ctx;
  app.addHook('onRequest', async (req) => {
    if (req.url.startsWith('/api/v1/admin')) requireRole(req, 'moderator', 'admin');
  });

  app.get('/admin/reviews', async (req) => {
    const actor = requireRole(req, 'moderator', 'admin');
    const q = parse(QueueQuery, req.query);
    const KNOWN = {
      rights: ['draft', 'submitted', 'needs_info', 'approved', 'rejected', 'revoked'],
      cases: ['open', 'in_review', 'temporary_action', 'awaiting_response', 'resolved_restored', 'resolved_removed', 'dismissed'],
      releases: ['draft', 'in_review', 'published', 'paused', 'removed'],
    };
    if (q.status && !KNOWN[q.type].includes(q.status)) throw badRequest(`알 수 없는 상태값입니다: ${q.status}`);
    const states = q.status ? [q.status] : OPEN_STATES[q.type];
    return db.asActor(actor, async (tx) => {
      if (q.type === 'rights') {
        const { rows } = await tx.query(
          `SELECT r.*, c.title AS creation_title, c.slug AS creation_slug, pp.handle AS owner_handle
             FROM rights_records r JOIN creations c ON c.id = r.creation_id JOIN public_profiles pp ON pp.user_id = c.owner_id
            WHERE r.review_state = ANY($1) ORDER BY r.updated_at ASC LIMIT $2`,
          [states, q.limit],
        );
        return { type: q.type, items: rows.map((r) => ({ ...mapRights(r), creation: { title: r.creation_title, slug: r.creation_slug, ownerHandle: r.owner_handle } })) };
      }
      if (q.type === 'releases') {
        const { rows } = await tx.query(
          `SELECT r.*, c.title AS creation_title, c.slug AS creation_slug, pp.handle AS owner_handle
             FROM creation_releases r JOIN creations c ON c.id = r.creation_id JOIN public_profiles pp ON pp.user_id = c.owner_id
            WHERE r.status = ANY($1) ORDER BY r.updated_at ASC LIMIT $2`,
          [states, q.limit],
        );
        return { type: q.type, items: rows.map((r) => ({ ...camel(r), creation: { title: r.creation_title, slug: r.creation_slug, ownerHandle: r.owner_handle } })) };
      }
      const { rows } = await tx.query(
        `SELECT id, case_number, object_type, object_id, object_url, reason, priority, status, escalated_to,
                reviewer_id, created_at, updated_at, respondent_submitted_at
           FROM moderation_cases WHERE status = ANY($1)
          ORDER BY (priority = 'high') DESC, created_at ASC LIMIT $2`,
        [states, q.limit],
      );
      return { type: q.type, items: rows.map((r) => ({ ...camel(r), statusLabel: CASE_STATUS_LABEL[r.status] })) };
    });
  });

  app.get('/admin/reviews/cases/:id', async (req) => {
    const actor = requireRole(req, 'moderator', 'admin');
    const { id } = parse(IdParam, req.params);
    return db.asActor(actor, async (tx) => {
      const c = (await tx.query('SELECT * FROM moderation_cases WHERE id = $1', [id])).rows[0];
      if (!c) throw notFound();
      let target: unknown = null;
      if (c.object_type === 'creation' && c.object_id) {
        const t = (await tx.query(
          `SELECT c.*, pp.handle AS owner_handle, pp.display_name AS owner_display_name
             FROM creations c JOIN public_profiles pp ON pp.user_id = c.owner_id WHERE c.id = $1`, [c.object_id])).rows[0];
        target = t ? mapCreation(t) : null;
      } else if (c.object_type === 'comment' && c.object_id) {
        const t = (await tx.query(
          `SELECT cm.id, cm.body, cm.state, cm.created_at, pp.handle AS author_handle, cr.slug AS creation_slug, cr.title AS creation_title
             FROM comments cm JOIN public_profiles pp ON pp.user_id = cm.author_id JOIN creations cr ON cr.id = cm.creation_id
            WHERE cm.id = $1`, [c.object_id])).rows[0];
        target = t ? { kind: 'comment', ...camel(t) } : null;
      }
      const history = (await tx.query(
        `SELECT e.id, e.action, e.metadata, e.created_at, e.actor_id, pp.handle AS actor_handle
           FROM audit_events e LEFT JOIN public_profiles pp ON pp.user_id = e.actor_id
          WHERE (e.object_type = 'moderation_case' AND e.object_id = $1) OR (e.metadata ->> 'caseId') = $1::text
          ORDER BY e.created_at ASC, e.id ASC`,
        [id],
      )).rows.map(camel);
      const { tracking_code_hash: _omit, ...rest } = c;
      return { case: { ...camel(rest), statusLabel: CASE_STATUS_LABEL[c.status] }, target, history };
    });
  });

  app.patch('/admin/reviews/cases/:id', async (req) => {
    const actor = requireRole(req, 'moderator', 'admin');
    const { id } = parse(IdParam, req.params);
    const body = parse(CaseUpdate, req.body);
    return db.asActor(actor, async (tx) => {
      const before = (await tx.query('SELECT * FROM moderation_cases WHERE id = $1', [id])).rows[0];
      if (!before) throw notFound();
      const { rows } = await tx.query(
        `UPDATE moderation_cases SET status = coalesce($2, status),
                decision_note = coalesce($3, decision_note),
                escalated_to = CASE WHEN $4::boolean THEN $5 ELSE escalated_to END,
                reviewer_id = $6
          WHERE id = $1 RETURNING *`,
        [id, body.status ?? null, body.note ?? null, body.escalatedTo !== undefined, body.escalatedTo ?? null, actor.userId],
      );
      const effect = body.status && body.status !== before.status ? await applyCaseEffect(tx, actor, before, body.status) : null;
      await audit(tx, {
        actorId: actor.userId, action: 'case.updated', objectType: 'moderation_case', objectId: id,
        metadata: { from: before.status, to: rows[0].status, note: body.note ?? null, escalatedTo: body.escalatedTo, effect },
      });
      const { tracking_code_hash: _omit, ...rest } = rows[0];
      return { ...camel(rest), statusLabel: CASE_STATUS_LABEL[rows[0].status] };
    });
  });

  app.patch('/admin/reviews/rights/:id', async (req) => {
    const actor = requireRole(req, 'moderator', 'admin');
    const { id } = parse(IdParam, req.params);
    const body = parse(RightsReview, req.body);
    return db.asActor(actor, async (tx) => {
      const before = (await tx.query('SELECT review_state FROM rights_records WHERE id = $1', [id])).rows[0];
      if (!before) throw notFound();
      const { rows } = await tx.query(
        'UPDATE rights_records SET review_state = $2, review_note = $3 WHERE id = $1 RETURNING *',
        [id, body.reviewState, body.note],
      );
      await audit(tx, {
        actorId: actor.userId, action: 'rights.reviewed', objectType: 'rights_record', objectId: id,
        metadata: { from: before.review_state, to: body.reviewState, note: body.note },
      });
      return mapRights(rows[0]);
    });
  });

  app.patch('/admin/reviews/releases/:id', async (req) => {
    const actor = requireRole(req, 'moderator', 'admin');
    const { id } = parse(IdParam, req.params);
    const body = parse(ReleaseReview, req.body);
    // Refresh system checks (rights may have been approved since submission) before deciding.
    if (body.status === 'published') await db.asService((tx) => refreshReadiness(ctx, tx, id));
    return db.asActor(actor, async (tx) => {
      const before = (await tx.query('SELECT status, creation_id, created_at FROM creation_releases WHERE id = $1', [id])).rows[0];
      if (!before) throw notFound();
      // Atomic publish (S2 §7): requirements are re-checked by trigger inside this same transaction;
      // if anything is missing the status does not change and no diff is stored.
      const { rows } = await tx.query('UPDATE creation_releases SET status = $2 WHERE id = $1 RETURNING *', [id, body.status]);
      if (body.status === 'published' && before.status !== 'published') {
        const prev = (await tx.query(
          `SELECT id FROM creation_releases WHERE creation_id = $1 AND id <> $2 AND status IN ('published', 'paused')
            AND created_at < $3 ORDER BY created_at DESC LIMIT 1`, [before.creation_id, id, before.created_at])).rows[0];
        if (prev) {
          await tx.query('INSERT INTO release_diffs (old_release_id, new_release_id, diff_summary) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
            [prev.id, id, JSON.stringify(await computeDiff(tx, prev.id, id))]);
        }
      }
      await audit(tx, {
        actorId: actor.userId, action: 'release.reviewed', objectType: 'release', objectId: id,
        metadata: { from: before.status, to: body.status, note: body.note },
      });
      return camel(rows[0]);
    });
  });

  app.get('/admin/audit', async (req) => {
    const actor = requireRole(req, 'moderator', 'admin');
    const q = parse(AuditQuery, req.query);
    return db.asActor(actor, async (tx) => {
      const where: string[] = [];
      const params: unknown[] = [q.limit];
      if (q.objectType) { params.push(q.objectType); where.push(`e.object_type = $${params.length}`); }
      if (q.objectId) { params.push(q.objectId); where.push(`e.object_id = $${params.length}`); }
      if (q.actorId) { params.push(q.actorId); where.push(`e.actor_id = $${params.length}`); }
      const { rows } = await tx.query(
        `SELECT e.*, pp.handle AS actor_handle FROM audit_events e LEFT JOIN public_profiles pp ON pp.user_id = e.actor_id
          ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY e.id DESC LIMIT $1`,
        params,
      );
      return { items: rows.map(camel) };
    });
  });
}
