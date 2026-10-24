import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { type AppContext, parse, requireUser } from '../app.js';
import { audit } from '../audit.js';
import { type PageMap, pageMap, stepRef } from '../builds/pages.js';
import type { Actor, Tx } from '../db.js';
import { HttpError, notFound } from '../errors.js';
import { computeDiff, loadRelease, permissions } from './builds.js';
import { EMAIL, PHONE } from './community.js';
import { mediaUrl } from './common.js';
import { stepGraphStatus } from './insights.js';

const IdParam = z.object({ id: z.uuid() });
const NoteParam = z.object({ id: z.uuid(), noteId: z.uuid() });
const StartBody = z.object({ releaseId: z.uuid(), planId: z.uuid().optional() });
const ListQuery = z.object({ status: z.enum(['open', 'completed', 'all']).default('open') });
const StepRef = z.string().regex(/^p[1-9][0-9]{0,4}$/);
const ProgressBody = z.object({
  /** The revision the client last saw; a stale one never moves the position (cross-device conflict). */
  revision: z.number().int().min(0),
  page: z.number().int().min(1).optional(),
  check: z.array(StepRef).max(500).default([]),
  uncheck: z.array(StepRef).max(500).default([]),
});
const SessionPatch = z.object({ status: z.enum(['paused', 'in_progress']).optional(), blocked: z.boolean().optional() });
const NoteBody = z.object({ page: z.number().int().min(1), kind: z.enum(['note', 'bookmark']).default('note'), content: z.string().trim().max(1000).default('') });
const NoteEdit = z.object({ content: z.string().trim().min(1).max(1000) });
const UpgradeBody = z.object({ releaseId: z.uuid() });
const ReviewBody = z.object({
  accuracy: z.number().int().min(1).max(5),
  difficulty: z.number().int().min(1).max(5),
  buildMinutes: z.number().int().min(1).max(100000).nullable().default(null),
  comment: z.string().trim().max(2000).default(''),
  mediaAssetId: z.uuid().nullable().default(null),
  visibility: z.enum(['public', 'private']).default('public'),
  tagCreator: z.boolean().default(true),
});
const ReviewEdit = z.object({ comment: z.string().trim().max(2000).optional(), visibility: z.enum(['public', 'private']).optional() });

/** Public text never carries phone numbers or e-mail addresses (same guard as comments). */
export function assertNoContact(text: string) {
  if (PHONE.test(text) || EMAIL.test(text)) {
    throw new HttpError(422, 'personal_info', '전화번호나 이메일 같은 연락처는 공개 글에 쓸 수 없어요.');
  }
}

export async function assertOwnImage(tx: Tx, assetId: string | null, userId: string, purpose: string) {
  if (!assetId) return;
  const ok = (await tx.query("SELECT 1 FROM assets WHERE id = $1 AND owner_id = $2 AND purpose = $3 AND status = 'ready'", [assetId, userId, purpose])).rows[0];
  if (!ok) throw new HttpError(422, 'invalid_asset', '이 용도로 올린 내 사진이 아닙니다.');
}

export function mapSession(r: Record<string, any>) {
  return {
    id: r.id, status: r.status, blocked: r.blocked, lastPage: r.last_page, revision: r.revision, planId: r.plan_id,
    supersededBy: r.superseded_by, startedAt: r.started_at, updatedAt: r.updated_at, completedAt: r.completed_at,
  };
}

export const mapReview = (r: Record<string, any>) => ({
  id: r.id, accuracy: r.accuracy, difficulty: r.difficulty, buildMinutes: r.build_minutes, comment: r.comment,
  visibility: r.visibility, tagCreator: r.tag_creator, state: r.state, createdAt: r.created_at, updatedAt: r.updated_at,
  photoUrl: mediaUrl(r.media_asset_id, 'large'), photoThumbUrl: mediaUrl(r.media_asset_id, 'thumb'),
});

/** Release facts via the service path: a session outlives the release's public visibility. */
async function releaseMeta(db: AppContext['db'], releaseId: string) {
  return db.asService(async (s) => (await s.query(
    `SELECT r.id, r.version, r.status, r.created_at, r.creation_id, c.slug, c.title, c.owner_id, pp.handle AS owner_handle
       FROM creation_releases r JOIN creations c ON c.id = r.creation_id JOIN public_profiles pp ON pp.user_id = c.owner_id
      WHERE r.id = $1`, [releaseId])).rows[0]);
}

const RELEASE_GONE: Record<string, string> = {
  paused: '창작자나 운영자가 이 버전의 배포를 잠시 멈췄어요. 진행 기록과 메모는 그대로 남아 있어요.',
  removed: '이 버전은 운영 정책에 따라 내려졌어요. 진행 기록과 메모는 그대로 남아 있어요.',
};

async function stepGraphFor(tx: Tx, actor: Actor, releaseId: string) {
  const g = await stepGraphStatus(tx, releaseId, false);
  if (g?.state !== 'valid') return null;
  const rel = await loadRelease(tx, releaseId).catch(() => null);
  if (!rel || !(await permissions(tx, actor, rel)).model) return null;
  return { stepCount: g.stepCount, url: `/api/v1/releases/${releaseId}/step-graph` };
}

/** Whether the viewer may open the instruction files of this release right now (rights / status / visibility). */
async function instructionAccess(tx: Tx, actor: Actor, releaseId: string, status: string) {
  try {
    const rel = await loadRelease(tx, releaseId);
    const perm = await permissions(tx, actor, rel);
    if (perm.instructions) return { ok: true as const, reason: null };
    if (perm.paid && !perm.entitled) return { ok: false as const, reason: '이 설명서를 볼 수 있는 이용권이 없어요(환불 등으로 종료).' };
    return { ok: false as const, reason: '설명서 배포 권리가 확인되지 않아 지금은 볼 수 없어요.' };
  } catch {
    return { ok: false as const, reason: RELEASE_GONE[status] ?? '이 설명서를 지금은 볼 수 없어요.' };
  }
}

export async function sessionRoutes(app: FastifyInstance, { db }: AppContext) {
  const own = async (tx: Tx, id: string, lock = false) => {
    const s = (await tx.query(`SELECT * FROM build_sessions WHERE id = $1${lock ? ' FOR UPDATE' : ''}`, [id])).rows[0];
    if (!s) throw notFound();
    return s;
  };
  const progressOf = async (tx: Tx, id: string) =>
    (await tx.query('SELECT step_ref FROM build_progress WHERE session_id = $1', [id])).rows.map((r) => r.step_ref as string)
      .sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
  // Instruction files are frozen once a release is published, so a release's page map never changes.
  const mapsCache = new Map<string, PageMap>();
  const mapFor = async (releaseId: string) => {
    if (!mapsCache.has(releaseId)) mapsCache.set(releaseId, await db.asService((s) => pageMap(s, releaseId)));
    return mapsCache.get(releaseId)!;
  };

  // ------------------------------------------------------------- start / resume (EXP-01)
  app.post('/build-sessions', async (req, reply) => {
    const actor = requireUser(req);
    const body = parse(StartBody, req.body);
    const result = await db.asActor(actor, async (tx) => {
      const rel = await loadRelease(tx, body.releaseId);
      if (rel.status !== 'published') throw new HttpError(422, 'release_not_published', '공개된 버전으로만 조립을 시작할 수 있어요.');
      const perm = await permissions(tx, actor, rel);
      if (!perm.instructions) {
        throw perm.paid && !perm.entitled
          ? new HttpError(402, 'purchase_required', '유료 설명서는 구매한 뒤 조립 모드로 열 수 있어요.')
          : new HttpError(403, 'distribution_not_permitted', '이 설명서는 배포 권리가 확인되지 않아 조립 모드로 열 수 없어요.');
      }
      // Policy: one open session per release — starting again resumes it.
      const open = (await tx.query(
        "SELECT * FROM build_sessions WHERE user_id = $1 AND release_id = $2 AND status <> 'completed' AND superseded_by IS NULL",
        [actor.userId, rel.id])).rows[0];
      if (open) return { created: false, session: open };
      if (body.planId) {
        const plan = (await tx.query('SELECT release_id FROM procurement_plans WHERE id = $1', [body.planId])).rows[0];
        if (!plan || plan.release_id !== rel.id) throw new HttpError(422, 'plan_mismatch', '같은 버전의 구매 계획만 연결할 수 있어요.');
      }
      const { rows } = await tx.query('INSERT INTO build_sessions (user_id, release_id, plan_id) VALUES ($1, $2, $3) RETURNING *',
        [actor.userId, rel.id, body.planId ?? null]);
      await audit(tx, { actorId: actor.userId, action: 'build.started', objectType: 'build_session', objectId: rows[0].id, metadata: { releaseId: rel.id } });
      return { created: true, session: rows[0] };
    });
    return reply.status(result.created ? 201 : 200).send({ session: mapSession(result.session), resumed: !result.created });
  });

  app.get('/build-sessions', async (req) => {
    const actor = requireUser(req);
    const { status } = parse(ListQuery, req.query);
    const rows = await db.asActor(actor, async (tx) => (await tx.query(
      `SELECT s.*, (SELECT count(*)::int FROM build_progress p WHERE p.session_id = s.id) AS done,
              EXISTS (SELECT 1 FROM build_reviews v WHERE v.session_id = s.id) AS reviewed
         FROM build_sessions s WHERE s.user_id = $1
          ${status === 'open' ? "AND s.status <> 'completed' AND s.superseded_by IS NULL" : status === 'completed' ? "AND s.status = 'completed'" : ''}
        ORDER BY s.updated_at DESC LIMIT 100`, [actor.userId])).rows);
    const meta = new Map((await db.asService((s) => s.query(
      `SELECT r.id, r.version, r.status, r.created_at, r.creation_id, c.slug, c.title, c.cover_asset_id,
              (SELECT n.superseding_release_id FROM release_notifications n JOIN creation_releases nr ON nr.id = n.superseding_release_id
                WHERE n.release_id = r.id AND nr.status = 'published' ORDER BY nr.created_at DESC LIMIT 1) AS newer
         FROM creation_releases r JOIN creations c ON c.id = r.creation_id WHERE r.id = ANY($1)`,
      [[...new Set(rows.map((r) => r.release_id))]]))).rows.map((r) => [r.id, r]));
    const items = [];
    for (const s of rows) {
      const m = meta.get(s.release_id);
      const total = (await mapFor(s.release_id)).total;
      items.push({
        ...mapSession(s), reviewed: s.reviewed,
        progress: { done: s.done, total, percent: total ? Math.round((s.done / total) * 100) : 0 },
        release: { id: m.id, version: m.version, status: m.status, hasNewer: !!m.newer },
        creation: { id: m.creation_id, slug: m.slug, title: m.title, coverThumbUrl: mediaUrl(m.cover_asset_id, 'thumb') },
      });
    }
    return { items };
  });

  app.get('/build-sessions/:id', async (req) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    const s = await db.asActor(actor, (tx) => own(tx, id));
    const rel = await releaseMeta(db, s.release_id);
    const map = await mapFor(s.release_id);
    return db.asActor(actor, async (tx) => {
      const access = await instructionAccess(tx, actor, s.release_id, rel.status);
      const notes = (await tx.query('SELECT * FROM build_notes WHERE session_id = $1 ORDER BY step_ref, created_at', [id])).rows
        .map((n) => ({ id: n.id, page: Number(n.step_ref.slice(1)), kind: n.kind, content: n.content, updatedAt: n.updated_at }));
      const issues = (await tx.query('SELECT id, page, step_ref, category, status, created_at, creator_response FROM build_issues WHERE session_id = $1 ORDER BY created_at DESC', [id])).rows
        .map((i) => ({ id: i.id, page: Number(i.step_ref.slice(1)), category: i.category, status: i.status, createdAt: i.created_at, answered: !!i.creator_response }));
      const review = (await tx.query('SELECT * FROM build_reviews WHERE session_id = $1', [id])).rows[0];
      const updates = (await tx.query(
        `SELECT n.superseding_release_id, n.reason, n.severity, nr.version, nr.published_at
           FROM release_notifications n JOIN creation_releases nr ON nr.id = n.superseding_release_id
          WHERE n.release_id = $1 AND nr.status = 'published' ORDER BY nr.created_at DESC`, [s.release_id])).rows;
      const done = await progressOf(tx, id);
      // Kit buyers (S6) see which numbered bag each page uses.
      const bags = (await db.asService((x) => x.query(
        `SELECT b.bag_no, b.label, b.first_page, b.last_page FROM entitlements e JOIN order_lines ol ON ol.id = e.order_line_id
           JOIN kit_skus k ON k.id = ol.kit_sku_id JOIN kit_bags b ON b.snapshot_id = k.snapshot_id
          WHERE e.buyer_id = $1 AND e.release_id = $2 AND e.source = 'kit' AND e.state = 'active' ORDER BY b.bag_no`,
        [actor.userId, s.release_id]))).rows.map((b) => ({ bagNo: b.bag_no, label: b.label, firstPage: b.first_page, lastPage: b.last_page }));
      return {
        bags,
        session: mapSession(s),
        release: { id: rel.id, version: rel.version, status: rel.status, creation: { id: rel.creation_id, slug: rel.slug, title: rel.title, ownerHandle: rel.owner_handle } },
        access,
        pages: {
          total: map.total,
          files: map.files.map((f) => ({ ...f, fileUrl: access.ok ? `/api/v1/releases/${rel.id}/instructions/${f.id}/file` : null })),
        },
        progress: { done, percent: map.total ? Math.round((done.length / map.total) * 100) : 0 },
        notes, issues,
        review: review ? mapReview(review) : null,
        updates: await Promise.all(updates.map(async (u) => ({
          releaseId: u.superseding_release_id, version: u.version, severity: u.severity, reason: u.reason, publishedAt: u.published_at,
          diff: await db.asService((x) => computeDiff(x, s.release_id, u.superseding_release_id)),
        }))),
        // Step-by-step 3D only with a validated step graph the viewer may see (S7). PDF/image builds never pretend.
        stepGraph: access.ok ? await stepGraphFor(tx, actor, s.release_id) : null,
      };
    });
  });

  // ------------------------------------------------------------- progress (EXP-03)
  app.patch('/build-sessions/:id/progress', async (req) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    const body = parse(ProgressBody, req.body);
    const s0 = await db.asActor(actor, (tx) => own(tx, id));
    const map = await mapFor(s0.release_id);
    const bad = [...body.check, ...body.uncheck].filter((r) => Number(r.slice(1)) > map.total);
    if ((body.page && body.page > map.total) || bad.length) throw new HttpError(422, 'page_out_of_range', `이 설명서는 ${map.total}쪽까지 있어요.`);
    return db.asActor(actor, async (tx) => {
      const s = await own(tx, id, true);
      if (s.status === 'completed') throw new HttpError(409, 'session_completed', '완성으로 표시한 조립은 진행 기록을 바꿀 수 없어요.');
      // Page checks are set operations, so they merge safely from any device.
      if (body.check.length) await tx.query('INSERT INTO build_progress (session_id, step_ref) SELECT $1, unnest($2::text[]) ON CONFLICT DO NOTHING', [id, body.check]);
      if (body.uncheck.length) await tx.query('DELETE FROM build_progress WHERE session_id = $1 AND step_ref = ANY($2)', [id, body.uncheck]);
      let conflict: { page: number; revision: number } | null = null;
      let page = s.last_page, revision = s.revision;
      if (body.page !== undefined && body.page !== s.last_page) {
        if (body.revision === s.revision) { page = body.page; revision = s.revision + 1; }
        else conflict = { page: s.last_page, revision: s.revision };
      }
      const status = s.status === 'not_started' || s.status === 'paused' ? 'in_progress' : s.status;
      const { rows } = await tx.query('UPDATE build_sessions SET last_page = $2, revision = $3, status = $4 WHERE id = $1 RETURNING *', [id, page, revision, status]);
      const done = await progressOf(tx, id);
      return { session: mapSession(rows[0]), progress: { done, percent: map.total ? Math.round((done.length / map.total) * 100) : 0 }, conflict };
    });
  });

  app.patch('/build-sessions/:id', async (req) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    const body = parse(SessionPatch, req.body);
    return db.asActor(actor, async (tx) => {
      await own(tx, id);
      const { rows } = await tx.query('UPDATE build_sessions SET status = coalesce($2, status), blocked = coalesce($3, blocked) WHERE id = $1 RETURNING *',
        [id, body.status ?? null, body.blocked ?? null]);
      return { session: mapSession(rows[0]) };
    });
  });

  // ------------------------------------------------------------- notes / bookmarks (EXP-06, private)
  app.post('/build-sessions/:id/notes', async (req, reply) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    const body = parse(NoteBody, req.body);
    if (body.kind === 'note' && !body.content) throw new HttpError(400, 'bad_request', '메모 내용을 적어 주세요.');
    const s0 = await db.asActor(actor, (tx) => own(tx, id));
    if (body.page > (await mapFor(s0.release_id)).total) throw new HttpError(422, 'page_out_of_range', '설명서에 없는 쪽입니다.');
    const note = await db.asActor(actor, async (tx) => {
      const { rows } = await tx.query(
        `INSERT INTO build_notes (session_id, step_ref, kind, content) VALUES ($1, $2, $3, $4)
         ON CONFLICT (session_id, step_ref) WHERE kind = 'bookmark' DO UPDATE SET content = EXCLUDED.content RETURNING *`,
        [id, stepRef(body.page), body.kind, body.content]);
      return rows[0];
    });
    return reply.status(201).send({ id: note.id, page: body.page, kind: note.kind, content: note.content, updatedAt: note.updated_at });
  });

  app.patch('/build-sessions/:id/notes/:noteId', async (req) => {
    const actor = requireUser(req);
    const { id, noteId } = parse(NoteParam, req.params);
    const body = parse(NoteEdit, req.body);
    return db.asActor(actor, async (tx) => {
      const { rows } = await tx.query('UPDATE build_notes SET content = $3 WHERE id = $2 AND session_id = $1 RETURNING *', [id, noteId, body.content]);
      if (!rows[0]) throw notFound();
      return { id: rows[0].id, content: rows[0].content };
    });
  });

  app.delete('/build-sessions/:id/notes/:noteId', async (req) => {
    const actor = requireUser(req);
    const { id, noteId } = parse(NoteParam, req.params);
    return db.asActor(actor, async (tx) => {
      const { rowCount } = await tx.query('DELETE FROM build_notes WHERE id = $2 AND session_id = $1', [id, noteId]);
      if (!rowCount) throw notFound();
      return { ok: true };
    });
  });

  // ------------------------------------------------------------- explicit upgrade (EXP-05)
  app.post('/build-sessions/:id/upgrade', async (req, reply) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    const body = parse(UpgradeBody, req.body);
    const created = await db.asActor(actor, async (tx) => {
      const s = await own(tx, id, true);
      if (s.superseded_by) throw new HttpError(409, 'already_upgraded', '이미 새 버전으로 옮긴 조립이에요.');
      if (s.status === 'completed') throw new HttpError(409, 'session_completed', '완성한 조립은 새 버전으로 옮길 수 없어요. 새 버전으로 다시 조립을 시작해 주세요.');
      const from = await releaseMeta(db, s.release_id);
      const to = await loadRelease(tx, body.releaseId);
      if (to.creation_id !== from.creation_id || to.status !== 'published' || new Date(to.created_at) <= new Date(from.created_at)) {
        throw new HttpError(422, 'not_a_newer_release', '같은 작품의 더 새로운 공개 버전으로만 옮길 수 있어요.');
      }
      if (!(await permissions(tx, actor, to)).instructions) throw new HttpError(403, 'distribution_not_permitted', '새 버전의 설명서를 열 수 없어요.');
      const existing = (await tx.query(
        "SELECT id FROM build_sessions WHERE user_id = $1 AND release_id = $2 AND status <> 'completed' AND superseded_by IS NULL", [actor.userId, to.id])).rows[0];
      if (existing) throw new HttpError(409, 'session_exists', '새 버전으로 진행 중인 조립이 이미 있어요.');
      const total = (await mapFor(to.id)).total;
      // Old progress and notes stay on the old session; the new one only starts near the same page.
      const { rows } = await tx.query('INSERT INTO build_sessions (user_id, release_id) VALUES ($1, $2) RETURNING *', [actor.userId, to.id]);
      const fresh = (await tx.query("UPDATE build_sessions SET last_page = $2, status = 'in_progress' WHERE id = $1 RETURNING *",
        [rows[0].id, Math.max(1, Math.min(s.last_page, total))])).rows[0];
      await tx.query("UPDATE build_sessions SET superseded_by = $2, status = 'paused' WHERE id = $1", [id, fresh.id]);
      await audit(tx, { actorId: actor.userId, action: 'build.upgraded', objectType: 'build_session', objectId: id, metadata: { from: s.release_id, to: to.id, newSession: fresh.id } });
      return fresh;
    });
    return reply.status(201).send({ session: mapSession(created) });
  });

  // ------------------------------------------------------------- completion + review (EXP-07)
  app.post('/build-sessions/:id/complete', async (req) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    return db.asActor(actor, async (tx) => {
      const s = await own(tx, id);
      if (s.status === 'completed') return { session: mapSession(s) };
      const { rows } = await tx.query("UPDATE build_sessions SET status = 'completed' WHERE id = $1 RETURNING *", [id]);
      await audit(tx, { actorId: actor.userId, action: 'build.completed', objectType: 'build_session', objectId: id, metadata: { releaseId: s.release_id } });
      return { session: mapSession(rows[0]) };
    });
  });

  app.post('/build-sessions/:id/review', { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (req, reply) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    const body = parse(ReviewBody, req.body);
    if (body.visibility === 'public') assertNoContact(body.comment);
    const review = await db.asActor(actor, async (tx) => {
      const s = await own(tx, id);
      if (s.status !== 'completed') throw new HttpError(422, 'not_completed', '완성으로 표시한 뒤 후기를 남길 수 있어요.');
      await assertOwnImage(tx, body.mediaAssetId, actor.userId, 'build_review');
      const rel = await releaseMeta(db, s.release_id);
      const { rows } = await tx.query(
        `INSERT INTO build_reviews (session_id, user_id, release_id, creation_id, accuracy, difficulty, build_minutes, comment, media_asset_id, visibility, tag_creator)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING *`,
        [id, actor.userId, s.release_id, rel.creation_id, body.accuracy, body.difficulty, body.buildMinutes, body.comment, body.mediaAssetId, body.visibility, body.tagCreator]);
      await audit(tx, { actorId: actor.userId, action: 'build.reviewed', objectType: 'build_review', objectId: rows[0].id, metadata: { visibility: body.visibility } });
      return rows[0];
    });
    return reply.status(201).send(mapReview(review));
  });

  app.patch('/build-sessions/:id/review', async (req) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    const body = parse(ReviewEdit, req.body);
    return db.asActor(actor, async (tx) => {
      const r = (await tx.query('SELECT * FROM build_reviews WHERE session_id = $1 AND user_id = $2', [id, actor.userId])).rows[0];
      if (!r) throw notFound();
      if ((body.visibility ?? r.visibility) === 'public') assertNoContact(body.comment ?? r.comment);
      const { rows } = await tx.query('UPDATE build_reviews SET comment = coalesce($2, comment), visibility = coalesce($3, visibility) WHERE id = $1 RETURNING *',
        [r.id, body.comment ?? null, body.visibility ?? null]);
      return mapReview(rows[0]);
    });
  });
}

