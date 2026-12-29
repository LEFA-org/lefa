// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/work-draft.ts를 부른다)
import type * as M from '@api/actions/work-draft';
import { rpc } from '@/lib/api';
export const { saveWorkDraft, copyWork, publishWork, unpublishWork } = rpc<typeof M>('work-draft');
