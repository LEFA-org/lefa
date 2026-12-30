// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/waitlist.ts를 부른다)
import type * as M from '@api/actions/waitlist';
import { rpc } from '@/lib/api';
export const { join, requestManageLink, cancel, confirm } = rpc<typeof M>('waitlist');
