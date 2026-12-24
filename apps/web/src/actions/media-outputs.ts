// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/media-outputs.ts를 부른다)
import type * as M from '@api/actions/media-outputs';
import { rpc } from '@/lib/api';
export const { saveOutput, deleteOutput, applyOutput, startPost } = rpc<typeof M>('media-outputs');
