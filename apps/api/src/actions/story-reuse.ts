// 저장한 3D 장면으로 영상 · 카드 · 사진 만들기 (D06). STORY_3D_ENABLED · Media Lab v2 중 하나라도 꺼져 있으면 app.ts가 이 모듈을 열지 않는다
import { getViewer } from '@api/lib/auth';
import * as x from '@api/lib/story-reuse';
import type { ReuseInput } from '@api/lib/story-reuse-config';

const LOGIN = { error: 'Log in first.', code: 'NOT_FOUND' as const };

export async function storyReuseScenes(workId: string) {
  const v = await getViewer(); if (!v) return LOGIN;
  return x.storyReuseScenes(v.id, workId);
}

export async function makeFromScenes(workId: string, input: ReuseInput) {
  const v = await getViewer(); if (!v) return LOGIN;
  return x.makeFromScenes(v.id, workId, input);
}
