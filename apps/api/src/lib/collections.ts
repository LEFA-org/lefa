// 컬렉션 (03-10): 저장한 프로젝트를 이름 있는 묶음으로.
// - 기본 비공개. 공개(public)면 프로필과 /collections/:id에 보인다 — 그때도 보는 사람이 볼 수 있는 프로젝트만
// - 컬렉션에 넣으면 저장도 된다. 저장을 풀면 내 모든 컬렉션에서 빠진다. 컬렉션을 지워도 저장은 그대로
import { and, eq, inArray, sql } from 'drizzle-orm';
import { collectionItems, collections, profiles, saves } from '@lefa/db';
import { contentError } from './content-filter';
import { db } from './db';
import { liveCover } from './published-media';
import { galleryProjects } from './queries/projects';
import { blockedBetween, creatorJson, projectPublic, toCreator } from './queries/shared';

export const COLLECTION_LIMITS = { perUser: 100, items: 500, name: 60, description: 300 } as const;
const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

export type CollectionSummary = { id: string; name: string; description: string; visibility: 'private' | 'public'; count: number; covers: string[]; has?: boolean; updatedAt: string };

/** 내 컬렉션 (또는 남의 공개 컬렉션). projectId를 주면 그 프로젝트가 들어 있는지도 */
export async function collectionsOf(ownerId: string, o: { viewerId?: string | null; projectId?: string } = {}): Promise<CollectionSummary[]> {
  const mine = o.viewerId === ownerId;
  const rows = await db.execute(sql`
    select c.id, c.name, c.description, c.visibility, c.updated_at,
      (select count(*)::int from collection_items ci join projects pr on pr.id = ci.project_id where ci.collection_id = c.id and ${projectPublic()}) as count,
      (select coalesce(jsonb_agg(k), '[]') from (select m.storage_key as k from collection_items ci join projects pr on pr.id = ci.project_id join media m on m.id = ${liveCover()}
        where ci.collection_id = c.id and ${projectPublic()} order by ci.added_at desc limit 3) x) as covers
      ${o.projectId && isUuid(o.projectId) ? sql`, exists (select 1 from collection_items ci where ci.collection_id = c.id and ci.project_id = ${o.projectId}) as has` : sql``}
    from collections c where c.owner_id = ${ownerId} ${mine ? sql`` : sql`and c.visibility = 'public'`}
    order by c.updated_at desc`) as unknown as { id: string; name: string; description: string; visibility: 'private' | 'public'; updated_at: string; count: number; covers: string[]; has?: boolean }[];
  return rows.map((r) => ({ id: r.id, name: r.name, description: r.description, visibility: r.visibility, count: r.count, covers: r.covers.map((k) => `/files/${k}`), updatedAt: new Date(r.updated_at).toISOString(), ...(r.has !== undefined ? { has: r.has } : {}) }));
}

/** 컬렉션 하나: 비공개면 주인만. 프로젝트는 보는 사람이 볼 수 있는 것만 */
export async function collectionView(viewerId: string | null, id: string) {
  if (!isUuid(id)) return null;
  // 탈퇴한 사람의 컬렉션은 없는 것 (탈퇴할 때 지우지만, 그 전에 탈퇴한 계정의 것이 남아 있을 수 있다)
  const [c] = await db.execute(sql`select c.*, ${creatorJson(sql`c.owner_id`)} as owner from collections c join users u on u.id = c.owner_id where c.id = ${id} and u.deleted_at is null`) as unknown as { id: string; owner_id: string; name: string; description: string; visibility: 'private' | 'public'; owner: Parameters<typeof toCreator>[0] }[];
  if (!c || (c.visibility !== 'public' && c.owner_id !== viewerId)) return null;
  // 차단한 사이의 컬렉션은 보이지 않는다 (02-06)
  if (viewerId && c.owner_id !== viewerId) {
    const [b] = await db.execute(sql`select ${blockedBetween(viewerId, sql`${c.owner_id}::uuid`)} as blocked`) as unknown as { blocked: boolean }[];
    if (b?.blocked) return null;
  }
  const { items } = await galleryProjects(viewerId, { collectionId: id }, COLLECTION_LIMITS.items);
  return { id: c.id, name: c.name, description: c.description, visibility: c.visibility, owner: toCreator(c.owner), mine: c.owner_id === viewerId, items };
}

const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

export async function createCollection(ownerId: string, input: { name?: unknown; description?: unknown; visibility?: unknown }): Promise<{ id: string } | { error: string }> {
  const name = clean(input.name, COLLECTION_LIMITS.name);
  if (!name) return { error: 'Give the collection a name.' };
  const rude = contentError(name, clean(input.description, COLLECTION_LIMITS.description));
  if (rude) return { error: rude };
  const [{ n }] = await db.execute(sql`select count(*)::int as n from collections where owner_id = ${ownerId}`) as unknown as [{ n: number }];
  if (n >= COLLECTION_LIMITS.perUser) return { error: `You can have up to ${COLLECTION_LIMITS.perUser} collections.` };
  const [c] = await db.insert(collections).values({ ownerId, name, description: clean(input.description, COLLECTION_LIMITS.description), visibility: input.visibility === 'public' ? 'public' : 'private' }).returning({ id: collections.id });
  return { id: c!.id };
}

export async function updateCollection(ownerId: string, id: string, input: { name?: unknown; description?: unknown; visibility?: unknown }): Promise<{ ok: true } | { error: string }> {
  if (!isUuid(id)) return { error: 'That collection is gone.' };
  const set: Partial<typeof collections.$inferInsert> = { updatedAt: new Date() };
  // 부적절한 말: 고친 칸만 본다 (예전 이름 · 설명을 그대로 두고 저장하는 것은 막지 않는다)
  const [old] = await db.select({ name: collections.name, description: collections.description }).from(collections).where(and(eq(collections.id, id), eq(collections.ownerId, ownerId)));
  if (input.name !== undefined) { const name = clean(input.name, COLLECTION_LIMITS.name); if (!name) return { error: 'Give the collection a name.' }; if (name !== old?.name) { const rude = contentError(name); if (rude) return { error: rude }; } set.name = name; }
  if (input.description !== undefined) { set.description = clean(input.description, COLLECTION_LIMITS.description); if (set.description !== old?.description) { const rude = contentError(set.description); if (rude) return { error: rude }; } }
  if (input.visibility !== undefined) set.visibility = input.visibility === 'public' ? 'public' : 'private';
  const r = await db.update(collections).set(set).where(and(eq(collections.id, id), eq(collections.ownerId, ownerId))).returning({ id: collections.id });
  return r.length ? { ok: true } : { error: 'That collection is gone.' };
}

/** 컬렉션을 지운다 — 담긴 프로젝트의 저장은 그대로 */
export async function deleteCollection(ownerId: string, id: string): Promise<{ ok: true } | { error: string }> {
  if (!isUuid(id)) return { error: 'That collection is gone.' };
  const r = await db.delete(collections).where(and(eq(collections.id, id), eq(collections.ownerId, ownerId))).returning({ id: collections.id });
  return r.length ? { ok: true } : { error: 'That collection is gone.' };
}

/** 이 프로젝트가 들어갈 내 컬렉션을 정한다 (저장 팝오버). 하나라도 있으면 저장도 한다 */
export async function setProjectCollections(ownerId: string, projectId: string, ids: string[]): Promise<{ ok: true } | { error: string }> {
  if (!isUuid(projectId)) return { error: 'That project is gone.' };
  const mine = (await db.select({ id: collections.id }).from(collections).where(eq(collections.ownerId, ownerId))).map((c) => c.id);
  const want = [...new Set(ids)].filter((x) => mine.includes(x));
  await db.transaction(async (tx) => {
    if (mine.length) await tx.delete(collectionItems).where(and(eq(collectionItems.projectId, projectId), inArray(collectionItems.collectionId, mine), want.length ? sql`${collectionItems.collectionId} not in (${sql.join(want.map((x) => sql`${x}::uuid`), sql`, `)})` : sql`true`));
    for (const cid of want) {
      const [{ n }] = await tx.execute(sql`select count(*)::int as n from collection_items where collection_id = ${cid}`) as unknown as [{ n: number }];
      if (n >= COLLECTION_LIMITS.items) continue;
      await tx.insert(collectionItems).values({ collectionId: cid, projectId }).onConflictDoNothing();
      await tx.update(collections).set({ updatedAt: new Date() }).where(eq(collections.id, cid));
    }
    if (want.length) await tx.insert(saves).values({ userId: ownerId, targetKind: 'project', targetId: projectId }).onConflictDoNothing();
  });
  return { ok: true };
}

/** 저장을 풀면 내 모든 컬렉션에서도 뺀다 */
export async function dropFromMyCollections(ownerId: string, projectId: string) {
  await db.execute(sql`delete from collection_items ci using collections c where c.id = ci.collection_id and c.owner_id = ${ownerId} and ci.project_id = ${projectId}`);
}


/** 프로필에 보이는 컬렉션 순서 (Library에서 바꾼다). 순서에 없는 컬렉션은 뒤에 (byOrder) */
export async function collectionOrderOf(userId: string): Promise<string[]> {
  const [p] = await db.select({ order: profiles.collectionOrder }).from(profiles).where(eq(profiles.userId, userId));
  return p?.order ?? [];
}

/** 순서를 저장한다: 내 컬렉션만, 같은 것은 한 번만 */
export async function setCollectionOrder(userId: string, ids: string[]) {
  const want = [...new Set(ids.map(String))].filter(isUuid).slice(0, COLLECTION_LIMITS.perUser);
  const mine = new Set(want.length ? (await db.select({ id: collections.id }).from(collections).where(and(inArray(collections.id, want), eq(collections.ownerId, userId)))).map((r) => r.id) : []);
  await db.update(profiles).set({ collectionOrder: want.filter((id) => mine.has(id)) }).where(eq(profiles.userId, userId));
}
