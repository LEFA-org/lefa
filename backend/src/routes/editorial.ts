import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { type AppContext, parse, requireRole } from '../app.js';
import { audit } from '../audit.js';
import type { Tx } from '../db.js';
import { HttpError, notFound } from '../errors.js';
import { CARD_COLS, CREATION_FROM, mapCreation, mediaUrl } from '../shared/common.js';

const IdParam = z.object({ id: z.uuid() });
const ArticleBody = z.object({
  slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(80),
  title: z.string().trim().min(1).max(160),
  summary: z.string().max(500).default(''),
  body: z.string().max(30000).default(''),
  heroAssetId: z.uuid().nullable().default(null),
  creations: z.array(z.object({ creationId: z.uuid(), note: z.string().max(500).default('') })).max(30).default([]),
});
const ArticleUpdate = z.object({
  slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(80).optional(),
  title: z.string().trim().min(1).max(160).optional(),
  summary: z.string().max(500).optional(),
  body: z.string().max(30000).optional(),
  heroAssetId: z.uuid().nullable().optional(),
  state: z.enum(['draft', 'published', 'archived']).optional(),
  creations: z.array(z.object({ creationId: z.uuid(), note: z.string().max(500).default('') })).max(30).optional(),
});
const FeatureBody = z.object({ featured: z.boolean() });

function mapArticle(r: Record<string, any>) {
  return {
    id: r.id, slug: r.slug, title: r.title, summary: r.summary, body: r.body, state: r.state,
    heroAssetId: r.hero_asset_id, heroUrl: mediaUrl(r.hero_asset_id, 'large'),
    publishedAt: r.published_at, updatedAt: r.updated_at,
    editor: r.editor_handle ? { handle: r.editor_handle, displayName: r.editor_display_name } : undefined,
  };
}

const ARTICLE_SELECT = `SELECT a.*, pp.handle AS editor_handle, pp.display_name AS editor_display_name
  FROM editorial_articles a JOIN public_profiles pp ON pp.user_id = a.editor_id`;

async function articleCreations(tx: Tx, articleId: string) {
  const { rows } = await tx.query(
    `SELECT ${CARD_COLS}, ec.note, ec.sort_order FROM editorial_creations ec JOIN ${CREATION_FROM} ON c.id = ec.creation_id
      WHERE ec.article_id = $1 ORDER BY ec.sort_order`,
    [articleId],
  );
  return rows.map((r) => ({ ...mapCreation(r), note: r.note }));
}

/**
 * Hero images must be cleared for use (COM-09): either uploaded by staff for editorial use, or the
 * gallery image of a creation featured in this article (shown with the creator's credit).
 */
async function assertHero(tx: Tx, heroAssetId: string | null | undefined, creationIds: string[]) {
  if (!heroAssetId) return;
  const { rows } = await tx.query(
    `SELECT 1 FROM assets a WHERE a.id = $1 AND a.status = 'ready' AND a.type = 'image' AND (
       (a.purpose = 'editorial' AND EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = a.owner_id AND r.role IN ('moderator', 'admin')))
       OR EXISTS (SELECT 1 FROM creation_media m JOIN creations c ON c.id = m.creation_id
                   WHERE m.asset_id = a.id AND c.id = ANY($2) AND c.lifecycle_status = 'active' AND c.visibility = 'public'))`,
    [heroAssetId, creationIds],
  );
  if (!rows[0]) throw new HttpError(422, 'hero_not_cleared', '표지는 운영용으로 올린 이미지이거나, 소개하는 작품의 갤러리 이미지여야 해요.');
}

async function setArticleCreations(tx: Tx, articleId: string, items: Array<{ creationId: string; note: string }>) {
  await tx.query('DELETE FROM editorial_creations WHERE article_id = $1', [articleId]);
  for (const [i, it] of items.entries()) {
    const ok = await tx.query("SELECT 1 FROM creations WHERE id = $1 AND lifecycle_status = 'active' AND visibility = 'public'", [it.creationId]);
    if (!ok.rows[0]) throw new HttpError(422, 'invalid_creation', '공개된 작품만 소개할 수 있어요.');
    await tx.query('INSERT INTO editorial_creations (article_id, creation_id, sort_order, note) VALUES ($1, $2, $3, $4)', [articleId, it.creationId, i, it.note]);
  }
}

export async function editorialRoutes(app: FastifyInstance, { db }: AppContext) {
  // ------------------------------------------------------------- public Magazine Lite
  app.get('/editorial', async (req) =>
    db.asActor(req.actor, async (tx) => {
      const { rows } = await tx.query(`${ARTICLE_SELECT} WHERE a.state = 'published' ORDER BY a.published_at DESC LIMIT 50`);
      return { items: rows.map((r) => ({ ...mapArticle(r), body: undefined })) };
    }));

  app.get('/editorial/:slug', async (req) => {
    const { slug } = req.params as { slug: string };
    return db.asActor(req.actor, async (tx) => {
      const a = (await tx.query(`${ARTICLE_SELECT} WHERE a.slug = $1`, [slug])).rows[0];
      if (!a || (a.state !== 'published' && !req.actor.roles.some((r) => r === 'moderator' || r === 'admin'))) throw notFound();
      // Creations that became hidden drop out of the article automatically (RLS + active filter).
      return { article: mapArticle(a), creations: (await articleCreations(tx, a.id)).filter((c) => c.lifecycleStatus === 'active') };
    });
  });

  // ------------------------------------------------------------- staff
  app.get('/admin/editorial', async (req) => {
    const actor = requireRole(req, 'moderator', 'admin');
    return db.asActor(actor, async (tx) => ({ items: (await tx.query(`${ARTICLE_SELECT} ORDER BY a.updated_at DESC`)).rows.map(mapArticle) }));
  });

  app.get('/admin/editorial/:id', async (req) => {
    const actor = requireRole(req, 'moderator', 'admin');
    const { id } = parse(IdParam, req.params);
    return db.asActor(actor, async (tx) => {
      const a = (await tx.query(`${ARTICLE_SELECT} WHERE a.id = $1`, [id])).rows[0];
      if (!a) throw notFound();
      return { article: mapArticle(a), creations: await articleCreations(tx, id) };
    });
  });

  app.post('/admin/editorial', async (req, reply) => {
    const actor = requireRole(req, 'moderator', 'admin');
    const body = parse(ArticleBody, req.body);
    const article = await db.asActor(actor, async (tx) => {
      await assertHero(tx, body.heroAssetId, body.creations.map((c) => c.creationId));
      const { rows } = await tx.query(
        'INSERT INTO editorial_articles (editor_id, slug, title, summary, body, hero_asset_id) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
        [actor.userId, body.slug, body.title, body.summary, body.body, body.heroAssetId],
      );
      await setArticleCreations(tx, rows[0].id, body.creations);
      await audit(tx, { actorId: actor.userId, action: 'editorial.created', objectType: 'editorial', objectId: rows[0].id });
      return mapArticle((await tx.query(`${ARTICLE_SELECT} WHERE a.id = $1`, [rows[0].id])).rows[0]);
    });
    return reply.status(201).send(article);
  });

  app.patch('/admin/editorial/:id', async (req) => {
    const actor = requireRole(req, 'moderator', 'admin');
    const { id } = parse(IdParam, req.params);
    const body = parse(ArticleUpdate, req.body);
    return db.asActor(actor, async (tx) => {
      const before = (await tx.query('SELECT * FROM editorial_articles WHERE id = $1', [id])).rows[0];
      if (!before) throw notFound();
      if (body.creations) await setArticleCreations(tx, id, body.creations);
      const creationIds = (await tx.query('SELECT creation_id FROM editorial_creations WHERE article_id = $1', [id])).rows.map((r) => r.creation_id);
      const hero = body.heroAssetId !== undefined ? body.heroAssetId : before.hero_asset_id;
      await assertHero(tx, hero, creationIds);
      await tx.query(
        `UPDATE editorial_articles SET slug = coalesce($2, slug), title = coalesce($3, title), summary = coalesce($4, summary),
                body = coalesce($5, body), hero_asset_id = $6, state = coalesce($7, state) WHERE id = $1`,
        [id, body.slug ?? null, body.title ?? null, body.summary ?? null, body.body ?? null, hero, body.state ?? null],
      );
      await audit(tx, { actorId: actor.userId, action: 'editorial.updated', objectType: 'editorial', objectId: id, metadata: { fields: Object.keys(body), state: body.state } });
      return { article: mapArticle((await tx.query(`${ARTICLE_SELECT} WHERE a.id = $1`, [id])).rows[0]), creations: await articleCreations(tx, id) };
    });
  });

  // Manual curation for the "추천" feed.
  app.patch('/admin/creations/:id/feature', async (req) => {
    const actor = requireRole(req, 'moderator', 'admin');
    const { id } = parse(IdParam, req.params);
    const { featured } = parse(FeatureBody, req.body);
    return db.asActor(actor, async (tx) => {
      const { rows } = await tx.query(
        `UPDATE creations SET featured_at = CASE WHEN $2 THEN now() ELSE NULL END
          WHERE id = $1 AND (NOT $2 OR (lifecycle_status = 'active' AND visibility = 'public')) RETURNING featured_at`,
        [id, featured],
      );
      if (!rows[0]) throw new HttpError(422, 'not_featurable', '공개 중인 작품만 추천할 수 있어요.');
      await audit(tx, { actorId: actor.userId, action: featured ? 'creation.featured' : 'creation.unfeatured', objectType: 'creation', objectId: id });
      return { featuredAt: rows[0].featured_at };
    });
  });
}
