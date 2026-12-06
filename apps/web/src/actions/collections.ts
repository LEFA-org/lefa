// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/collections.ts를 부른다)
import type * as M from '@api/actions/collections';
import { rpc } from '@/lib/api';
export type { CollectionState } from '@api/actions/collections';
export const { createCollection, updateCollection, reorderCollections, deleteCollection, projectCollections, setProjectCollections } = rpc<typeof M>('collections');
