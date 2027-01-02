// Ops › CBT 신청: 승인 · 거절 — staff만 (아니면 404). 조치마다 audit_log (메일은 넣지 않는다). 규칙은 lib/cbt-apply
import { requireStaff } from '@api/lib/auth';
import * as a from '@api/lib/cbt-apply';
import { revalidatePath } from '@api/request';

const done = <T>(r: T): T => { revalidatePath('/ops/testers'); revalidatePath('/ops'); return r; };

/** 승인: 메일 초대(cbt_access)를 만들고 승인 안내 메일을 보낸다. 이미 권한이 있으면 승인 처리만 */
export async function approve(id: string) { return done(await a.approveApplication((await requireStaff()).id, id)); }
/** 거절: note는 감사 로그용 메모(필수, 신청자에게는 안 보인다). 신청자에게는 거절 메일이 간다 */
export async function reject(id: string, note: string) { return done(await a.rejectApplication((await requireStaff()).id, id, note)); }
