import { sql } from 'drizzle-orm';
import { requireViewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { healthOf, projectState } from '@api/lib/media-project-status';
import { getProject, wizardWorks } from '@api/lib/media-projects';
import { mediaV2On } from '@api/lib/media-v2';
import { projectShared } from '@api/lib/visibility';
import { tourPanel } from '@api/lib/web-tours';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

// Media Lab v2 · 프로젝트 개요 (D4 MLS04). 주인만 — 남의 프로젝트 · 없는 프로젝트는 똑같이 404. 꺼져 있으면 경로 자체가 없다(404)
// state: 보이는 상태 (lib/media-project-status). workShared: 연결한 작품이 링크로 열리는지 (공개 · 링크 공개) — 아니면 MLST "Linked work is private"
export async function load({ params }: LoadArgs) {
  if (!mediaV2On()) notFound();
  const v = await requireViewer(`/studio/media/projects/${params.id ?? ''}`);
  const project = await getProject(v.id, params.id ?? '');
  if (!project) notFound();
  // 연결할 수 있는 작품: 내 작품만
  const mine = await wizardWorks(v.id);
  const works = mine.map((w) => ({ id: w.id, title: w.title }));
  const linked = project!.work ? mine.find((w) => w.id === project!.work!.id) : undefined;
  const workShared = linked ? (await db.execute(sql`select ${projectShared()} as shared from projects pr where pr.id = ${linked.id}`) as unknown as { shared: boolean }[])[0]!.shared : null;
  const tour = await tourPanel(v.id, project!.id); // 웹 투어 칸 (R05)
  return { tour: tour!, project: project!, state: projectState(project!, healthOf(project!)), works, workShared, creator: v.displayName };
}
