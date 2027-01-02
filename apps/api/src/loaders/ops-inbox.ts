// Ops › Inbox: 문의(support_requests)와 피드백(feedbacks)을 합친 목록. 읽기 전용, staff만 (아니면 404). 메일 주소는 싣지 않는다
// ?kind=all|support|feedback · ?tab=needs|waiting|done|all (기본 needs) · ?q=검색. 답장 · 상태 변경은 기존 액션(support.* · user-feedback.*)을 그대로 쓴다
import { requireStaff } from '@api/lib/auth';
import { inboxRows } from '@api/lib/ops-dashboard';
import type { LoadArgs } from '@api/wire';

export async function load({ sp }: LoadArgs) {
  await requireStaff();
  return inboxRows({ kind: sp.kind, tab: sp.tab, q: sp.q });
}
