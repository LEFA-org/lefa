// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/media-project-save.ts를 부른다)
import type * as M from '@api/actions/media-project-save';
import { rpc } from '@/lib/api';
export const { saveMediaProjectSnapshot, saveMediaProjectAsCopy } = rpc<typeof M>('media-project-save');
