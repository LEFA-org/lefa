// Media Lab 결과를 계정에 보관하기 (ML-027 · API-10 · D-07): "Save to my account" · "Delete from my account". 규칙 · 한도는 lib/media-outputs.
// 받기는 GET /api/media/outputs/:id/download (routes/media-output). MEDIA_LAB_V2가 꺼져 있으면 server.ts가 이 모듈을 열지 않는다
// Studio IA v2 S7: 보관한 결과를 내 작품에 적용 ("Use as cover" · "Add to gallery") — 고치는 쪽에만 쓴다 (공개본은 작품의 Publish changes)
import { getViewer } from '@api/lib/auth';
import * as x from '@api/lib/media-outputs';
import type { PostKind } from '@api/lib/media-post-start';
import { revalidatePath } from '@api/request';

export type { ApplyResult, PostStartResult, SaveResult, SavedOutput } from '@api/lib/media-outputs';
export type { PostKind } from '@api/lib/media-post-start';

/** 다 된 내보내기의 파일을 올린다 (form 'file') */
export async function saveOutput(jobId: string, form: FormData): Promise<x.SaveResult> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.', code: 'not_found' };
  const r = await x.saveOutput(v.id, jobId, form);
  if ('ok' in r) revalidatePath('/studio/media');
  return r;
}

export async function deleteOutput(id: string) {
  const v = await getViewer(); if (!v) return { error: 'Log in first.', code: 'not_found' as const };
  const r = await x.deleteOutput(v.id, id);
  if ('ok' in r) revalidatePath('/studio/media');
  return r;
}

/** 결과를 작품에 (as: 'cover' | 'gallery'). expectCover: 누를 때 본 표지 (null = 표지 없음) — 다른 탭이 바꿨으면 COVER_CHANGED, 아무것도 쓰지 않는다. 두 번 눌러도 사진은 하나 */
export async function applyOutput(outputId: string, workId: string, as: 'cover' | 'gallery', expectCover?: string | null): Promise<x.ApplyResult> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.', code: 'NOT_FOUND' };
  const r = await x.applyOutputToWork(v.id, outputId, workId, as, expectCover === undefined ? undefined : typeof expectCover === 'string' ? expectCover : null);
  if ('ok' in r) { revalidatePath(`/studio/projects/${workId}`); revalidatePath('/studio/media'); }
  return r;
}

/** 결과로 글쓰기: 보관한 결과를 내 media로 옮기고 그것이 붙은 새 글 화면 주소를 돌려준다 (kind: 'progress' | 'showcase' | 'general'). 글은 만들지 않는다 — 공개는 글 화면에서 사용자가 한다 */
export async function startPost(outputId: string, kind: PostKind): Promise<x.PostStartResult> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.', code: 'NOT_FOUND' };
  return x.startPostFromOutput(v.id, outputId, kind);
}
