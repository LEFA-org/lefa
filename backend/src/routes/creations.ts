import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { type AppContext, isStaff, parse, requireRole, requireUser } from '../app.js';
import { audit } from '../audit.js';
import type { Tx } from '../db.js';
import { notFound } from '../errors.js';
import { CATEGORIES, findCreation, mapCreation, mediaUrl, setTags, slugify } from './common.js';
import { prepare, PreferencesInput } from '../parts/service.js';
import { instructionsPrice } from './procurement.js';
import { buildInfo, mapRelease } from './releases.js';

const Tags = z.array(z.string().trim().min(1).max(40)).max(10);

const CreateBody = z.object({
  title: z.string().trim().min(1).max(120),
  tagline: z.string().trim().max(140).default(''),
  summary: z.string().max(2000).default(''),
  category: z.enum(CATEGORIES).default('other'),
  buildStatus: z.enum(['wip', 'completed']).default('wip'),
  tags: Tags.default([]),
  slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(80).optional(),
});
const UpdateBody = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  tagline: z.string().trim().max(140).optional(),
  summary: z.string().max(2000).optional(),
  category: z.enum(CATEGORIES).optional(),
  buildStatus: z.enum(['wip', 'completed']).optional(),
  tags: Tags.optional(),
  visibility: z.enum(['private', 'unlisted', 'public']).optional(),
  lifecycleStatus: z.enum(['draft', 'active', 'archived', 'restricted', 'removed']).optional(),
  saleMode: z.enum(['none', 'paid']).optional(),
});
const PublishBody = z.object({ visibility: z.enum(['public', 'unlisted']).default('public') });
const IdParam = z.object({ id: z.uuid() });

const COLUMN: Record<string, string> = {
  title: 'title', tagline: 'tagline', summary: 'summary', category: 'category', buildStatus: 'build_status',
  visibility: 'visibility', lifecycleStatus: 'lifecycle_status', saleMode: 'sale_mode',
};

async function updateCreation(tx: Tx, actorId: string, id: string, body: z.infer<typeof UpdateBody>) {
  const current = await findCreation(tx, id);
  if (!current) throw notFound();
  const sets: string[] = [];
  const params: unknown[] = [id];
  for (const [key, col] of Object.entries(COLUMN)) {
    const val = body[key as keyof typeof body];
    if (val === undefined) continue;
    params.push(val);
    sets.push(`${col} = $${params.length}`);
  }
  if (sets.length) {
    const { rowCount } = await tx.query(`UPDATE creations SET ${sets.join(', ')} WHERE id = $1`, params);
    if (!rowCount) throw notFound();
  }
  if (body.tags) {
    // Tag writes go through creation_writable() RLS; a held creation silently refuses → surface as 404.
    const { rows } = await tx.query('SELECT creation_writable($1) AS ok', [id]);
    if (!rows[0].ok) throw notFound();
    await setTags(tx, id, body.tags);
  }
  await audit(tx, {
    actorId, action: 'creation.updated', objectType: 'creation', objectId: id,
    metadata: {
      fields: Object.keys(body),
      ...(body.lifecycleStatus && { lifecycle: [current.lifecycle_status, body.lifecycleStatus] }),
      ...(body.saleMode && { saleMode: [current.sale_mode, body.saleMode] }),
      ...(body.visibility && { visibility: [current.visibility, body.visibility] }),
    },
  });
  return mapCreation((await findCreation(tx, id))!);
}

/**
 * Sidebar costs for someone starting from zero parts (KR): instructions, parts and shipping stay
 * separate, and anything without permitted price data is 미확인 — never ₩0.
 */
async function pricing(tx: Tx, build: Awaited<ReturnType<typeof buildInfo>>) {
  const unknown = { status: 'unknown' as const, currency: 'KRW' };
  if (!build.available || !build.releaseId) return { instructions: unknown, parts: unknown, shipping: unknown };
  const instr = await instructionsPrice(tx, build.releaseId);
  const q = (await prepare(tx, build.releaseId, null, PreferencesInput.parse({}))).quotes.total_cost;
  const money = (m: { state: string; amount?: number }) => (m.state === 'unknown' ? unknown : { status: m.state, amount: m.amount, currency: 'KRW' });
  return { instructions: money(instr), parts: money(q.parts), shipping: money(q.shipping) };
}

export async function creationRoutes(app: FastifyInstance, { db }: AppContext) {
  app.get('/studio/creations', async (req) => {
    const actor = requireUser(req);
    return db.asActor(actor, async (tx) => {
      const { rows } = await tx.query(
        `SELECT c.*, pp.handle AS owner_handle, pp.display_name AS owner_display_name,
                (SELECT count(*)::int FROM creation_releases r WHERE r.creation_id = c.id) AS release_count,
                (SELECT count(*)::int FROM rights_records rr WHERE rr.creation_id = c.id) AS rights_count,
                (SELECT count(*)::int FROM creation_media m WHERE m.creation_id = c.id) AS media_count
           FROM creations c JOIN public_profiles pp ON pp.user_id = c.owner_id
          WHERE c.owner_id = $1 ORDER BY c.updated_at DESC`,
        [actor.userId],
      );
      return {
        items: rows.map((r) => ({ ...mapCreation(r), releaseCount: r.release_count, rightsCount: r.rights_count, mediaCount: r.media_count })),
      };
    });
  });

  app.post('/creations', async (req, reply) => {
    const actor = requireRole(req, 'creator');
    const body = parse(CreateBody, req.body);
    const created = await db.asActor(actor, async (tx) => {
      const { rows } = await tx.query(
        `INSERT INTO creations (owner_id, slug, title, tagline, summary, category, build_status)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [actor.userId, body.slug ?? slugify(body.title), body.title, body.tagline, body.summary, body.category, body.buildStatus],
      );
      const id = rows[0].id as string;
      if (body.tags.length) await setTags(tx, id, body.tags);
      await audit(tx, { actorId: actor.userId, action: 'creation.created', objectType: 'creation', objectId: id });
      return mapCreation((await findCreation(tx, id))!);
    });
    return reply.status(201).send(created);
  });

  // Visibility-dependent detail: RLS hides what the viewer may not see → 404 (existence not leaked).
  app.get('/creations/:idOrSlug', async (req) => {
    const { idOrSlug } = req.params as { idOrSlug: string };
    const viewerId = req.actor.userId;
    return db.asActor(req.actor, async (tx) => {
      const c = await findCreation(tx, idOrSlug);
      if (!c) throw notFound();
      const isOwner = c.owner_id === viewerId;
      const staff = isStaff(req.actor);
      const privileged = isOwner || staff;

      const releases = (await tx.query('SELECT * FROM creation_releases WHERE creation_id = $1 ORDER BY created_at DESC', [c.id]))
        .rows.map(mapRelease);
      const media = (await tx.query('SELECT * FROM creation_media WHERE creation_id = $1 ORDER BY sort_order, created_at', [c.id]))
        .rows.map(mapMedia);
      const stats = (await tx.query(
        `SELECT (SELECT count(*)::int FROM comments WHERE creation_id = $1 AND state = 'visible') AS comment_count,
                (SELECT count(*)::int FROM build_log_entries WHERE creation_id = $1) AS build_log_count,
                EXISTS (SELECT 1 FROM creation_likes WHERE creation_id = $1 AND user_id = $2) AS liked,
                EXISTS (SELECT 1 FROM saved_creations WHERE creation_id = $1 AND user_id = $2) AS saved,
                EXISTS (SELECT 1 FROM follows WHERE creator_id = $3 AND follower_id = $2) AS following`,
        [c.id, viewerId, c.owner_id],
      )).rows[0];
      const editorial = (await tx.query(
        `SELECT a.slug, a.title FROM editorial_creations ec JOIN editorial_articles a ON a.id = ec.article_id
          WHERE ec.creation_id = $1 AND a.state = 'published' ORDER BY a.published_at DESC`,
        [c.id],
      )).rows;

      const rights = privileged
        ? (await tx.query(
            `SELECT id, rights_type, scope_json, territory, valid_until, review_state, updated_at
               FROM rights_records WHERE creation_id = $1 ORDER BY created_at DESC`,
            [c.id],
          )).rows.map((r) => ({
            id: r.id, rightsType: r.rights_type, scope: r.scope_json, territory: r.territory,
            validUntil: r.valid_until, reviewState: r.review_state, updatedAt: r.updated_at,
          }))
        : undefined;

      const build = await buildInfo(tx, c.id);
      return {
        creation: mapCreation(c),
        viewer: {
          isOwner, isStaff: staff, canEdit: isOwner && ['draft', 'active', 'archived'].includes(c.lifecycle_status),
          liked: stats.liked, saved: stats.saved, following: stats.following,
        },
        media,
        counts: { likes: c.like_count, comments: stats.comment_count, buildLog: stats.build_log_count },
        editorial,
        releases: privileged ? releases : releases.filter((r) => r.status === 'published'),
        rights,
        build,
        pricing: await pricing(tx, build),
      };
    });
  });

  app.patch('/creations/:id', async (req) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    const body = parse(UpdateBody, req.body);
    return db.asActor(actor, (tx) => updateCreation(tx, actor.userId, id, body));
  });

  // Lifecycle shortcuts (PRD S1 §8). The guard trigger enforces "publish needs a cover".
  app.post('/creations/:id/publish', async (req) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    const { visibility } = parse(PublishBody, req.body ?? {});
    return db.asActor(actor, (tx) => updateCreation(tx, actor.userId, id, { lifecycleStatus: 'active', visibility }));
  });
  app.post('/creations/:id/archive', async (req) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    return db.asActor(actor, (tx) => updateCreation(tx, actor.userId, id, { lifecycleStatus: 'archived' }));
  });
  app.post('/creations/:id/unarchive', async (req) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    return db.asActor(actor, (tx) => updateCreation(tx, actor.userId, id, { lifecycleStatus: 'active' }));
  });
}

export function mapMedia(r: Record<string, any>) {
  return {
    id: r.id, assetId: r.asset_id, sortOrder: r.sort_order, caption: r.caption, altText: r.alt_text,
    thumbUrl: mediaUrl(r.asset_id, 'thumb'), url: mediaUrl(r.asset_id, 'large'), originalUrl: mediaUrl(r.asset_id, 'original'),
  };
}
