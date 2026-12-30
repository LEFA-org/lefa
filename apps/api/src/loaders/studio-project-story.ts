import { requireViewer } from '@api/lib/auth';
import { creatorSpaceOn, story3dOn } from '@api/lib/creator-space';
import { storyRelated, storyStudio } from '@api/lib/story';
import { storyEdit } from '@api/lib/story-edit';
import { spaceEditor } from '@api/lib/story-space-server';
import { storyTourInfo } from '@api/lib/story-tour';
import { db } from '@api/lib/db';
import { ownRow, workDraft } from '@api/lib/work-draft';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

// 전시 구성 (S03 · S04, /studio/projects/:id/story). 작품 주인만 — 남의 작품은 404. CREATOR_SPACE_ENABLED가 꺼져 있으면 404
export async function load({ params }: LoadArgs) {
  if (!creatorSpaceOn()) notFound();
  const id = params.id ?? '';
  const v = await requireViewer(`/studio/projects/${id}/story`);
  const data = await storyStudio(v.id, id);
  if (!data) notFound();
  // 작품 제목은 고치는 쪽(초안)
  const row = await ownRow(db, v.id, id);
  if (row) data!.work.title = (await workDraft(row)).values.title as string;
  return {
    ...data!, related: await storyRelated(v.id, id, v.id), edit: await storyEdit(v.id, id), tour: await storyTourInfo(v.id, id),
    ...(story3dOn() && row ? { space: await spaceEditor(v.id, id, row) } : {}),
  };
}
