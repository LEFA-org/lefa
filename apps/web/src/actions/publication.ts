// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/publication.ts를 부른다)
import type * as M from '@api/actions/publication';
import { rpc } from '@/lib/api';
export const { submit, submitCreator, cancel, narrow, withdraw, releaseHold, releaseProfileHold } = rpc<typeof M>('publication');
