// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/media.ts를 부른다)
import type * as M from '@api/actions/media';
import { rpc } from '@/lib/api';
export const { startMedia, retryMedia, mediaProgress, finishMedia, failMedia, interruptMedia, cancelMedia, mediaDownloaded, trySample } = rpc<typeof M>('media');
