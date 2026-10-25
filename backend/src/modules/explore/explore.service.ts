import { Inject, Injectable } from '@nestjs/common';
import { type Actor, Db } from '../../db.js';
import { badRequest, unauthorized } from '../../errors.js';
import { CARD_COLS, CREATION_FROM, decodeCursor, encodeCursor, likeEscape, mapCreation, mediaUrl, tagSlug } from '../../shared/common.js';
import type { ExploreInput } from './explore.schemas.js';

/**
 * Feed/search share one query. Only public + active creations are ever listed: archived,
 * restricted, removed and private works disappear from results the moment their state changes
 * (no separate search index to go stale — S1 §9).
 */
@Injectable()
export class ExploreService {
  constructor(@Inject(Db) private readonly db: Db) {}

  async explore(actor: Actor, q: ExploreInput) {
    if (q.sort === 'following' && !actor.userId) throw unauthorized('팔로잉 피드는 로그인 후 볼 수 있어요.');
    return this.db.asActor(actor, async (tx) => {
      const params: unknown[] = [q.limit];
      const p = (v: unknown) => { params.push(v); return `$${params.length}`; };
      const where = [`c.visibility = 'public'`, `c.lifecycle_status = 'active'`];
      const sortCol = q.sort === 'featured' ? 'c.featured_at' : 'c.published_at';
      if (q.sort === 'featured') where.push('c.featured_at IS NOT NULL');
      if (q.sort === 'following') where.push(`c.owner_id IN (SELECT creator_id FROM follows WHERE follower_id = ${p(actor.userId)})`);
      if (q.category) where.push(`c.category = ${p(q.category)}`);
      if (q.status) where.push(`c.build_status = ${p(q.status)}`);
      if (q.creator) where.push(`pp.handle = ${p(q.creator)}`);
      if (q.buildable) where.push(`EXISTS (SELECT 1 FROM creation_releases r WHERE r.creation_id = c.id AND r.status = 'published')`);
      if (q.tag) {
        where.push(`EXISTS (SELECT 1 FROM creation_tags ct JOIN tags t ON t.id = ct.tag_id WHERE ct.creation_id = c.id AND t.slug = ${p(tagSlug(q.tag))})`);
      }
      if (q.q) {
        // COM-03: title · tag · creator. ILIKE is case-insensitive and works for Korean/English alike.
        const pat = p(likeEscape(q.q));
        where.push(`(c.title ILIKE ${pat} OR c.tagline ILIKE ${pat} OR pp.handle ILIKE ${pat} OR pp.display_name ILIKE ${pat}
          OR EXISTS (SELECT 1 FROM creation_tags ct JOIN tags t ON t.id = ct.tag_id
                      WHERE ct.creation_id = c.id AND (t.display_name ILIKE ${pat} OR t.slug ILIKE ${pat})))`);
      }
      if (q.cursor) {
        const cur = decodeCursor(q.cursor);
        where.push(`(${sortCol}, c.id) < (${p(cur.ts)}::timestamptz, ${p(cur.id)}::uuid)`);
      }
      const { rows } = await tx.query(
        `SELECT ${CARD_COLS}, ${sortCol} AS sort_key FROM ${CREATION_FROM}
          WHERE ${where.join(' AND ')} ORDER BY ${sortCol} DESC, c.id DESC LIMIT $1`,
        params,
      );
      const last = rows[rows.length - 1];
      return {
        items: rows.map(mapCreation),
        nextCursor: rows.length === q.limit && last ? encodeCursor(last.sort_key, last.id) : null,
      };
    });
  }

  async search(actor: Actor, q: string) {
    if (!q.replace(/[%_\\]/g, '').trim()) throw badRequest('검색어를 입력해 주세요.');
    const pat = likeEscape(q);
    return this.db.asActor(actor, async (tx) => {
      const creations = (await tx.query(
        `SELECT ${CARD_COLS} FROM ${CREATION_FROM}
          WHERE c.visibility = 'public' AND c.lifecycle_status = 'active'
            AND (c.title ILIKE $1 OR c.tagline ILIKE $1 OR pp.handle ILIKE $1 OR pp.display_name ILIKE $1
                 OR EXISTS (SELECT 1 FROM creation_tags ct JOIN tags t ON t.id = ct.tag_id
                             WHERE ct.creation_id = c.id AND (t.display_name ILIKE $1 OR t.slug ILIKE $1)))
          ORDER BY (c.title ILIKE $1) DESC, c.published_at DESC LIMIT 24`,
        [pat],
      )).rows.map(mapCreation);
      const creators = (await tx.query(
        `SELECT pp.*, (SELECT count(*)::int FROM creations c WHERE c.owner_id = pp.user_id
                        AND c.visibility = 'public' AND c.lifecycle_status = 'active') AS creation_count
           FROM public_profiles pp WHERE pp.handle ILIKE $1 OR pp.display_name ILIKE $1
          ORDER BY creation_count DESC LIMIT 8`,
        [pat],
      )).rows
        .filter((r) => r.creation_count > 0)
        .map((r) => ({ id: r.user_id, handle: r.handle, displayName: r.display_name, avatarUrl: mediaUrl(r.avatar_asset_id, 'thumb'), creationCount: r.creation_count }));
      const tags = (await tx.query(
        `SELECT t.slug, t.display_name, count(*)::int AS n FROM tags t
           JOIN creation_tags ct ON ct.tag_id = t.id JOIN creations c ON c.id = ct.creation_id
          WHERE (t.display_name ILIKE $1 OR t.slug ILIKE $1) AND c.visibility = 'public' AND c.lifecycle_status = 'active'
          GROUP BY t.slug, t.display_name ORDER BY n DESC LIMIT 10`,
        [pat],
      )).rows.map((r) => ({ slug: r.slug, displayName: r.display_name, count: r.n }));
      return { q, creations, creators, tags };
    });
  }
}
