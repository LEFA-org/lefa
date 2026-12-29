// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/story-edit.ts를 부른다)
import type * as M from '@api/actions/story-edit';
import { rpc } from '@/lib/api';
export type { StoryEditState } from '@api/actions/story-edit';
export const { linkStorySeries, createStorySeries } = rpc<typeof M>('story-edit');
