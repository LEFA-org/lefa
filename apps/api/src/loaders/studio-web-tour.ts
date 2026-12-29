import { requireViewer } from '@api/lib/auth';
import { mediaV2On } from '@api/lib/media-v2';
import { tourStudio } from '@api/lib/web-tours';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

// 웹 투어 게시 전 미리보기 (S02). 작품 주인만 — 남의 작품 · 이은 투어가 없는 작품은 똑같이 404. MEDIA_LAB_V2가 꺼져 있으면 404
export async function load({ params }: LoadArgs) {
  if (!mediaV2On()) notFound();
  const v = await requireViewer(`/studio/projects/${params.id ?? ''}/tour`);
  const data = await tourStudio(v.id, params.id ?? '');
  if (!data) notFound();
  return data!;
}
