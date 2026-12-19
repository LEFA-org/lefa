import { requireViewer } from '@api/lib/auth';
import { loadEditorData } from '@api/lib/media-editor-load';
import { mediaV2On } from '@api/lib/media-v2';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

// Media Lab v2 · Quick Create의 데이터 경로. 화면(/quick)은 이제 편집기(/edit, Template 모드)로 넘어간다 — 같은 데이터(loadEditorData)에서 예전 모양 그대로 돌려준다.
// 주인만 — 남의 프로젝트 · 없는 프로젝트는 똑같이 404. 꺼져 있으면 404
export async function load({ params }: LoadArgs) {
  if (!mediaV2On()) notFound();
  const v = await requireViewer(`/studio/media/projects/${params.id ?? ''}/quick`);
  const r = await loadEditorData(v, params.id ?? '');
  if (!r) notFound();
  const { project, snapshot, revision, files, brands, styleHints, photoSource } = r!;
  return { project, snapshot, revision, files, brands, styleHints, photoSource };
}
