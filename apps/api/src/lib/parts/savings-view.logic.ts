// 절약 제안 화면의 순수 계산: 아직 고를 수 있는 제안(목록)과 이미 적용한 변경("적용한 변경" 줄)을 나눈다. 웹도 이 파일을 쓴다.
// 적용한 변경에는 시세가 바뀌어 "추가 비용"이 된 것 · 같은 자리에 다른 승인이 있어 제안 목록에서 빠진 것도 들어 있다 — 서버가 카드로 계속 내려 주고, 여기서는 상태로만 가른다.
import type { Proposal } from './savings';

export function splitProposals(all: readonly Proposal[]): { listed: Proposal[]; applied: Proposal[] } {
  return { listed: all.filter((p) => p.status !== 'applied'), applied: all.filter((p) => p.status === 'applied') };
}
