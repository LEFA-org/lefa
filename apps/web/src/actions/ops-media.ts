// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/ops-media.ts를 부른다)
import type * as M from '@api/actions/ops-media';
import { rpc } from '@/lib/api';
export const { cancelMediaJob, interruptMediaJob, cancelMediaConversion } = rpc<typeof M>('ops-media');
