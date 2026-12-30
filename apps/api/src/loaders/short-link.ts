import { getViewer } from '@api/lib/auth';
import { approvedShortLink, insider } from '@api/lib/publication';
import { gated } from '@api/lib/service-phase';
import { shortLinkTarget } from '@api/lib/short-links';
import { notFound, redirect } from '@api/request';
import type { LoadArgs } from '@api/wire';

// /r/:slug (ML-106): 짧은 주소(영상 엔딩 · QR 라벨) → 대상 화면(작품 · 프로필 · 시리즈 · 전시)으로 302. 지금 공개인 대상일 때만 — 비공개 · 링크 공개 · 초안 · 숨김 · 정지 · 없는 slug는
// 모두 똑같은 Page not found (slug가 있다는 것도 알리지 않는다). 아무것도 세거나 남기지 않는다. 캐시 · 검색엔진 머리는 웹 쪽(routes/short-link)이 붙인다.
// MEDIA_LAB_V2와 상관없이 연다: 이미 내보낸 영상의 주소가 플래그를 끈다고 끊기지 않게
export async function load({ params, sp }: LoadArgs) {
  const slug = params.slug ?? '';
  // CBT · 닫힘의 비참여자는 승인본으로 가는 것만. 그 밖에는 보류한 대상이라도 승인본이 있으면 그 주소로
  const open = !gated() || await insider(await getViewer());
  const path = (open ? await shortLinkTarget(slug) : null) ?? await approvedShortLink(slug, !gated());
  if (!path) notFound();
  // ?scene= (작품의 장면 상세)은 그대로 넘긴다
  redirect(sp.scene ? `${path}?scene=${encodeURIComponent(sp.scene)}` : path!);
}
