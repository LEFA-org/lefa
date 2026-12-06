// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/media-export.ts를 부른다)
import type * as M from '@api/actions/media-export';
import { rpc } from '@/lib/api';
export const { startExport, retryExport, removeExport } = rpc<typeof M>('media-export');
