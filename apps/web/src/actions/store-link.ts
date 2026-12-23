// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/store-link.ts를 부른다)
import type * as M from '@api/actions/store-link';
import { rpc } from '@/lib/api';
export const { cheapestStore } = rpc<typeof M>('store-link');
