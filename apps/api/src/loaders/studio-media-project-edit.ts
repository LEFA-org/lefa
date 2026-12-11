import { requireViewer } from '@api/lib/auth';
import { showMediaTour } from '@api/lib/hints';
import { loadEditorData } from '@api/lib/media-editor-load';
import { mediaV2On } from '@api/lib/media-v2';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

// Media Lab v2 · 편집기 (D5 한 화면 — Template, ?mode=fine이면 Fine-tune): 프로젝트 + 장면 그래프 + revision(다음 저장의 기준) + 파일 · 스타일 제안 · 브랜드.
// 주인만 — 남의 · 없는 프로젝트는 똑같이 404. 꺼져 있으면 404. state: 위 막대에 보이는 프로젝트 상태 (lib/media-project-status)
export async function load({ params }: LoadArgs) {
  if (!mediaV2On()) notFound();
  const v = await requireViewer(`/studio/media/projects/${params.id ?? ''}/edit`);
  const r = await loadEditorData(v, params.id ?? '');
  if (!r) notFound();
  return { ...r!, tour: await showMediaTour(v.id) }; // tour: 처음 연 사람에게 둘러보기가 저절로 열린다 (한 번만)
}
