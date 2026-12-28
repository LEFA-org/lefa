// 신고 · 문의가 들어오면 운영자에게 메일. OPERATOR_EMAIL이 있을 때만 보내고, 없으면 아무 일도 하지 않는다 (횟수도 세지 않는다).
// 메일에는 종류와 /ops 링크만 — 신고 사유의 설명 · 문의 본문 · 보낸 사람은 넣지 않는다.
// 도배 막기 (rate_hits, API가 여러 대여도 함께 센다): 종류마다 10분에 한 통 · 보낸 사람 한 명이 종류마다 1시간에 한 통 · 하루 전체 50통.
// 건너뛴 접수도 /ops 목록에는 그대로 있다 — 메일은 "확인해 보세요"라는 알림일 뿐이다
import { runInBackground } from '../request';
import { rateLimited, refundHit } from './limits';
import { sendMailSoft } from './outbox';

export type OperatorNotice =
  | { type: 'report'; target: string; reason: string }
  | { type: 'support'; topic: string; followUp?: boolean };

export const OPERATOR_MAIL_LIMITS = {
  perKind: [1, 10 * 60_000],
  perSender: [1, 3_600_000],
  perDay: [50, 86_400_000],
} as const satisfies Record<string, readonly [number, number]>;

const operatorEmail = () => process.env.OPERATOR_EMAIL?.trim() || null;
const appUrl = () => (process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '');

/** 메일을 보냈으면 true. 주소가 없거나 · 한도에 걸리거나 · 보내지 못하면 false — 던지지 않는다 */
export async function mailOperator(senderId: string, n: OperatorNotice): Promise<boolean> {
  try {
    const to = operatorEmail();
    if (!to) return false;
    const keys = [
      [`opmail:kind:${n.type}`, OPERATOR_MAIL_LIMITS.perKind],
      [`opmail:sender:${n.type}:${senderId}`, OPERATOR_MAIL_LIMITS.perSender],
      ['opmail:day', OPERATOR_MAIL_LIMITS.perDay],
    ] as const;
    const counted: string[] = [];
    for (const [key, limit] of keys) {
      // 뒤의 한도에 걸리면 앞에서 센 것을 돌려준다 (보내지 않았는데 다음 메일까지 막지 않게)
      if (await rateLimited(key, limit[0], limit[1])) { for (const k of counted) await refundHit(k); return false; }
      counted.push(key);
    }
    const [subject, lines] = n.type === 'report'
      ? ['[Lefa] New report', [`Kind: ${n.target} · ${n.reason}`, `${appUrl()}/ops/reports`]]
      : [n.followUp ? '[Lefa] Reply on a support request' : '[Lefa] New support request', [`Kind: ${n.topic}`, `${appUrl()}/ops/support`]];
    const sent = await sendMailSoft(to, subject, lines.join('\n'));
    // 못 보냈으면 다음 접수가 다시 시도하게
    if (!sent) for (const k of counted) await refundHit(k);
    return sent;
  } catch (e) {
    console.error(`[operator-mail] ${(e as Error).message}`);
    return false;
  }
}

/** 접수한 사람의 요청을 늦추지 않는다 (Workers: 응답 뒤 waitUntil) */
export const notifyOperator = (senderId: string, n: OperatorNotice) => { if (operatorEmail()) runInBackground(mailOperator(senderId, n)); };
