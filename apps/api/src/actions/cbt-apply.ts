// CBT 참여 신청 (0081): 누구나 부를 수 있다. 규칙은 lib/cbt-apply. CBT_APPLY_ENABLED=1이 아니면 app.ts의 액션 표에서 apply만 빠져 404다 (상태 링크 재요청 · 철회는 늘 열려 있다)
import * as a from '@api/lib/cbt-apply';

export async function apply(input: a.ApplyInput) { return a.apply(input); }
/** "Already applied? Check your application": 신청이 있는 메일에만 상태 링크를 보낸다 (응답은 늘 같다) */
export async function requestStatusLink(input: { email: string }) { return a.requestStatusLink(input); }
/** 상태 링크의 철회 단추 */
export async function withdraw(input: { token: string }) { return a.withdraw(input); }
