// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/media-viewpoints.ts를 부른다)
import type * as M from '@api/actions/media-viewpoints';
import { rpc } from '@/lib/api';
export const { copyMediaViewpoints, compareMediaViewpointSource, reimportMediaViewpoints } = rpc<typeof M>('media-viewpoints');
