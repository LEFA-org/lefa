// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/moderation.ts를 부른다)
import type * as M from '@api/actions/moderation';
import { rpc } from '@/lib/api';
export type { ModState } from '@api/actions/moderation';
export const { assignToMe, decideReports, restoreItem, decideAppealAs, appealDecision } = rpc<typeof M>('moderation');
