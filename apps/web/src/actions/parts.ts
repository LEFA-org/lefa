// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/parts.ts를 부른다)
import type * as M from '@api/actions/parts';
import { rpc } from '@/lib/api';
export type { PartsState } from '@api/actions/parts';
export const { importParts, addPart, setPartQty, removePart, confirmPart, addProjectParts, createWantedFromProject, receiveWanted, deleteWanted, addToWanted, setReceived } = rpc<typeof M>('parts');
