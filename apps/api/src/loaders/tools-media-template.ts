import { mediaV2On } from '@api/lib/media-v2';
import { mediaTemplate } from '@api/lib/media-templates-public';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

// Media Lab › Templates › 상세 (MLP03 · IA-03): 장면 · 필요한 것 · 결과 형식. 없는 slug · MEDIA_LAB_V2가 꺼져 있으면 404
export async function load({ params }: LoadArgs) {
  if (!mediaV2On()) notFound();
  const template = mediaTemplate(params.slug);
  if (!template) notFound();
  return { template };
}
