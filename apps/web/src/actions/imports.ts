// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/imports.ts를 부른다)
import type * as M from '@api/actions/imports';
import { rpc } from '@/lib/api';
export type { ImportResult, GroupInput, ReviewInput } from '@api/actions/imports';
export const { createImport, addImportFiles, startFetch, saveSelection, autoGroup, saveOrganization, createDrafts, retryImport, cancelImport, deleteImport, clearImportFiles } = rpc<typeof M>('imports');
