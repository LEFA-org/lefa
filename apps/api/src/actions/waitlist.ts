// OBT 대기 신청 (계약 §3): 누구나 부를 수 있다. 규칙은 lib/waitlist
import { getViewer } from '@api/lib/auth';
import * as w from '@api/lib/waitlist';

const viewer = async () => (await getViewer())?.id ?? null;

export async function join(input: w.JoinInput) { return w.join(input, viewer); }
export async function requestManageLink(input: { email: string }) { return w.requestManageLink(input); }
export async function cancel(input: { token: string }) { return w.cancel(input, viewer); }
export async function confirm(input: { token: string }) { return w.confirm(input); }
