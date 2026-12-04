import { requireViewer } from '@api/lib/auth';
import { getJob, mediaWorks, usageFor } from '@api/lib/media-jobs';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

// 만드는 중 · 다 됨 · 실패 (MED15 ~ 17 · MED19 · MEDM03 · MEDM04). 그리기는 시작한 탭이 한다 — 이 화면은 그 탭의 진행을 보이거나 결과를 내려받게 한다
export async function load({ params }: LoadArgs) {
  const v = await requireViewer(`/studio/media/${params.jobId ?? ''}`);
  const job = await getJob(v.id, params.jobId ?? '');
  if (!job) notFound();
  const [work] = job!.work ? await mediaWorks(v.id, job!.work.id) : [];
  return { job: job!, work: work ?? null, usage: await usageFor(v.id), creator: v.displayName };
}
