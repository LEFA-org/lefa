import { requireViewer } from '@api/lib/auth';
import { story3dOn } from '@api/lib/creator-space';
import { hasReuseScenes } from '@api/lib/story-reuse';
import { hasSamples, listJobs, usageFor } from '@api/lib/media-jobs';
import { NO_HEALTH, isStateFilter, matchesFilter, projectHealth, projectState } from '@api/lib/media-project-status';
import { linkedWorks, listProjects, ownedWork } from '@api/lib/media-projects';
import { outputSpace, savedOutputs } from '@api/lib/media-outputs';
import { formatOf, isMediaFormat } from '@api/lib/media-recommend';
import { mediaV2On } from '@api/lib/media-v2';
import type { LoadArgs } from '@api/wire';

// Studio › Media (MED10 · MED11 · MED18): 만든 것 목록 · 이번 달 사용량. 파일은 서버에 없다 — 목록의 내려받기는 그 기기의 브라우저 저장소에서
// Media Lab v2가 켜져 있으면 (D4 MLS01 · 01b · 01c) 내 프로젝트(?q 검색 · ?sort · ?status) + Exports 탭(?tab=exports, 지금의 작업 목록)
// ?status: 보이는 상태(lib/media-project-status)로 거른다 — draft · attention · exported · archived. 없으면 보관한 것만 빼고 모두
// hasSamples: 샘플 작품이 없으면 "Try a sample" · "Start from a sample"을 숨긴다
// ?work=<작품> (Studio IA v2 S6): 그 작품에 이어진 프로젝트 · 그 작품으로 만든 결과만. 내 작품이 아니면(남의 것 · 없는 것) 필터를 무시한다 — 이름을 돌려주지 않는다.
//   works: 필터에 고를 수 있는 작품(내 프로젝트가 이어진 내 작품) — 고른 작품에 아직 프로젝트가 없어도 넣어 둔다
export async function load({ sp }: LoadArgs) {
  const v = await requireViewer('/studio/media');
  const [jobs, usage, samples] = [await listJobs(v.id), await usageFor(v.id), await hasSamples()];
  if (!mediaV2On()) return { v2: false as const, jobs, usage, creator: v.displayName, hasSamples: samples };
  const filter = isStateFilter(sp.status) ? sp.status : null;
  const [work, linked] = await Promise.all([sp.work ? ownedWork(v.id, sp.work) : null, linkedWorks(v.id)]);
  const works = work && !linked.some((w) => w.id === work.id) ? [work, ...linked] : linked;
  const exportsTab = sp.tab === 'exports'; const format = isMediaFormat(sp.format) ? sp.format : null;
  // 결과 탭에는 검색 칸이 없다 — 결과의 형식을 알려면 검색어로 거르지 않은 프로젝트가 필요하다
  const { projects: all, total, active } = await listProjects(v.id, { q: exportsTab ? undefined : sp.q, sort: sp.sort, work: work?.id });
  const health = await projectHealth(v.id, all.map((p) => p.id));
  const cards = all.map((p) => ({ ...p, state: projectState(p, health.get(p.id) ?? NO_HEALTH) }));
  const projects = cards.filter((p) => matchesFilter(p, filter) && (!format || formatOf(p) === format));
  const archived = cards.filter((p) => p.status === 'archived').length;
  const saved = await savedOutputs(v.id, jobs.map((j) => j.id)); const space = await outputSpace(v.id); // 계정에 보관한 사본 (ML-027)
  // 결과도 그 작품 것만: 그 작품의 모델로 만든 것 · 그 작품에 이어진 프로젝트에서 만든 것
  const mine = new Set(all.map((p) => p.id));
  const inWork = work ? jobs.filter((j) => j.work?.id === work.id || (j.mediaProjectId !== null && mine.has(j.mediaProjectId))) : jobs;
  const formats = new Map(all.map((p) => [p.id, formatOf(p)]));
  const results = format ? inWork.filter((j) => (formats.get(j.mediaProjectId ?? '') ?? (j.kind === 'image' ? 'photo' : 'video')) === format) : inWork;
  // 저장한 3D 장면으로 만들기 (D06): 작품을 고른 화면에만, 장면이 있을 때만 키가 생긴다
  const reuse = !!work && story3dOn() && await hasReuseScenes(work.id);
  return { ...(reuse ? { reuse: true } : {}), v2: true as const, saved, space, jobs: results, work, works, usage, creator: v.displayName, hasSamples: samples, projects, total, archived, filter, format, active, tab: exportsTab ? 'exports' as const : 'projects' as const };
}
