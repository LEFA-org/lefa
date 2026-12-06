import { requireViewer } from '@api/lib/auth';
import { getJob, mediaWorks, usageFor } from '@api/lib/media-jobs';
import { exportSettingsOf } from '@api/lib/media-export-jobs';
import { mediaV2On } from '@api/lib/media-v2';
import { notFound, redirect } from '@api/request';
import type { LoadArgs } from '@api/wire';

// 만드는 중 · 다 됨 · 실패 (MED15 ~ 17 · MED19 · MEDM03 · MEDM04). 그리기는 시작한 탭이 한다 — 이 화면은 그 탭의 진행을 보이거나 결과를 내려받게 한다
export async function load({ params }: LoadArgs) {
  const v = await requireViewer(`/studio/media/${params.jobId ?? ''}`);
  const job = await getJob(v.id, params.jobId ?? '');
  if (!job) notFound();
  // Media Lab v2 내보내기는 그 프로젝트의 작업 화면에서 (MLS06)
  if (mediaV2On() && job!.mediaProjectId && exportSettingsOf(job!.settings)) redirect(`/studio/media/projects/${job!.mediaProjectId}/exports/${job!.id}`);
  const [work] = job!.work ? await mediaWorks(v.id, job!.work.id) : [];
  return { job: job!, work: work ?? null, usage: await usageFor(v.id), creator: v.displayName };
}
