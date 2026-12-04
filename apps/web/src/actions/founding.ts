// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/founding.ts를 부른다)
import type * as M from '@api/actions/founding';
import { rpc } from '@/lib/api';
export const { applyFounding, withdrawFounding, watchFoundingRound, assignApplication, decideApplication, closeFoundingRound } = rpc<typeof M>('founding');
