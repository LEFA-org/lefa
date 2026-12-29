// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/stories.ts를 부른다)
import type * as M from '@api/actions/stories';
import { rpc } from '@/lib/api';
export const { saveStory, saveStoryCopies, publishStory, unpublishStory, uploadStoryPhoto } = rpc<typeof M>('stories');
