import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { type AppContext, isStaff, parse, requireRole, requireUser } from '../app.js';
import { audit } from '../audit.js';
import { locate, pageMap, stepRef } from '../builds/pages.js';
import type { Actor, Tx } from '../db.js';
import { HttpError, notFound } from '../errors.js';

import { findCreation, mediaUrl } from '../shared/common.js';
import { computeDiff, loadRelease, type Release } from '../builds/access.js';
import { mapReview } from '../builds/views.js';
import { assertNoContact, assertOwnImage } from '../shared/content.js';


const IdParam = z.object({ id: z.uuid() });
const CATEGORY = z.enum(['missing_part', 'instruction_error', 'unstable_build', 'hard_to_read', 'other']);
const IssueBody = z.object({
  page: z.number().int().min(1),
  category: CATEGORY,
  description: z.string().trim().min(10, '10자 이상 적어 주세요.').max(2000),
  mediaAssetId: z.uuid().nullable().default(null),
  visibility: z.enum(['private', 'public']).default('private'),
  /** "이 문제 때문에 더 진행할 수 없어요" — also flags the session as blocked. */
  blocking: z.boolean().default(false),
});
const IssuePatch = z.object({
  status: z.enum(['open', 'acknowledged', 'resolved', 'wont_fix']).optional(),
  response: z.string().trim().max(2000).optional(),
  visibility: z.enum(['private', 'public']).optional(),
});
const CommentBody = z.object({ comment: z.string().trim().min(1).max(2000) });
const EscalateBody = z.object({ note: z.string().trim().max(2000).default('') });
const StaffPatch = z.object({ hidden: z.boolean().optional(), status: IssuePatch.shape.status, note: z.string().trim().min(1).max(2000) });
const IssueQuery = z.object({ status: z.enum(['open', 'acknowledged', 'resolved', 'wont_fix', 'all']).default('all') });
const AdminQuery = z.object({ filter: z.enum(['escalated', 'open', 'hidden', 'all']).default('escalated') });
const FaqPut = z.object({ items: z.array(z.object({ question: z.string().trim().min(1).max(200), answer: z.string().trim().min(1).max(2000) })).max(50) });

// Instruction files are private assets of the creator, so their names are filled in on the service path.
const ISSUE_COLS = `i.*, r.version AS release_version, c.slug AS creation_slug, c.title AS creation_title, c.owner_id, pp.handle AS reporter_handle`;
const ISSUE_FROM = `build_issues i JOIN creation_releases r ON r.id = i.release_id JOIN creations c ON c.id = i.creation_id
  LEFT JOIN public_profiles pp ON pp.user_id = i.reporter_id`;

/** Reporter identity is only shown to the creator and staff — never in public summaries. */
function mapIssue(r: Record<string, any>, actor: Actor) {
  const role = isStaff(actor) ? 'staff' : r.reporter_id === actor.userId ? 'reporter' : r.owner_id === actor.userId ? 'creator' : 'public';
  return {
    id: r.id, category: r.category, description: r.description, page: Number(r.step_ref.slice(1)), filePage: r.page,
    file: { id: r.instruction_asset_id, filename: r.file_name ?? null },
    release: { id: r.release_id, version: r.release_version },
    creation: { id: r.creation_id, slug: r.creation_slug, title: r.creation_title },
    status: r.status, visibility: r.visibility, blocking: r.blocking, creatorResponse: r.creator_response,
    escalatedAt: r.escalated_at, hidden: r.hidden, createdAt: r.created_at, updatedAt: r.updated_at,
    photoUrl: role === 'public' ? null : mediaUrl(r.media_asset_id, 'large'),
    reporter: role === 'creator' || role === 'staff' ? { handle: r.reporter_handle } : null,
    viewerRole: role,
  };
}

export async function issueRoutes(app: FastifyInstance, { db }: AppContext) {
  const withFiles = async <T extends Record<string, any>>(rows: T[]) => {
    const names = new Map((await db.asService((s) => s.query(
      'SELECT i.id, a.original_filename FROM instruction_assets i JOIN assets a ON a.id = i.asset_id WHERE i.id = ANY($1)',
      [[...new Set(rows.map((r) => r.instruction_asset_id))]]))).rows.map((r) => [r.id, r.original_filename]));
    return rows.map((r) => ({ ...r, file_name: names.get(r.instruction_asset_id) }));
  };
  const loadIssue = async (tx: Tx, id: string) => {
    const r = (await tx.query(`SELECT ${ISSUE_COLS} FROM ${ISSUE_FROM} WHERE i.id = $1`, [id])).rows[0];
    if (!r) throw notFound();
    return (await withFiles([r]))[0]!;
  };


const party = async (tx: Tx, id: string) => (await tx.query('SELECT build_issue_party($1) AS ok', [id])).rows[0].ok as boolean;

async function events(tx: Tx, id: string) {
  const { rows } = await tx.query(
    `SELECT e.*, pp.handle AS actor_handle FROM build_issue_events e LEFT JOIN public_profiles pp ON pp.user_id = e.actor_id
      WHERE e.issue_id = $1 ORDER BY e.id`, [id]);
  return rows.map((e) => ({ id: Number(e.id), state: e.state, comment: e.comment, createdAt: e.created_at, actor: e.actor_handle ? { handle: e.actor_handle } : null }));
}

  // ------------------------------------------------------------- report from build mode (EXP-04)
  app.post('/build-sessions/:id/issues', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req, reply) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    const body = parse(IssueBody, req.body);
    if (body.visibility === 'public') assertNoContact(body.description);
    const issueId = await db.asActor(actor, async (tx) => {
      const s = (await tx.query('SELECT * FROM build_sessions WHERE id = $1', [id])).rows[0];
      if (!s) throw notFound();
      // Release / file / page are attached by the server from the pinned release, never trusted from the client.
      const { creation_id } = (await db.asService((x) => x.query('SELECT creation_id FROM creation_releases WHERE id = $1', [s.release_id]))).rows[0];
      const at = locate(await db.asService((x) => pageMap(x, s.release_id)), body.page);
      if (!at) throw new HttpError(422, 'page_out_of_range', '설명서에 없는 쪽입니다.');
      await assertOwnImage(tx, body.mediaAssetId, actor.userId, 'build_issue');
      const { rows } = await tx.query(
        `INSERT INTO build_issues (session_id, reporter_id, release_id, creation_id, instruction_asset_id, page, step_ref, category, description, media_asset_id, visibility, blocking)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id`,
        [id, actor.userId, s.release_id, creation_id, at.file.id, at.localPage, stepRef(body.page), body.category, body.description,
         body.mediaAssetId, body.visibility, body.blocking]);
      await tx.query('INSERT INTO build_issue_events (issue_id, actor_id, state, comment) VALUES ($1, $2, $3, $4)', [rows[0].id, actor.userId, 'open', '']);
      if (body.blocking) await tx.query('UPDATE build_sessions SET blocked = true WHERE id = $1', [id]);
      await audit(tx, { actorId: actor.userId, action: 'build_issue.created', objectType: 'build_issue', objectId: rows[0].id, metadata: { releaseId: s.release_id, page: body.page, category: body.category } });
      return rows[0].id as string;
    });
    const issue = await db.asActor(actor, (tx) => loadIssue(tx, issueId));
    return reply.status(201).send(mapIssue(issue, actor));
  });

  app.get('/build-issues/:id', async (req) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    return db.asActor(actor, async (tx) => {
      if (!(await party(tx, id))) throw notFound();
      return { issue: mapIssue(await loadIssue(tx, id), actor), events: await events(tx, id) };
    });
  });

  app.get('/me/build-issues', async (req) => {
    const actor = requireUser(req);
    return db.asActor(actor, async (tx) => {
      const { rows } = await tx.query(`SELECT ${ISSUE_COLS} FROM ${ISSUE_FROM} WHERE i.reporter_id = $1 ORDER BY i.created_at DESC LIMIT 100`, [actor.userId]);
      return { items: (await withFiles(rows)).map((r) => mapIssue(r, actor)) };
    });
  });

  /** Creator answers / changes status; reporter decides public visibility. The guard trigger enforces who may do what. */
  app.patch('/build-issues/:id', async (req) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    const body = parse(IssuePatch, req.body);
    return db.asActor(actor, async (tx) => {
      if (!(await party(tx, id))) throw notFound();
      const before = await loadIssue(tx, id);
      if (body.visibility === 'public') assertNoContact(before.description);
      await tx.query(
        `UPDATE build_issues SET status = coalesce($2, status), creator_response = coalesce($3, creator_response), visibility = coalesce($4, visibility)
          WHERE id = $1`, [id, body.status ?? null, body.response ?? null, body.visibility ?? null]);
      if (body.status && body.status !== before.status) {
        await tx.query('INSERT INTO build_issue_events (issue_id, actor_id, state, comment) VALUES ($1, $2, $3, $4)', [id, actor.userId, body.status, body.response ?? '']);
      } else if (body.response && body.response !== before.creator_response) {
        await tx.query('INSERT INTO build_issue_events (issue_id, actor_id, state, comment) VALUES ($1, $2, $3, $4)', [id, actor.userId, 'response', body.response]);
      }
      if (body.visibility && body.visibility !== before.visibility) {
        await tx.query('INSERT INTO build_issue_events (issue_id, actor_id, state, comment) VALUES ($1, $2, $3, $4)', [id, actor.userId, `visibility:${body.visibility}`, '']);
      }
      await audit(tx, { actorId: actor.userId, action: 'build_issue.updated', objectType: 'build_issue', objectId: id, metadata: { from: before.status, to: body.status ?? before.status, visibility: body.visibility } });
      return { issue: mapIssue(await loadIssue(tx, id), actor), events: await events(tx, id) };
    });
  });

  app.post('/build-issues/:id/comments', async (req, reply) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    const { comment } = parse(CommentBody, req.body);
    const out = await db.asActor(actor, async (tx) => {
      if (!(await party(tx, id))) throw notFound();
      await tx.query('INSERT INTO build_issue_events (issue_id, actor_id, state, comment) VALUES ($1, $2, $3, $4)', [id, actor.userId, 'comment', comment]);
      return { events: await events(tx, id) };
    });
    return reply.status(201).send(out);
  });

  /** Reporter or creator can ask the ops team to step in, once. */
  app.post('/build-issues/:id/escalate', async (req) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    const { note } = parse(EscalateBody, req.body);
    return db.asActor(actor, async (tx) => {
      if (!(await party(tx, id))) throw notFound();
      const { rowCount } = await tx.query('UPDATE build_issues SET escalated_at = now() WHERE id = $1 AND escalated_at IS NULL', [id]);
      if (!rowCount) throw new HttpError(409, 'already_escalated', '이미 운영팀에 전달된 신고예요.');
      await tx.query('INSERT INTO build_issue_events (issue_id, actor_id, state, comment) VALUES ($1, $2, $3, $4)', [id, actor.userId, 'escalated', note]);
      await audit(tx, { actorId: actor.userId, action: 'build_issue.escalated', objectType: 'build_issue', objectId: id });
      return { issue: mapIssue(await loadIssue(tx, id), actor), events: await events(tx, id) };
    });
  });

  // ------------------------------------------------------------- creator inbox / staff queue
  app.get('/studio/creations/:id/issues', async (req) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    const { status } = parse(IssueQuery, req.query);
    return db.asActor(actor, async (tx) => {
      const c = await findCreation(tx, id);
      if (!c || c.owner_id !== actor.userId) throw notFound();
      const { rows } = await tx.query(
        `SELECT ${ISSUE_COLS} FROM ${ISSUE_FROM} WHERE i.creation_id = $1 ${status === 'all' ? '' : 'AND i.status = $2'} ORDER BY (i.status IN ('open', 'acknowledged')) DESC, i.created_at DESC`,
        status === 'all' ? [id] : [id, status]);
      const counts = (await tx.query('SELECT status, count(*)::int AS n FROM build_issues WHERE creation_id = $1 GROUP BY status', [id])).rows;
      return { items: (await withFiles(rows)).map((r) => mapIssue(r, actor)), counts: Object.fromEntries(counts.map((r) => [r.status, r.n])) };
    });
  });

  app.get('/admin/build-issues', async (req) => {
    const actor = requireRole(req, 'moderator', 'admin');
    const { filter } = parse(AdminQuery, req.query);
    const where = { escalated: 'i.escalated_at IS NOT NULL', open: "i.status IN ('open', 'acknowledged')", hidden: 'i.hidden', all: 'true' }[filter];
    return db.asActor(actor, async (tx) => {
      const { rows } = await tx.query(`SELECT ${ISSUE_COLS} FROM ${ISSUE_FROM} WHERE ${where} ORDER BY i.escalated_at DESC NULLS LAST, i.created_at DESC LIMIT 200`);
      return { items: (await withFiles(rows)).map((r) => mapIssue(r, actor)) };
    });
  });

  app.patch('/admin/build-issues/:id', async (req) => {
    const actor = requireRole(req, 'moderator', 'admin');
    const { id } = parse(IdParam, req.params);
    const body = parse(StaffPatch, req.body);
    return db.asActor(actor, async (tx) => {
      const before = await loadIssue(tx, id);
      await tx.query('UPDATE build_issues SET hidden = coalesce($2, hidden), status = coalesce($3, status) WHERE id = $1', [id, body.hidden ?? null, body.status ?? null]);
      const state = body.hidden !== undefined && body.hidden !== before.hidden ? (body.hidden ? 'hidden' : 'unhidden') : body.status ?? 'staff_note';
      await tx.query('INSERT INTO build_issue_events (issue_id, actor_id, state, comment) VALUES ($1, $2, $3, $4)', [id, actor.userId, state, body.note]);
      await audit(tx, { actorId: actor.userId, action: 'build_issue.staff_action', objectType: 'build_issue', objectId: id, metadata: { state, note: body.note } });
      return { issue: mapIssue(await loadIssue(tx, id), actor), events: await events(tx, id) };
    });
  });

  // ------------------------------------------------------------- public: FAQ, solved reports, reviews (EXP-07, EXP-08)
  app.get('/creations/:id/issues/summary', async (req) => {
    const { id } = parse(IdParam, req.params);
    return db.asActor(req.actor, async (tx) => {
      if (!(await findCreation(tx, id))) throw notFound();
      // RLS returns only resolved reports the reporter allowed to be public (plus the viewer's own, filtered out here).
      const { rows } = await tx.query(
        `SELECT ${ISSUE_COLS} FROM ${ISSUE_FROM} WHERE i.creation_id = $1 AND i.visibility = 'public' AND i.status = 'resolved' AND NOT i.hidden
          ORDER BY i.updated_at DESC LIMIT 30`, [id]);
      return {
        resolved: rows.map((r) => ({
          id: r.id, category: r.category, page: Number(r.step_ref.slice(1)), version: r.release_version,
          description: r.description, creatorResponse: r.creator_response, resolvedAt: r.updated_at,
        })),
      };
    });
  });

  app.get('/creations/:id/faqs', async (req) => {
    const { id } = parse(IdParam, req.params);
    return db.asActor(req.actor, async (tx) => {
      if (!(await findCreation(tx, id))) throw notFound();
      const { rows } = await tx.query('SELECT * FROM creation_faqs WHERE creation_id = $1 ORDER BY sort_order', [id]);
      return { items: rows.map((f) => ({ id: f.id, question: f.question, answer: f.answer, updatedAt: f.updated_at })) };
    });
  });

  app.put('/creations/:id/faqs', async (req) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    const { items } = parse(FaqPut, req.body);
    return db.asActor(actor, async (tx) => {
      if (!(await tx.query('SELECT creation_writable($1) AS ok', [id])).rows[0].ok) throw notFound();
      for (const f of items) assertNoContact(`${f.question} ${f.answer}`);
      await tx.query('DELETE FROM creation_faqs WHERE creation_id = $1', [id]);
      for (const [i, f] of items.entries()) {
        await tx.query('INSERT INTO creation_faqs (creation_id, question, answer, sort_order) VALUES ($1, $2, $3, $4)', [id, f.question, f.answer, i]);
      }
      await audit(tx, { actorId: actor.userId, action: 'creation.faq_saved', objectType: 'creation', objectId: id, metadata: { items: items.length } });
      const { rows } = await tx.query('SELECT * FROM creation_faqs WHERE creation_id = $1 ORDER BY sort_order', [id]);
      return { items: rows.map((f) => ({ id: f.id, question: f.question, answer: f.answer, updatedAt: f.updated_at })) };
    });
  });

  app.get('/creations/:id/reviews', async (req) => {
    const { id } = parse(IdParam, req.params);
    return db.asActor(req.actor, async (tx) => {
      if (!(await findCreation(tx, id))) throw notFound();
      const { rows } = await tx.query(
        `SELECT v.*, r.version, pp.handle, pp.display_name FROM build_reviews v JOIN creation_releases r ON r.id = v.release_id
           JOIN public_profiles pp ON pp.user_id = v.user_id
          WHERE v.creation_id = $1 AND v.visibility = 'public' AND v.state = 'visible' ORDER BY v.created_at DESC LIMIT 60`, [id]);
      const avg = (k: 'accuracy' | 'difficulty') => (rows.length ? Math.round((rows.reduce((s, r) => s + r[k], 0) / rows.length) * 10) / 10 : null);
      return {
        summary: { count: rows.length, accuracy: avg('accuracy'), difficulty: avg('difficulty') },
        items: rows.map((r) => ({ ...mapReview(r), version: r.version, author: { handle: r.handle, displayName: r.display_name } })),
      };
    });
  });

  // ------------------------------------------------------------- release update history (EXP-05)
  app.get('/releases/:id/updates', async (req) => {
    const { id } = parse(IdParam, req.params);
    return db.asActor(req.actor, async (tx) => {
      const rel = await loadRelease(tx, id);
      const { rows } = await tx.query(
        `SELECT r.id, r.version, r.changelog, r.published_at, n.severity, n.reason
           FROM creation_releases r LEFT JOIN release_notifications n ON n.release_id = $1 AND n.superseding_release_id = r.id
          WHERE r.creation_id = $2 AND r.status = 'published' AND r.created_at > $3 ORDER BY r.created_at`, [id, rel.creation_id, rel.created_at]);
      return {
        release: { id, version: rel.version },
        newer: await Promise.all(rows.map(async (r) => ({
          releaseId: r.id, version: r.version, publishedAt: r.published_at, severity: r.severity ?? 'minor', reason: r.reason ?? r.changelog,
          diff: await db.asService((s) => computeDiff(s, id, r.id)),
        }))),
      };
    });
  });
}
