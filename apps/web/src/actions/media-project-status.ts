// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/media-project-status.ts를 부른다)
import type * as M from '@api/actions/media-project-status';
import { rpc } from '@/lib/api';
export const { archiveMediaProject } = rpc<typeof M>('media-project-status');
