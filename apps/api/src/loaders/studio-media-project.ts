import { requireViewer } from '@api/lib/auth';
import { getProject, wizardWorks } from '@api/lib/media-projects';
import { mediaV2On } from '@api/lib/media-v2';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

// Media Lab v2 · 프로젝트 개요 (D4 MLS04). 주인만 — 남의 프로젝트 · 없는 프로젝트는 똑같이 404. 꺼져 있으면 경로 자체가 없다(404)
export async function load({ params }: LoadArgs) {
  if (!mediaV2On()) notFound();
  const v = await requireViewer(`/studio/media/projects/${params.id ?? ''}`);
  const project = await getProject(v.id, params.id ?? '');
  if (!project) notFound();
  // 연결할 수 있는 작품: 내 작품만
  const works = (await wizardWorks(v.id)).map((w) => ({ id: w.id, title: w.title }));
  return { project: project!, works, creator: v.displayName };
}
