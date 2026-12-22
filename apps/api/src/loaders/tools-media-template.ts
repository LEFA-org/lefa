import { hasSamples } from '@api/lib/media-jobs';
import { templatePreviewModel } from '@api/lib/media-tplpreview';
import { mediaV2On } from '@api/lib/media-v2';
import { mediaTemplate, movedTemplate } from '@api/lib/media-templates-public';
import { notFound, redirect } from '@api/request';
import type { LoadArgs } from '@api/wire';

// Media Lab › Templates › 상세 (MLP03 · IA-03): 장면 · 필요한 것 · 결과 형식. 없는 slug · MEDIA_LAB_V2가 꺼져 있으면 404.
// 샘플 작품이 없으면(hasSamples false) "Try it with the sample"을 숨긴다
export async function load({ params }: LoadArgs) {
  if (!mediaV2On()) notFound();
  // 지운 템플릿의 옛 주소는 옮겨 간 템플릿으로 (템플릿 통합 A — 옛 링크가 404가 되지 않게)
  const moved = movedTemplate(params.slug);
  if (moved) redirect(`/tools/media/templates/${moved}`, { permanent: true });
  const template = mediaTemplate(params.slug);
  if (!template) notFound();
  // 샘플이 있는지(버튼을 보일지)는 늘 실제 질의 (싼 질의 — 캐시하지 않는다). 무거운 미리보기 데이터만 짧게 캐시
  const [has, preview] = await Promise.all([hasSamples(), templatePreviewModel()]);
  return { template, hasSamples: has, preview };
}
