// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/entitlements.ts를 부른다)
import type * as M from '@api/actions/entitlements';
import { rpc } from '@/lib/api';
export const { grantBenefit, revokeBenefit } = rpc<typeof M>('entitlements');
