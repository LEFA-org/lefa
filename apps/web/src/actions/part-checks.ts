// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/part-checks.ts를 부른다)
import type * as M from '@api/actions/part-checks';
import { rpc } from '@/lib/api';
export type { CheckState, EstimateCounts, EstimateState, PlanChoiceState } from '@api/actions/part-checks';
export const { checkPart, undoPart, dismissRefusedSync, estimateWorkCost, refreshWorkCost, setPartCondition, setAllPartConditions, clearPartConditions, setWorkPriceBasis } = rpc<typeof M>('part-checks');
