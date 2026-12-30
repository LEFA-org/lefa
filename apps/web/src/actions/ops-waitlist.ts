// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/ops-waitlist.ts를 부른다)
import type * as M from '@api/actions/ops-waitlist';
import { rpc } from '@/lib/api';
export const { confirmPhase, startCampaign, pauseCampaign, resumeCampaign, retryFailed, resolveUnknown } = rpc<typeof M>('ops-waitlist');
