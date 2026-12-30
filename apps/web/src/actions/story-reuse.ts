// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/story-reuse.ts를 부른다)
import type * as M from '@api/actions/story-reuse';
import { rpc } from '@/lib/api';
export const { storyReuseScenes, makeFromScenes } = rpc<typeof M>('story-reuse');
