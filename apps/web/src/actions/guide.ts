// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/guide.ts를 부른다)
import type * as M from '@api/actions/guide';
import { rpc } from '@/lib/api';
export type { GuideState } from '@api/actions/guide';
export const { reportInstructions, setInstructionReportStatus, saveBuildRecord, deleteBuildRecord } = rpc<typeof M>('guide');
