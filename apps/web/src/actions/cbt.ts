// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/cbt.ts를 부른다)
import type * as M from '@api/actions/cbt';
import { rpc } from '@/lib/api';
export const { grant, find, revoke } = rpc<typeof M>('cbt');
