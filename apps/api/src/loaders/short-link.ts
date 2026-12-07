import { shortLinkTarget } from '@api/lib/short-links';
import { notFound, redirect } from '@api/request';
import type { LoadArgs } from '@api/wire';

// /r/:slug (ML-106): 영상 엔딩의 짧은 주소 → 작품 화면으로 302. 지금 목록에 나오는 공개 작품일 때만 — 비공개 · 링크 공개 · 초안 · 숨김 · 정지 · 없는 slug는
// 모두 똑같은 Page not found (slug가 있다는 것도 알리지 않는다). 아무것도 세거나 남기지 않는다. 캐시 · 검색엔진 머리는 웹 쪽(routes/short-link)이 붙인다.
// MEDIA_LAB_V2와 상관없이 연다: 이미 내보낸 영상의 주소가 플래그를 끈다고 끊기지 않게
export async function load({ params }: LoadArgs) {
  const id = await shortLinkTarget(params.slug ?? '');
  if (!id) notFound();
  redirect(`/projects/${id}`);
}
