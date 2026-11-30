// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/plans.ts를 부른다)
import type * as M from '@api/actions/plans';
import { rpc } from '@/lib/api';
export type { PlanState } from '@api/actions/plans';
export const { startPlan } = rpc<typeof M>('plans');
