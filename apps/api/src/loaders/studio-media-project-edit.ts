import { requireViewer } from '@api/lib/auth';
import { hintOpen, showMediaTour } from '@api/lib/hints';
import { loadEditorData } from '@api/lib/media-editor-load';
import { wizardWorks } from '@api/lib/media-projects';
import { mediaAssemblyV1On, mediaTemplatesV3On, mediaV2On } from '@api/lib/media-v2';
import { findTemplate, retiredTemplateOf } from '@api/lib/media-scene/templates';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

// Media Lab v2 · 편집기 (D5 한 화면 — Template, ?mode=fine이면 Fine-tune): 프로젝트 + 장면 그래프 + revision(다음 저장의 기준) + 파일 · 스타일 제안 · 브랜드.
// 주인만 — 남의 · 없는 프로젝트는 똑같이 404. 꺼져 있으면 404. state: 위 막대에 보이는 프로젝트 상태 (lib/media-project-status)
export async function load({ params }: LoadArgs) {
  if (!mediaV2On()) notFound();
  const v = await requireViewer(`/studio/media/projects/${params.id ?? ''}/edit`);
  const r = await loadEditorData(v, params.id ?? '');
  if (!r) notFound();
  // moved: 지운 템플릿(템플릿 통합 A)으로 만든 옛 프로젝트 — 옮겨 간 템플릿의 이름과 함께 한 번만 알린다 (닫으면 users.dismissed_hints의 media_template_moved)
  const old = retiredTemplateOf(r!.snapshot.templateSlug);
  const moved = old && (await hintOpen(v.id, 'media_template_moved')) ? { from: old.name, to: findTemplate(old.to)!.name, removed: old.removed } : null;
  // works: 작업에 작품이 없을 때 웹 투어를 넣을 작품을 고른다
  const works = r!.project.work ? [] : (await wizardWorks(v.id)).map((w) => ({ id: w.id, title: w.title }));
  return { ...r!, works, tour: await showMediaTour(v.id), moved, templatesV3: mediaTemplatesV3On(), assemblyV1: mediaAssemblyV1On() }; // tour: 처음 연 사람에게 둘러보기가 저절로 열린다 (한 번만)
}
