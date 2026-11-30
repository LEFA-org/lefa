// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/support.ts를 부른다)
import type * as M from '@api/actions/support';
import { rpc } from '@/lib/api';
export type { SupportState } from '@api/actions/support';
export const { contactLefa, replySupport, showMemberEmail } = rpc<typeof M>('support');
