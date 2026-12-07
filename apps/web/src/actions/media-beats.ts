// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/media-beats.ts를 부른다)
import type * as M from '@api/actions/media-beats';
import { rpc } from '@/lib/api';
export const { setMediaAudioBeats } = rpc<typeof M>('media-beats');
