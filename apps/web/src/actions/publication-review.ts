// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/publication-review.ts를 부른다)
import type * as M from '@api/actions/publication-review';
import { rpc } from '@/lib/api';
export const { approve, reject, takeDown, externalDone } = rpc<typeof M>('publication-review');
