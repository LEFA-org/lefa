// Photo Mode 촬영 결과 (S-B · 0066): 저장 · 지우기 · 작품에 사용. 규칙 · 한도는 lib/photo-results — 주인만, 남의 것은 NOT_FOUND.
// PHOTO_MODE가 꺼져 있으면 server.ts가 이 모듈을 열지 않는다 (액션도 404). 화면 데이터(목록)는 로더 photo-results
import { getViewer } from '@api/lib/auth';
import * as p from '@api/lib/photo-results';
import { revalidatePath } from '@api/request';

export type { ApplyOutcome, DeleteOutcome, PhotoError, PhotoResultView, SaveInput, SaveOutcome } from '@api/lib/photo-results';
const SIGNED_OUT: p.PhotoError = { error: 'Log in first.', code: 'NOT_FOUND' };

/**
 * 촬영한 사진 저장 (비공개). form('file') = 브라우저가 그린 PNG · JPEG, input = { requestId, revisionId, snapshot, source? }.
 * requestId는 촬영 때 만든 것 — 저장을 다시 시도할 때도 같은 값이면 결과는 하나다 (replayed). 20 MB를 넘으면 code TOO_LARGE와 retry.maxLongSide
 */
export async function savePhotoResult(workId: string, input: p.SaveInput, form: FormData): Promise<p.SaveOutcome> {
  const v = await getViewer(); if (!v) return SIGNED_OUT;
  const r = await p.savePhotoResult(v.id, workId, input, form?.get?.('file'));
  if ('ok' in r && !r.replayed) revalidatePath(`/studio/projects/${workId}`);
  return r;
}

/** 지우기. 작품에서 쓰는 동안은 code IN_USE와 usedIn(표지 · 갤러리 · 공개본)을 돌려주고 아무것도 지우지 않는다 */
export async function deletePhotoResult(id: string): Promise<p.DeleteOutcome> {
  const v = await getViewer(); if (!v) return SIGNED_OUT;
  const r = await p.deletePhotoResult(v.id, id);
  if ('ok' in r) revalidatePath('/studio/projects');
  return r;
}

/**
 * 작품에 쓴다. as: 'cover'(대표로 — 한 장) · 'gallery'(갤러리에 — 한 장 또는 N장). expect = 누를 때 본 갤러리 상태(로더의 work.rev) — 그사이 바뀌었으면 GALLERY_CHANGED.
 * 공개 작품은 편집본에만 반영된다 (응답의 published · pendingPublish) — 공개본은 기존 Publish changes로
 */
export async function applyPhotoResults(workId: string, resultIds: string[], as: 'cover' | 'gallery', expect?: string | null): Promise<p.ApplyOutcome> {
  const v = await getViewer(); if (!v) return SIGNED_OUT;
  const r = await p.applyPhotoResults(v.id, workId, resultIds, as, expect === null ? undefined : expect);
  if ('ok' in r && !r.replayed) { revalidatePath(`/studio/projects/${workId}`); revalidatePath(`/projects/${workId}`); }
  return r;
}
