import { requireStaff } from '@api/lib/auth';
import * as o from '@api/lib/media-ops';
import type { LoadArgs } from '@api/wire';

export const OPS_MEDIA_VIEWS = ['jobs', 'projects', 'uploads', 'usage'] as const;
export type OpsMediaView = (typeof OPS_MEDIA_VIEWS)[number];

// Ops › Media (IA-22 · N-13): staff만 (아니면 404). ?view=jobs(기본) · projects · uploads · usage, 거르기는 주소에. 계정은 핸들만, 프로젝트는 id · 상태 · 크기 · 개수만
export async function load({ sp }: LoadArgs) {
  await requireStaff();
  const view: OpsMediaView = OPS_MEDIA_VIEWS.find((v) => v === sp.view) ?? 'jobs';
  if (view === 'projects') { const f = o.projectFilters(sp); return { view, projects: { f, ...(await o.opsMediaProjects(f)) } } as const; }
  if (view === 'uploads') { const f = o.uploadFilters(sp); return { view, uploads: { f, ...(await o.opsMediaUploads(f)) } } as const; }
  if (view === 'usage') return { view, usage: await o.opsMediaUsage(o.USAGE_DAYS.find((d) => String(d) === sp.days) ?? 30) } as const;
  const f = o.jobFilters(sp);
  return { view, jobs: { f, ...(await o.opsMediaJobs(f)) } } as const;
}
