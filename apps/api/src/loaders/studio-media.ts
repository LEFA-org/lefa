import { requireViewer } from '@api/lib/auth';
import { hasSamples, listJobs, usageFor } from '@api/lib/media-jobs';
import { listProjects } from '@api/lib/media-projects';
import { mediaV2On } from '@api/lib/media-v2';
import type { LoadArgs } from '@api/wire';

// Studio › Media (MED10 · MED11 · MED18): 만든 것 목록 · 이번 달 사용량. 파일은 서버에 없다 — 목록의 내려받기는 그 기기의 브라우저 저장소에서
// Media Lab v2가 켜져 있으면 (D4 MLS01 · 01b · 01c) 내 프로젝트(?q 검색 · ?sort · ?status) + Exports 탭(?tab=exports, 지금의 작업 목록)
// hasSamples: 샘플 작품이 없으면 "Try a sample" · "Start from a sample"을 숨긴다
export async function load({ sp }: LoadArgs) {
  const v = await requireViewer('/studio/media');
  const [jobs, usage, samples] = [await listJobs(v.id), await usageFor(v.id), await hasSamples()];
  if (!mediaV2On()) return { v2: false as const, jobs, usage, creator: v.displayName, hasSamples: samples };
  const { projects, total, active } = await listProjects(v.id, { q: sp.q, sort: sp.sort, status: sp.status });
  return { v2: true as const, jobs, usage, creator: v.displayName, hasSamples: samples, projects, total, active, tab: sp.tab === 'exports' ? 'exports' as const : 'projects' as const };
}
