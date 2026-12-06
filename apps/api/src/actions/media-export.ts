// Media Lab v2 내보내기 (MLX01 · MLS06 · MLS05): 프로젝트에서 시작 · 다시 하기 · 목록에서 지우기. 규칙은 lib/media-export-jobs.
// 진행 · 끝 · 실패 · 취소는 지금 Media Lab의 액션(actions/media)을 그대로 쓴다 (같은 media_jobs 줄). MEDIA_LAB_V2가 꺼져 있으면 server.ts가 이 모듈을 열지 않는다
import { getViewer } from '@api/lib/auth';
import * as x from '@api/lib/media-export-jobs';
import { revalidatePath } from '@api/request';

export type { ExportStartInput, ExportStartResult } from '@api/lib/media-export-jobs';

export async function startExport(input: x.ExportStartInput): Promise<x.ExportStartResult> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.', code: 'not_found' };
  const r = await x.startProjectExport(v.id, input);
  if ('ok' in r) revalidatePath('/studio/media');
  return r;
}

/** Try again (같은 설정, quality를 주면 그 화질로) */
export async function retryExport(jobId: string, quality?: string): Promise<x.ExportStartResult> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.', code: 'not_found' };
  const r = await x.retryProjectExport(v.id, jobId, { quality });
  if ('ok' in r) revalidatePath('/studio/media');
  return r;
}

export async function removeExport(jobId: string) {
  const v = await getViewer(); if (!v) return { error: 'Log in first.', code: 'not_found' as const };
  const r = await x.removeExport(v.id, jobId);
  if ('ok' in r) revalidatePath('/studio/media');
  return r;
}
