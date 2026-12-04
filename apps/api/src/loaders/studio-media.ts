import { requireViewer } from '@api/lib/auth';
import { listJobs, usageFor } from '@api/lib/media-jobs';

// Studio › Media (MED10 · MED11 · MED18): 만든 것 목록 · 이번 달 사용량. 파일은 서버에 없다 — 목록의 내려받기는 그 기기의 브라우저 저장소에서
export async function load() {
  const v = await requireViewer('/studio/media');
  const jobs = await listJobs(v.id);
  return { jobs, usage: await usageFor(v.id), creator: v.displayName };
}
