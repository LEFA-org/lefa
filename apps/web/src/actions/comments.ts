// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/comments.ts를 부른다)
import type * as M from '@api/actions/comments';
import { rpc } from '@/lib/api';
export type { CommentResult } from '@api/actions/comments';
export const { addComment, deleteComment, editComment } = rpc<typeof M>('comments');
