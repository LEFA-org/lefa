import { requireViewer } from '@api/lib/auth';
import { listBrands } from '@api/lib/media-brands';
import { loadProjectSnapshot } from '@api/lib/media-project-save';
import { healthOf, projectState } from '@api/lib/media-project-status';
import { mediaV2On } from '@api/lib/media-v2';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

// Media Lab v2 · 편집기 (D4 MLE01 · MLM03): 프로젝트 + 장면 그래프 + revision(다음 저장의 기준). 주인만 — 남의 · 없는 프로젝트는 똑같이 404. 꺼져 있으면 404
// state: 위 막대에 보이는 프로젝트 상태 (lib/media-project-status)
export async function load({ params }: LoadArgs) {
  if (!mediaV2On()) notFound();
  const v = await requireViewer(`/studio/media/projects/${params.id ?? ''}/edit`);
  const r = await loadProjectSnapshot(v.id, params.id ?? '');
  if (!r) notFound();
  const { project, snapshot, revision, stored, issues } = r!;
  // brands: Scene · Text 패널의 "Apply brand" (내 프리셋)
  return { project, state: projectState(project, healthOf(project)), snapshot, revision, stored, issues, brands: await listBrands(v.id) };
}
