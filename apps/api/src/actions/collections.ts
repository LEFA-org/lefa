// 컬렉션 (03-10) — lib/collections
import { getViewer } from '@api/lib/auth';
import * as c from '@api/lib/collections';
import { revalidatePath } from '@api/request';

export type CollectionState = { ok?: true; id?: string; error?: string; needLogin?: true } | undefined;
type Input = { name?: string; description?: string; visibility?: 'private' | 'public' };

/** 새 컬렉션. projectId를 주면 그 프로젝트를 바로 넣는다 (저장 팝오버의 "New collection") */
export async function createCollection(input: Input, projectId?: string): Promise<CollectionState> {
  const v = await getViewer(); if (!v) return { needLogin: true };
  const r = await c.createCollection(v.id, input);
  if ('error' in r) return r;
  if (projectId) { const mine = (await c.collectionsOf(v.id, { viewerId: v.id, projectId })).filter((x) => x.has).map((x) => x.id); await c.setProjectCollections(v.id, projectId, [...mine, r.id]); }
  revalidatePath('/library');
  return { ok: true, id: r.id };
}

export async function updateCollection(id: string, input: Input): Promise<CollectionState> {
  const v = await getViewer(); if (!v) return { needLogin: true };
  const r = await c.updateCollection(v.id, id, input); revalidatePath('/library');
  return 'error' in r ? r : { ok: true };
}

/** Library에서 컬렉션 순서를 바꾼다. 공개 컬렉션은 이 순서대로 프로필에 보인다 */
export async function reorderCollections(ids: string[]): Promise<CollectionState> {
  const v = await getViewer(); if (!v) return { needLogin: true };
  await c.setCollectionOrder(v.id, Array.isArray(ids) ? ids : []);
  revalidatePath('/library'); revalidatePath('/', 'layout');
  return { ok: true };
}

export async function deleteCollection(id: string): Promise<CollectionState> {
  const v = await getViewer(); if (!v) return { needLogin: true };
  const r = await c.deleteCollection(v.id, id); revalidatePath('/library');
  return 'error' in r ? r : { ok: true };
}

/** 저장 팝오버: 이 프로젝트가 든 내 컬렉션 */
export async function projectCollections(projectId: string): Promise<{ list: c.CollectionSummary[] } | { needLogin: true }> {
  const v = await getViewer(); if (!v) return { needLogin: true };
  return { list: await c.collectionsOf(v.id, { viewerId: v.id, projectId }) };
}

export async function setProjectCollections(projectId: string, ids: string[]): Promise<CollectionState> {
  const v = await getViewer(); if (!v) return { needLogin: true };
  const r = await c.setProjectCollections(v.id, projectId, Array.isArray(ids) ? ids.map(String) : []); revalidatePath('/library');
  return 'error' in r ? r : { ok: true };
}
