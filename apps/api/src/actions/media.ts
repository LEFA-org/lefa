// Media Lab (S2 · MED-01 ~ 07 · GLB-07): 브라우저가 이미지 · 영상을 만들기 전에 자리를 잡고(한도), 만드는 동안 알리고, 끝을 알린다 (lib/media-jobs)
import { getViewer } from '@api/lib/auth';
import * as m from '@api/lib/media-jobs';
import { revalidatePath } from '@api/request';

export type { StartInput, StartResult, JobResult, SampleResult, ActiveJob } from '@api/lib/media-jobs';
const SIGNED_OUT = { error: 'Log in first.', code: 'gone' } as const;

/** 시작: 한도 · 한 번에 하나를 서버가 확인하고 일회용 토큰을 준다 */
export async function startMedia(input: m.StartInput): Promise<m.StartResult> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.', code: 'not_found' };
  const r = await m.startJob(v.id, input);
  if ('ok' in r) revalidatePath('/studio/media');
  return r;
}

/** "Try again": 멈춘 · 실패한 작업과 같은 설정으로 새로 시작 (서버가 그 작업의 설정을 읽어 startMedia와 같은 확인을 거친다) */
export async function retryMedia(jobId: string): Promise<m.StartResult> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.', code: 'not_found' };
  const r = await m.retryJob(v.id, jobId);
  if ('ok' in r) revalidatePath('/studio/media');
  return r;
}

export async function mediaProgress(token: string, progress: number): Promise<m.JobResult> {
  const v = await getViewer(); if (!v) return SIGNED_OUT;
  return m.heartbeat(v.id, token, progress);
}

export async function finishMedia(token: string, out: m.FinishInput): Promise<m.JobResult> {
  const v = await getViewer(); if (!v) return SIGNED_OUT;
  return m.finishJob(v.id, token, out);
}

export async function failMedia(token: string, reason: string): Promise<m.JobResult> {
  const v = await getViewer(); if (!v) return SIGNED_OUT;
  return m.failJob(v.id, token, reason);
}

export async function interruptMedia(token: string): Promise<m.JobResult> {
  const v = await getViewer(); if (!v) return SIGNED_OUT;
  return m.interruptJob(v.id, token);
}

export async function cancelMedia(jobId: string): Promise<m.JobResult> {
  const v = await getViewer(); if (!v) return SIGNED_OUT;
  return m.cancelJob(v.id, jobId);
}

export async function mediaDownloaded(jobId: string): Promise<m.JobResult> {
  const v = await getViewer(); if (!v) return SIGNED_OUT;
  return m.downloaded(v.id, jobId);
}

/** 로그인 없이 샘플로 한 번 (하루 횟수 안에서) */
export async function trySample(projectId: string, kind: 'image' | 'video'): Promise<m.SampleResult> {
  const v = await getViewer();
  return m.startSampleTry(v?.id ?? null, projectId, kind);
}
