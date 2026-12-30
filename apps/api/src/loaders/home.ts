import { publicFeatured } from '@api/lib/publication';
import { CBT_CONFIG, waitlistOpen } from '@api/lib/cbt-config';
import { gated, phase, siteOf } from '@api/lib/service-phase';
import { headers, redirect } from '@api/request';

// /: CBT · 닫힘의 main은 랜딩 데이터, 그 밖(CBT의 beta, OBT · RELEASE)은 모두 Explore로 (로그인 여부와 상관없이).
// 창작자 랜딩은 /for-creators로 옮겼다 — 어디에 보일지는 아직 정하지 않았다
export async function load() {
  const p = phase();
  if (!gated(p) || (p === 'CBT' && siteOf(await headers()) === 'beta')) redirect('/explore');
  return {
    launch: {
      phase: p,
      signupOpen: waitlistOpen(p),
      openDate: CBT_CONFIG.openDate,
      featured: await publicFeatured(),
      betaUrl: p === 'CBT' ? process.env.BETA_URL ?? '' : '', // 닫힘에서는 다른 도메인으로 보내지 않는다
      contact: CBT_CONFIG.contact,
    },
  };
}
