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
  const preview = await templatePreviewModel(); // 샘플이 하나라도 있는지(hasSamples)도 이 값으로 — 같은 조건(SAMPLE_FROM)이라 질의는 한 번
  return { template, hasSamples: preview !== null, preview };
}
