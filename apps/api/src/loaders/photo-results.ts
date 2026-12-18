import { requireViewer } from '@api/lib/auth';
import { listPhotoResults } from '@api/lib/photo-results';
import { photoModeOn } from '@api/lib/photo-mode';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

// Photo Mode · 한 작품의 촬영 결과 (최근순) + 작품의 대표 · 갤러리 상태(작품에 쓰기 전 비교 · 낙관적 비교 값 work.rev). 주인만, 남의 작품 · PHOTO_MODE가 꺼져 있으면 404.
// 주소 변수: id = 작품 id
export async function load({ params }: LoadArgs) {
  if (!photoModeOn()) notFound();
  const v = await requireViewer(`/studio/projects/${params.id ?? ''}`);
  const list = await listPhotoResults(v.id, params.id ?? '');
  if (!list) notFound();
  return list;
}
