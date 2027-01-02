// 만든 파일 — apps/api/src/actions/cbt-apply.ts를 부른다 (CBT_APPLY_ENABLED=1이 아니면 서버에 액션이 없다)
import type * as M from '@api/actions/cbt-apply';
import { rpc } from '@/lib/api';
export const { apply, requestStatusLink, withdraw } = rpc<typeof M>('cbt-apply');
