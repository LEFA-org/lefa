// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/user-feedback.ts를 부른다)
import type * as M from '@api/actions/user-feedback';
import { rpc } from '@/lib/api';
export const { sendUserFeedback, replyToFeedback, changeFeedbackStatus, changeFeedbackPriority } = rpc<typeof M>('user-feedback');
