import { sql } from 'drizzle-orm';
import type { Viewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { listBrands } from '@api/lib/media-brands';
import { loadProjectSnapshot } from '@api/lib/media-project-save';
import { healthOf, projectState } from '@api/lib/media-project-status';
import { photoModeOn } from '@api/lib/photo-mode';
import { photoSourceOf } from '@api/lib/photo-image-project';

export type EditorFile = { kind: 'model' | 'image' | 'video' | 'audio'; name: string; url: string | null; revisionId: string | null; durationS?: number | null; poster?: string | null;
  /** 사진의 크기 (실물 창작자 P1 — 모양이 다른 사진을 알린다). 모르면 없다 */
  width?: number | null; height?: number | null };

// Media Lab v2 편집기 한 화면 (D5 — Template · Fine-tune 두 모드)이 읽는 것. 주인만: 남의 · 없는 프로젝트는 null (부르는 쪽이 404)
// 스냅샷 + revision(자동 저장의 기준) + 위 막대의 상태 + 미리보기 · Template 모드가 쓰는 파일 (스냅샷의 자산 id → 모델 버전 · 사진 주소) + 스타일 제안 + 브랜드 프리셋
export async function loadEditorData(v: Viewer, projectId: unknown) {
  const r = await loadProjectSnapshot(v.id, projectId);
  if (!r) return null;
  const { project, revision, stored, issues } = r;
  let snapshot = r.snapshot;
  // 처음 열 때: 창작자 이름은 내 이름으로 채워 둔다 (바꾸거나 끌 수 있다)
  if (!stored && !snapshot.work.creator) snapshot = { ...snapshot, work: { ...snapshot.work, creator: v.displayName } };
  // 모델이 준비됐는지는 고정한 버전의 지금 상태로 본다 (파일 행의 status는 만들 때의 것 — 변환 중에 만든 프로젝트 · 올린 모델은 'pending'으로 남는다)
  const models = project.model?.state !== 'ready' ? [] : await db.execute(sql`select a.id, a.revision_id from media_project_assets a
    where a.project_id = ${project.id} and a.kind = 'model' and a.revision_id is not null`) as unknown as { id: string; revision_id: string }[];
  const files: Record<string, EditorFile> = {};
  for (const m of models) files[m.id] = { kind: 'model', name: project.model?.title ?? '', url: null, revisionId: m.revision_id };
  for (const a of project.assets) if (a.status === 'ready') files[a.id] = { kind: a.kind, name: a.name, url: a.url, revisionId: null, ...(a.kind === 'video' ? { durationS: a.durationS, poster: a.poster ?? null } : {}), ...(a.kind === 'image' && a.width && a.height ? { width: a.width, height: a.height } : {}) };
  // 스타일 제안 (영상 연출 3.3): 모델이 나온 작품의 분류 · 태그 — 내 작품이거나 공개 샘플이다 (프로젝트에 붙은 모델 버전으로만 찾는다)
  const [work] = await db.execute(sql`select pr.category, pr.tags from media_project_assets a join revisions rv on rv.id = a.revision_id join projects pr on pr.id = rv.project_id
    where a.project_id = ${project.id} and a.kind = 'model' order by a.position limit 1`) as unknown as { category: string; tags: string[] }[];
  const styleHints = { category: work?.category || null, tags: work?.tags ?? [] };
  // brands: "Use this kit" (내 프리셋)
  // 촬영 사진에서 온 이미지(D30): "3D 촬영에서 가져왔어요" 카드 요약. PHOTO_MODE가 꺼져 있으면 항상 null (옛 화면 그대로)
  const photoSource = photoModeOn() && project.kind === 'image' ? await photoSourceOf(v.id, project.id) : null;
  return { project, state: projectState(project, healthOf(project)), snapshot, revision, stored, issues, files, brands: await listBrands(v.id), styleHints, photoSource };
}
