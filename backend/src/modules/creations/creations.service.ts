import { Inject, Injectable } from '@nestjs/common';
import { audit } from '../../audit.js';
import { buildInfo, mapRelease } from '../../builds/access.js';
import { isStaff, type User } from '../../core/context.js';
import { type Actor, Db, type Tx } from '../../db.js';
import { notFound } from '../../errors.js';
import { instructionsPrice } from '../../parts/catalog.js';
import { prepare, PreferencesInput } from '../../parts/service.js';
import { findCreation, mapCreation, mapMedia, setTags, slugify } from '../../shared/common.js';
import type { CreateInput, UpdateInput } from './creations.schemas.js';

const COLUMN: Record<string, string> = {
  title: 'title', tagline: 'tagline', summary: 'summary', category: 'category', buildStatus: 'build_status',
  visibility: 'visibility', lifecycleStatus: 'lifecycle_status', saleMode: 'sale_mode',
};

async function updateCreation(tx: Tx, actorId: string, id: string, body: UpdateInput) {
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

@Injectable()
export class CreationsService {
  constructor(@Inject(Db) private readonly db: Db) {}

  studioList(actor: User) {
    return this.db.asActor(actor, async (tx) => {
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
  }

  create(actor: User, body: CreateInput) {
    return this.db.asActor(actor, async (tx) => {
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
  }

  // Visibility-dependent detail: RLS hides what the viewer may not see → 404 (existence not leaked).
  detail(actor: Actor, idOrSlug: string) {
    const viewerId = actor.userId;
    return this.db.asActor(actor, async (tx) => {
      const c = await findCreation(tx, idOrSlug);
      if (!c) throw notFound();
      const isOwner = c.owner_id === viewerId;
      const staff = isStaff(actor);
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
  }

  /** Field updates and the lifecycle shortcuts (PRD S1 §8); the guard trigger enforces "publish needs a cover". */
  update(actor: User, id: string, body: UpdateInput) {
    return this.db.asActor(actor, (tx) => updateCreation(tx, actor.userId, id, body));
  }
}
