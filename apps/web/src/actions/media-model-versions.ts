// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/media-model-versions.ts를 부른다)
import type * as M from '@api/actions/media-model-versions';
import { rpc } from '@/lib/api';
export const { switchMediaProjectModel } = rpc<typeof M>('media-model-versions');
