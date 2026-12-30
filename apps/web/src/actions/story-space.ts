// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/story-space.ts를 부른다)
import type * as M from '@api/actions/story-space';
import { rpc } from '@/lib/api';
export const { uploadSceneCapture, checkStorySpace } = rpc<typeof M>('story-space');
