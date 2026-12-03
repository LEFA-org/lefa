// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/auth.ts를 부른다)
import type * as M from '@api/actions/auth';
import { rpc } from '@/lib/api';
export type { FormState } from '@api/actions/auth';
export const { signup, checkHandleAvailable, login, logout, requestReset, resetPassword, appealSuspension } = rpc<typeof M>('auth');
