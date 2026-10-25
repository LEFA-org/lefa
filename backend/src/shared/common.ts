import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import type { Tx } from '../db.js';
import { badRequest } from '../errors.js';

export const CATEGORIES = ['architecture', 'mech', 'vehicle', 'nature', 'interior', 'character', 'other'] as const;

export function slugify(title: string): string {
  const base = title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return `${base || 'creation'}-${randomBytes(4).toString('hex').slice(0, 6)}`;
}

/** Tag slug: lowercase, unicode letters/digits kept (Korean tags work), other runs collapse to '-'. */
export function tagSlug(display: string): string {
  return display.normalize('NFC').toLowerCase().trim().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40);
}

export const mediaUrl = (assetId: string | null | undefined, size: 'thumb' | 'large' | 'original' = 'large') =>
  assetId ? `/api/v1/media/${assetId}?size=${size}` : null;

export function mapCreation(r: Record<string, any>) {
  return {
    id: r.id,
    slug: r.slug,
    title: r.title,
    tagline: r.tagline,
    summary: r.summary,
    category: r.category,
    buildStatus: r.build_status,
    visibility: r.visibility,
    lifecycleStatus: r.lifecycle_status,
    saleMode: r.sale_mode,
    featuredAt: r.featured_at,
    coverAssetId: r.cover_asset_id,
    coverUrl: mediaUrl(r.cover_asset_id, 'large'),
    coverThumbUrl: mediaUrl(r.cover_asset_id, 'thumb'),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    publishedAt: r.published_at,
    owner: r.owner_handle ? { id: r.owner_id, handle: r.owner_handle, displayName: r.owner_display_name } : undefined,
    ...(r.like_count !== undefined && { likeCount: r.like_count }),
    ...(r.tag_list !== undefined && { tags: r.tag_list ?? [] }),
    ...(r.buildable !== undefined && { buildable: r.buildable }),
  };
}

export const CREATION_COLS = `c.*, pp.handle AS owner_handle, pp.display_name AS owner_display_name`;
export const CREATION_FROM = `creations c JOIN public_profiles pp ON pp.user_id = c.owner_id`;
/** Card extras: like count, tag names, and whether a published buildable release exists. */
export const CARD_COLS = `${CREATION_COLS},
  (SELECT count(*)::int FROM creation_likes l WHERE l.creation_id = c.id) AS like_count,
  (SELECT array_agg(t.display_name ORDER BY t.display_name) FROM creation_tags ct JOIN tags t ON t.id = ct.tag_id WHERE ct.creation_id = c.id) AS tag_list,
  EXISTS (SELECT 1 FROM creation_releases r WHERE r.creation_id = c.id AND r.status = 'published') AS buildable`;

export async function findCreation(tx: Tx, idOrSlug: string) {
  const isUuid = z.uuid().safeParse(idOrSlug).success;
  const { rows } = await tx.query(
    `SELECT ${CARD_COLS} FROM ${CREATION_FROM} WHERE ${isUuid ? 'c.id = $1' : 'c.slug = $1'}`,
    [idOrSlug],
  );
  return rows[0] as Record<string, any> | undefined;
}

/** Opaque keyset cursor: base64url("<iso timestamp>|<uuid>"). */
export const encodeCursor = (ts: Date | string, id: string) =>
  Buffer.from(`${new Date(ts).toISOString()}|${id}`).toString('base64url');
export function decodeCursor(cursor: string): { ts: string; id: string } {
  const [ts, id] = Buffer.from(cursor, 'base64url').toString().split('|');
  if (!ts || !id || Number.isNaN(Date.parse(ts)) || !z.uuid().safeParse(id).success) throw badRequest('잘못된 커서입니다.');
  return { ts, id };
}

export const likeEscape = (q: string) => `%${q.replace(/[\\%_]/g, (m) => '\\' + m)}%`;

/** Replaces a creation's tags (max 10), creating tag rows as needed. */
export async function setTags(tx: Tx, creationId: string, names: string[]) {
  const unique = new Map<string, string>();
  for (const n of names) {
    const display = n.trim().replace(/^#/, '').slice(0, 40);
    const slug = tagSlug(display);
    if (slug) unique.set(slug, display);
  }
  if (unique.size > 10) throw badRequest('태그는 10개까지 붙일 수 있어요.');
  await tx.query('DELETE FROM creation_tags WHERE creation_id = $1', [creationId]);
  for (const [slug, display] of unique) {
    await tx.query('INSERT INTO tags (slug, display_name) VALUES ($1, $2) ON CONFLICT (slug) DO NOTHING', [slug, display]);
    await tx.query(
      'INSERT INTO creation_tags (creation_id, tag_id) SELECT $1, id FROM tags WHERE slug = $2 ON CONFLICT DO NOTHING',
      [creationId, slug],
    );
  }
}

export function mapMedia(r: Record<string, any>) {
  return {
    id: r.id, assetId: r.asset_id, sortOrder: r.sort_order, caption: r.caption, altText: r.alt_text,
    thumbUrl: mediaUrl(r.asset_id, 'thumb'), url: mediaUrl(r.asset_id, 'large'), originalUrl: mediaUrl(r.asset_id, 'original'),
  };
}
