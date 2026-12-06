import { hasSamples } from '@api/lib/media-jobs';
import { mediaV2On } from '@api/lib/media-v2';
import { mediaTemplate } from '@api/lib/media-templates-public';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

// Media Lab › Templates › 상세 (MLP03 · IA-03): 장면 · 필요한 것 · 결과 형식. 없는 slug · MEDIA_LAB_V2가 꺼져 있으면 404.
// 샘플 작품이 없으면(hasSamples false) "Try it with the sample"을 숨긴다
export async function load({ params }: LoadArgs) {
  if (!mediaV2On()) notFound();
  const template = mediaTemplate(params.slug);
  if (!template) notFound();
  return { template, hasSamples: await hasSamples() };
}
