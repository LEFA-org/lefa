// 전시 구성(S03)의 시리즈 연결. CREATOR_SPACE_ENABLED일 때만 있는 액션 (app.ts) — 주인만, 남의 것은 404
import { getViewer } from '@api/lib/auth';
import * as s from '@api/lib/story-edit';
import { notFound, revalidatePath } from '@api/request';

export type StoryEditState = { ok?: true; error?: string };

async function done(run: (userId: string) => Promise<s.LinkResult>): Promise<StoryEditState> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.' };
  const r = await run(v.id);
  if (r === 'missing') notFound();
  if ('ok' in r) revalidatePath('/', 'layout');
  return r;
}

export async function linkStorySeries(workId: string, seriesId: string, on: boolean): Promise<StoryEditState> {
  return done((userId) => s.linkSeries(userId, workId, seriesId, on));
}

export async function createStorySeries(workId: string, title: string, visibility: string): Promise<StoryEditState> {
  return done((userId) => s.createLinkedSeries(userId, workId, title, visibility));
}
