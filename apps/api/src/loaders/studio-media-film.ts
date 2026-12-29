import { requireViewer } from '@api/lib/auth';
import { loadEditorData } from '@api/lib/media-editor-load';
import { isFilmSlug } from '@api/lib/media-film-config';
import { mediaV2On } from '@api/lib/media-v2';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

// Media Lab · 영상 프리셋의 결과 화면 (시안 7-11 ~ 7-13). 편집기와 같은 데이터 — 주인만, 프리셋 작업이 아니면 404
export async function load({ params }: LoadArgs) {
  if (!mediaV2On()) notFound();
  const v = await requireViewer(`/studio/media/projects/${params.id ?? ''}/film`);
  const r = await loadEditorData(v, params.id ?? '');
  if (!r || !isFilmSlug(r.snapshot.templateSlug)) notFound();
  const { project, snapshot, revision, files } = r!;
  return { project, snapshot, revision, files };
}
