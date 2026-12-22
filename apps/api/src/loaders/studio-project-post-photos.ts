import { requireViewer } from '@api/lib/auth';
import { postPhotos } from '@api/lib/studio-post-photos';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

// 작품 편집기 사진 탭의 "기록·게시물에 붙은 사진". 주인만 — 남의 작품 · 없는 작품은 404. 주소 변수: id = 작품 id
export async function load({ params }: LoadArgs) {
  const id = params.id ?? '';
  const v = await requireViewer(`/studio/projects/${id}`);
  const r = await postPhotos(v.id, id);
  if (!r) notFound();
  return r;
}
