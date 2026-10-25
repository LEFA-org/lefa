import { Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { audit } from '../../audit.js';
import { isStaff, type User } from '../../core/context.js';
import { type Actor, Db, type Tx } from '../../db.js';
import { HttpError, notFound } from '../../errors.js';
import { CARD_COLS, CREATION_FROM, mapCreation, mediaUrl } from '../../shared/common.js';
import { EMAIL, PHONE } from '../../shared/content.js';
import type { BuildLogEditInput, BuildLogInput, CommentInput, PrefsInput, ProfileExtrasInput, ReadInput } from './community.schemas.js';

// COM-06 spam / personal-data guards (server side; the client only mirrors them).
const COMMENTS_PER_MINUTE = 5;

const COMMENT_SELECT = `
  SELECT cm.*, pp.handle AS author_handle, pp.display_name AS author_display_name, c.owner_id AS creation_owner
    FROM comments cm JOIN creations c ON c.id = cm.creation_id JOIN public_profiles pp ON pp.user_id = cm.author_id`;

function mapComment(r: Record<string, any>, viewerId: string | null, staff: boolean) {
  const visible = r.state === 'visible';
  const canSeeBody = visible || staff || (r.state === 'hidden' && (r.author_id === viewerId || r.creation_owner === viewerId));
  return {
    id: r.id, parentId: r.parent_id, state: r.state, createdAt: r.created_at, editedAt: r.edited_at,
    body: canSeeBody ? r.body : null,
    author: visible || staff ? { id: r.author_id, handle: r.author_handle, displayName: r.author_display_name } : null,
    canEdit: visible && r.author_id === viewerId,
    canDelete: visible && (r.author_id === viewerId || staff),
    canHide: r.creation_owner === viewerId && (r.state === 'visible' || r.state === 'hidden'),
  };
}

function mapBuildLog(r: Record<string, any>) {
  return {
    id: r.id, creationId: r.creation_id, releaseId: r.release_id, title: r.title, body: r.body,
    assetId: r.asset_id, imageUrl: mediaUrl(r.asset_id, 'large'), thumbUrl: mediaUrl(r.asset_id, 'thumb'),
    happenedAt: r.happened_at, createdAt: r.created_at,
  };
}

async function creatorByHandleOrId(tx: Tx, key: string) {
  const byId = z.uuid().safeParse(key).success;
  const { rows } = await tx.query(`SELECT * FROM public_profiles WHERE ${byId ? 'user_id' : 'handle'} = $1`, [key]);
  return rows[0] as Record<string, any> | undefined;
}

const assertNoPersonalInfo = (text: string) => {
  if (PHONE.test(text) || EMAIL.test(text)) {
    throw new HttpError(422, 'personal_info', '전화번호나 이메일 같은 개인정보는 댓글에 남길 수 없어요.');
  }
};

@Injectable()
export class CommunityService {
  constructor(@Inject(Db) private readonly db: Db) {}

  // ------------------------------------------------------------- likes / saves (COM-05, idempotent)
  like(actor: User, id: string, on: boolean) {
    return this.db.asActor(actor, async (tx) => {
      if (on) {
        if (!(await tx.query("SELECT 1 FROM creations WHERE id = $1 AND lifecycle_status = 'active'", [id])).rows[0]) throw notFound();
        await tx.query('INSERT INTO creation_likes (user_id, creation_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [actor.userId, id]);
      } else {
        await tx.query('DELETE FROM creation_likes WHERE user_id = $1 AND creation_id = $2', [actor.userId, id]);
      }
      const { rows } = await tx.query('SELECT count(*)::int AS n FROM creation_likes WHERE creation_id = $1', [id]);
      return { liked: on, likeCount: rows[0].n };
    });
  }

  saved(actor: User) {
    return this.db.asActor(actor, async (tx) => {
      // Saved items whose creation became hidden simply drop out (RLS on creations).
      const { rows } = await tx.query(
        `SELECT ${CARD_COLS}, s.created_at AS saved_at FROM saved_creations s JOIN ${CREATION_FROM} ON c.id = s.creation_id
          WHERE s.user_id = $1 AND c.lifecycle_status = 'active' ORDER BY s.created_at DESC`,
        [actor.userId],
      );
      return { items: rows.map((r) => ({ ...mapCreation(r), savedAt: r.saved_at })) };
    });
  }

  save(actor: User, creationId: string) {
    return this.db.asActor(actor, async (tx) => {
      if (!(await tx.query("SELECT 1 FROM creations WHERE id = $1 AND lifecycle_status = 'active'", [creationId])).rows[0]) throw notFound();
      await tx.query('INSERT INTO saved_creations (user_id, creation_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [actor.userId, creationId]);
      return { saved: true };
    });
  }

  async unsave(actor: User, creationId: string) {
    await this.db.asActor(actor, (tx) => tx.query('DELETE FROM saved_creations WHERE user_id = $1 AND creation_id = $2', [actor.userId, creationId]));
    return { saved: false };
  }

  // ------------------------------------------------------------- comments (COM-06)
  comments(actor: Actor, id: string) {
    const staff = isStaff(actor);
    return this.db.asActor(actor, async (tx) => {
      if (!(await tx.query('SELECT 1 FROM creations WHERE id = $1', [id])).rows[0]) throw notFound();
      const { rows } = await tx.query(`${COMMENT_SELECT} WHERE cm.creation_id = $1 ORDER BY cm.created_at`, [id]);
      const all = rows.map((r) => mapComment(r, actor.userId, staff));
      const hasVisibleReply = new Set(all.filter((c) => c.parentId && c.state === 'visible').map((c) => c.parentId));
      // Removed/deleted parents stay only as placeholders when replies hang off them.
      const shown = all.filter((c) => c.body !== null || hasVisibleReply.has(c.id));
      const top = shown.filter((c) => !c.parentId).map((c) => ({ ...c, replies: shown.filter((r) => r.parentId === c.id) }));
      return { items: top, total: all.filter((c) => c.state === 'visible').length };
    });
  }

  comment(actor: User, id: string, body: CommentInput) {
    assertNoPersonalInfo(body.body);
    return this.db.asActor(actor, async (tx) => {
      if (!(await tx.query("SELECT 1 FROM creations WHERE id = $1 AND lifecycle_status = 'active'", [id])).rows[0]) throw notFound();
      const recent = (await tx.query(
        `SELECT count(*)::int AS n, bool_or(body = $2 AND created_at > now() - interval '10 minutes') AS dup
           FROM comments WHERE author_id = $1 AND created_at > now() - interval '10 minutes'
            AND (created_at > now() - interval '1 minute' OR body = $2)`,
        [actor.userId, body.body],
      )).rows[0];
      if (recent.dup) throw new HttpError(409, 'duplicate_comment', '같은 내용의 댓글을 방금 남겼어요.');
      if (recent.n >= COMMENTS_PER_MINUTE) throw new HttpError(429, 'too_many_comments', '잠시 후 다시 남겨 주세요.');
      const { rows } = await tx.query(
        'INSERT INTO comments (creation_id, author_id, parent_id, body) VALUES ($1, $2, $3, $4) RETURNING id',
        [id, actor.userId, body.parentId ?? null, body.body],
      );
      await audit(tx, { actorId: actor.userId, action: 'comment.created', objectType: 'comment', objectId: rows[0].id, metadata: { creationId: id } });
      return mapComment((await tx.query(`${COMMENT_SELECT} WHERE cm.id = $1`, [rows[0].id])).rows[0], actor.userId, isStaff(actor));
    });
  }

  editComment(actor: User, id: string, body: string) {
    assertNoPersonalInfo(body);
    return this.db.asActor(actor, async (tx) => {
      const { rowCount } = await tx.query('UPDATE comments SET body = $2 WHERE id = $1 AND author_id = $3', [id, body, actor.userId]);
      if (!rowCount) throw notFound();
      await audit(tx, { actorId: actor.userId, action: 'comment.edited', objectType: 'comment', objectId: id });
      return mapComment((await tx.query(`${COMMENT_SELECT} WHERE cm.id = $1`, [id])).rows[0], actor.userId, isStaff(actor));
    });
  }

  /** Author → deleted, creation owner → hidden (reversible), staff → removed. */
  deleteComment(actor: User, id: string) {
    return this.db.asActor(actor, async (tx) => {
      const c = (await tx.query(`${COMMENT_SELECT} WHERE cm.id = $1`, [id])).rows[0];
      if (!c) throw notFound();
      const next = c.author_id === actor.userId ? 'deleted' : isStaff(actor) ? 'removed' : c.creation_owner === actor.userId ? 'hidden' : null;
      if (!next) throw notFound();
      await tx.query('UPDATE comments SET state = $2 WHERE id = $1', [id, next]);
      await audit(tx, { actorId: actor.userId, action: `comment.${next}`, objectType: 'comment', objectId: id, metadata: { from: c.state } });
      return { state: next };
    });
  }

  restoreComment(actor: User, id: string) {
    return this.db.asActor(actor, async (tx) => {
      const { rowCount } = await tx.query("UPDATE comments SET state = 'visible' WHERE id = $1 AND state = 'hidden'", [id]);
      if (!rowCount) throw notFound();
      await audit(tx, { actorId: actor.userId, action: 'comment.restored', objectType: 'comment', objectId: id });
      return { state: 'visible' };
    });
  }

  // ------------------------------------------------------------- creators + follow (COM-07)
  creator(actor: Actor, handle: string) {
    const viewerId = actor.userId;
    return this.db.asActor(actor, async (tx) => {
      const p = await creatorByHandleOrId(tx, handle);
      if (!p) throw notFound();
      const isSelf = p.user_id === viewerId;
      const creations = (await tx.query(
        `SELECT ${CARD_COLS} FROM ${CREATION_FROM}
          WHERE c.owner_id = $1 AND c.lifecycle_status = 'active' AND c.visibility = 'public'
          ORDER BY c.published_at DESC LIMIT 60`,
        [p.user_id],
      )).rows.map(mapCreation);
      const logs = (await tx.query(
        `SELECT b.*, c.slug AS creation_slug, c.title AS creation_title FROM build_log_entries b
           JOIN creations c ON c.id = b.creation_id
          WHERE c.owner_id = $1 AND c.lifecycle_status = 'active' AND c.visibility = 'public'
          ORDER BY b.happened_at DESC, b.created_at DESC LIMIT 10`,
        [p.user_id],
      )).rows.map((r) => ({ ...mapBuildLog(r), creation: { slug: r.creation_slug, title: r.creation_title } }));
      const counts = (await tx.query(
        `SELECT (SELECT count(*)::int FROM follows WHERE creator_id = $1) AS followers,
                (SELECT count(*)::int FROM follows WHERE follower_id = $1) AS following,
                EXISTS (SELECT 1 FROM follows WHERE creator_id = $1 AND follower_id = $2) AS is_following`,
        [p.user_id, viewerId],
      )).rows[0];
      const pinned = creations.find((c) => c.id === p.pinned_creation_id) ?? null;
      return {
        creator: {
          id: p.user_id, handle: p.handle, displayName: p.display_name, bio: p.bio, links: p.links,
          avatarUrl: mediaUrl(p.avatar_asset_id, 'thumb'),
        },
        counts: { followers: counts.followers, following: counts.following, creations: creations.length },
        viewer: { isSelf, following: counts.is_following },
        pinned,
        creations,
        buildLogs: logs,
      };
    });
  }

  follow(actorId: string, key: string, on: boolean) {
    return this.db.asActor({ userId: actorId, roles: [] }, async (tx) => {
      const p = await creatorByHandleOrId(tx, key);
      if (!p) throw notFound();
      if (p.user_id === actorId) throw new HttpError(422, 'self_follow', '자기 자신은 팔로우할 수 없어요.');
      if (on) await tx.query('INSERT INTO follows (follower_id, creator_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [actorId, p.user_id]);
      else await tx.query('DELETE FROM follows WHERE follower_id = $1 AND creator_id = $2', [actorId, p.user_id]);
      const { rows } = await tx.query('SELECT count(*)::int AS n FROM follows WHERE creator_id = $1', [p.user_id]);
      return { following: on, followers: rows[0].n };
    });
  }

  profileExtras(actor: User, body: ProfileExtrasInput) {
    return this.db.asActor(actor, async (tx) => {
      if (body.pinnedCreationId) {
        const own = await tx.query("SELECT 1 FROM creations WHERE id = $1 AND owner_id = $2 AND lifecycle_status = 'active'", [body.pinnedCreationId, actor.userId]);
        if (!own.rows[0]) throw new HttpError(422, 'invalid_creation', '공개된 내 작품만 대표로 고정할 수 있어요.');
      }
      await tx.query(
        `UPDATE profiles SET links = coalesce($2::jsonb, links),
                pinned_creation_id = CASE WHEN $3::boolean THEN $4::uuid ELSE pinned_creation_id END
          WHERE user_id = $1`,
        [actor.userId, body.links ? JSON.stringify(body.links) : null, body.pinnedCreationId !== undefined, body.pinnedCreationId ?? null],
      );
      await audit(tx, { actorId: actor.userId, action: 'profile.updated', objectType: 'user', objectId: actor.userId, metadata: { fields: Object.keys(body) } });
      const p = (await tx.query('SELECT links, pinned_creation_id FROM profiles WHERE user_id = $1', [actor.userId])).rows[0];
      return { links: p.links, pinnedCreationId: p.pinned_creation_id };
    });
  }

  // ------------------------------------------------------------- notifications (in-app only)
  notifications(actor: User) {
    return this.db.asActor(actor, async (tx) => {
      const { rows } = await tx.query(
        `SELECT n.*, pp.handle AS actor_handle, pp.display_name AS actor_display_name, c.slug AS creation_slug, c.title AS creation_title
           FROM notifications n
           LEFT JOIN public_profiles pp ON pp.user_id = n.actor_id
           LEFT JOIN creations c ON c.id = n.creation_id
          WHERE n.user_id = $1 ORDER BY n.created_at DESC LIMIT 100`,
        [actor.userId],
      );
      return {
        items: rows
          // Drop notifications whose creation the viewer can no longer see.
          .filter((r) => !r.creation_id || r.creation_slug)
          .map((r) => ({
            id: r.id, kind: r.kind, createdAt: r.created_at, readAt: r.read_at, commentId: r.comment_id, refId: r.ref_id,
            actor: r.actor_id ? { handle: r.actor_handle, displayName: r.actor_display_name } : null,
            creation: r.creation_slug ? { slug: r.creation_slug, title: r.creation_title } : null,
          })),
        unread: rows.filter((r) => !r.read_at).length,
      };
    });
  }

  async markRead(actor: User, body: ReadInput) {
    await this.db.asActor(actor, (tx) => body.all
      ? tx.query('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL', [actor.userId])
      : tx.query('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND id = ANY($2) AND read_at IS NULL', [actor.userId, body.ids ?? []]));
    return { ok: true };
  }

  prefs(actor: User) {
    return this.db.asActor(actor, async (tx) => (await tx.query('SELECT notification_prefs FROM users WHERE id = $1', [actor.userId])).rows[0].notification_prefs);
  }

  updatePrefs(actor: User, body: PrefsInput) {
    return this.db.asActor(actor, async (tx) => {
      const { rows } = await tx.query(
        'UPDATE users SET notification_prefs = notification_prefs || $2::jsonb WHERE id = $1 RETURNING notification_prefs',
        [actor.userId, JSON.stringify(body)],
      );
      return rows[0].notification_prefs;
    });
  }

  // ------------------------------------------------------------- build log (COM-08)
  buildLog(actor: Actor, id: string) {
    return this.db.asActor(actor, async (tx) => {
      if (!(await tx.query('SELECT 1 FROM creations WHERE id = $1', [id])).rows[0]) throw notFound();
      const { rows } = await tx.query('SELECT * FROM build_log_entries WHERE creation_id = $1 ORDER BY happened_at DESC, created_at DESC', [id]);
      return { items: rows.map(mapBuildLog) };
    });
  }

  addBuildLog(actor: User, id: string, body: BuildLogInput) {
    return this.db.asActor(actor, async (tx) => {
      const { rows: [w] } = await tx.query('SELECT creation_writable($1) AS ok', [id]);
      if (!w.ok) throw notFound();
      const { rows } = await tx.query(
        `INSERT INTO build_log_entries (creation_id, release_id, title, body, asset_id, happened_at)
         VALUES ($1, $2, $3, $4, $5, coalesce($6::date, current_date)) RETURNING *`,
        [id, body.releaseId, body.title, body.body, body.assetId, body.happenedAt ?? null],
      );
      await audit(tx, { actorId: actor.userId, action: 'build_log.created', objectType: 'build_log', objectId: rows[0].id, metadata: { creationId: id } });
      return mapBuildLog(rows[0]);
    });
  }

  editBuildLog(actor: User, id: string, entryId: string, body: BuildLogEditInput) {
    return this.db.asActor(actor, async (tx) => {
      const { rows } = await tx.query(
        `UPDATE build_log_entries SET title = coalesce($3, title), body = coalesce($4, body),
                asset_id = CASE WHEN $5::boolean THEN $6::uuid ELSE asset_id END,
                happened_at = coalesce($7::date, happened_at)
          WHERE id = $1 AND creation_id = $2 RETURNING *`,
        [entryId, id, body.title ?? null, body.body ?? null, body.assetId !== undefined, body.assetId ?? null, body.happenedAt ?? null],
      );
      if (!rows[0]) throw notFound();
      await audit(tx, { actorId: actor.userId, action: 'build_log.updated', objectType: 'build_log', objectId: entryId });
      return mapBuildLog(rows[0]);
    });
  }

  deleteBuildLog(actor: User, id: string, entryId: string) {
    return this.db.asActor(actor, async (tx) => {
      const { rowCount } = await tx.query('DELETE FROM build_log_entries WHERE id = $1 AND creation_id = $2', [entryId, id]);
      if (!rowCount) throw notFound();
      await audit(tx, { actorId: actor.userId, action: 'build_log.deleted', objectType: 'build_log', objectId: entryId });
      return { ok: true };
    });
  }
}
