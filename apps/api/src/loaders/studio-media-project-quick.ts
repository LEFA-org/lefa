import { sql } from 'drizzle-orm';
import { requireViewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { listBrands } from '@api/lib/media-brands';
import { loadProjectSnapshot } from '@api/lib/media-project-save';
import { mediaV2On } from '@api/lib/media-v2';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

// Media Lab v2 · Quick Create (D4 MLQ01 · MLM02). 주인만 — 남의 프로젝트 · 없는 프로젝트는 똑같이 404. 꺼져 있으면 경로 자체가 없다(404)
// 스냅샷 + revision(자동 저장의 기준) + 미리보기가 쓰는 파일 (스냅샷의 자산 id → 모델 버전 · 사진 주소)
export async function load({ params }: LoadArgs) {
  if (!mediaV2On()) notFound();
  const v = await requireViewer(`/studio/media/projects/${params.id ?? ''}/quick`);
  const r = await loadProjectSnapshot(v.id, params.id ?? '');
  if (!r) notFound();
  const { project, revision, stored } = r!;
  let snapshot = r!.snapshot;
  // 처음 열 때: 창작자 이름은 내 이름으로 채워 둔다 (바꾸거나 끌 수 있다)
  if (!stored && !snapshot.work.creator) snapshot = { ...snapshot, work: { ...snapshot.work, creator: v.displayName } };
  // 모델이 준비됐는지는 고정한 버전의 지금 상태로 본다 (파일 행의 status는 만들 때의 것 — 변환 중에 만든 프로젝트 · 올린 모델은 'pending'으로 남는다)
  const models = project.model?.state !== 'ready' ? [] : await db.execute(sql`select a.id, a.revision_id from media_project_assets a
    where a.project_id = ${project.id} and a.kind = 'model' and a.revision_id is not null`) as unknown as { id: string; revision_id: string }[];
  const files: Record<string, { kind: 'model' | 'image' | 'video' | 'audio'; name: string; url: string | null; revisionId: string | null; durationS?: number | null; poster?: string | null }> = {};
  for (const m of models) files[m.id] = { kind: 'model', name: project.model?.title ?? '', url: null, revisionId: m.revision_id };
  for (const a of project.assets) if (a.status === 'ready') files[a.id] = { kind: a.kind, name: a.name, url: a.url, revisionId: null, ...(a.kind === 'video' ? { durationS: a.durationS, poster: a.poster ?? null } : {}) };
  // 스타일 제안 (영상 연출 3.3): 모델이 나온 작품의 분류 · 태그 — 내 작품이거나 공개 샘플이다 (프로젝트에 붙은 모델 버전으로만 찾는다)
  const [work] = await db.execute(sql`select pr.category, pr.tags from media_project_assets a join revisions rv on rv.id = a.revision_id join projects pr on pr.id = rv.project_id
    where a.project_id = ${project.id} and a.kind = 'model' order by a.position limit 1`) as unknown as { category: string; tags: string[] }[];
  const styleHints = { category: work?.category || null, tags: work?.tags ?? [] };
  // brands: "Show in the video"의 브랜드 고르기 (내 프리셋)
  return { project, snapshot, revision, files, brands: await listBrands(v.id), styleHints };
}
