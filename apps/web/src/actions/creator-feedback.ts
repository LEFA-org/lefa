// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/creator-feedback.ts를 부른다)
import type * as M from '@api/actions/creator-feedback';
import { rpc } from '@/lib/api';
export const { sendFeedback, markFeedback } = rpc<typeof M>('creator-feedback');
