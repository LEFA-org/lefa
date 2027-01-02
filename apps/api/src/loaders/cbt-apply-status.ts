// 신청 상태 화면 (메일 링크의 ?token=): 가린 메일 · 상태 · 신청일 · 만드는 방식 · 보관 만료일. 토큰을 쓰지 않는다. 스위치와 상관없이 열린다 (이미 받은 정보의 확인 · 철회 경로)
// 스위치가 꺼지면 cbt-apply 로더(문의처 · 링크 기간)가 없으므로 이 로더가 그 두 값을 함께 준다 (토큰이 틀려도 똑같이)
import { statusTarget } from '@api/lib/cbt-apply';
import { CBT_CONFIG } from '@api/lib/cbt-config';
import type { LoadArgs } from '@api/wire';

export async function load({ sp }: LoadArgs) {
  return { ...(await statusTarget(sp.token)), contact: CBT_CONFIG.contact, linkDays: CBT_CONFIG.applyLinkDays };
}
