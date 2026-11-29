// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/social.ts를 부른다)
import type * as M from '@api/actions/social';
import { rpc } from '@/lib/api';
export type { Toggle } from '@api/actions/social';
export const { toggleLike, toggleSave, toggleFollow, toggleCommentLike } = rpc<typeof M>('social');
