import { createSmtpTransport } from '#platform/mail-smtp';
import { appendMailLog } from '#platform/mail-log';
import { lefaEnv } from './env';

// 메일 발송 자리 (워커의 알림 메일도 이 함수를 쓴다). MAIL_PROVIDER로 고른다:
//   log(기본)  개발: .storage/outbox.log를 받은편지함처럼 쓴다. 서버 로그에는 받는 사람 · 제목만 — 본문에는 재설정 · 확인 링크(토큰)가 있다
//   smtp       실제로 보낸다. Gmail이면 MAIL_USER=계정, MAIL_PASSWORD=앱 비밀번호(2단계 인증 뒤 만든 16자리). 다른 SMTP는 MAIL_SMTP_HOST · MAIL_SMTP_PORT. Node 전용
//   http       HTTP 메일 API로 보낸다 (Workers에서도 된다 — SMTP 소켓이 없다). MAIL_HTTP_KEY(Bearer 토큰) · MAIL_FROM이 있어야 한다.
//              MAIL_HTTP_URL 기본은 https://api.resend.com/emails. 본문은 { from, to, subject, text } JSON — Resend 모양이고, Cloudflare Email Service의 REST(`/email/sending/send`)도
//              같은 최상위 필드를 받는다 (아직 베타라 기본으로 삼지 않았다 — 제공처는 주인이 정한다)
// 보내기가 실패하면 던진다 — 부르는 쪽이 사용자 흐름(가입 · 재설정)을 막지 않을지 정한다
export type MailMessage = { from?: string; to: string; subject: string; text: string };
export type MailTransport = { sendMail(m: MailMessage): Promise<unknown> };
let cached: MailTransport | null = null;
let injected: MailTransport | null = null;
/** 테스트에서 실제 전송 대신 */
export function setMailTransport(t: MailTransport | null) { injected = t; cached = null; }

export const mailProvider = () => (process.env.MAIL_PROVIDER ?? 'log').toLowerCase();
/** 보내는 사람: MAIL_FROM(예: "Lefa <hello@…>"), 없으면 로그인 계정 */
const from = () => process.env.MAIL_FROM || process.env.MAIL_USER;

const DEFAULT_HTTP_URL = 'https://api.resend.com/emails';
/** HTTP 메일 API로 보내는 전송 (fetch만 쓴다). 오류 메시지에 키는 넣지 않는다 */
export function createHttpTransport(): MailTransport {
  const key = process.env.MAIL_HTTP_KEY;
  if (!key) throw new Error('MAIL_PROVIDER=http needs MAIL_HTTP_KEY.');
  const url = process.env.MAIL_HTTP_URL || DEFAULT_HTTP_URL;
  return {
    async sendMail(m) {
      if (!m.from) throw new Error('MAIL_PROVIDER=http needs MAIL_FROM.');
      const res = await fetch(url, {
        method: 'POST', signal: AbortSignal.timeout(10_000),
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ from: m.from, to: m.to, subject: m.subject, text: m.text }),
      });
      if (!res.ok) throw Object.assign(new Error(`Mail API answered ${res.status}: ${(await res.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 200)}`), { status: res.status });
      return res.json().catch(() => ({}));
    },
  };
}

function transport(): MailTransport | null {
  if (injected) return injected;
  const p = mailProvider();
  if (p === 'smtp') return (cached ??= createSmtpTransport());
  if (p === 'http') return (cached ??= createHttpTransport());
  return null;
}

/**
 * 대량 발송을 시작해도 되는 설정인가. 설정이 빠졌거나 모르는 MAIL_PROVIDER면 안 된다.
 * log는 개발 · 테스트의 받은편지함일 뿐이라, 배포 환경(staging · production)에서는 보내지 않은 것이 sent로 적히지 않게 막는다
 */
export function mailReady(): boolean {
  if (injected) return true;
  const e = process.env; const p = mailProvider();
  if (p === 'smtp') return !!(e.MAIL_USER && e.MAIL_PASSWORD);
  if (p === 'http') return !!(e.MAIL_HTTP_KEY && from());
  return p === 'log' && ['development', 'test'].includes(lefaEnv());
}

export async function sendMail(to: string, subject: string, body: string): Promise<void> {
  const t = transport();
  if (t) {
    await t.sendMail({ from: from(), to, subject, text: body });
    console.log(`[mail] sent to=${to} subject="${subject}"`);
    return;
  }
  await appendMailLog(`${new Date().toISOString()}\t${to}\t${subject}\t${body.replace(/\n/g, ' ')}\n`);
  console.log(`[mail] to=${to} subject="${subject}"`);
}

/** 사용자 흐름을 막으면 안 되는 메일(가입 확인 · 재설정 · 준비됐다는 알림): 실패는 기록만 하고 넘어간다. 본문은 기록하지 않는다 */
export async function sendMailSoft(to: string, subject: string, body: string): Promise<boolean> {
  try { await sendMail(to, subject, body); return true; }
  catch (e) { console.error(`[mail] FAILED to=${to} subject="${subject}": ${(e as Error).message}`); return false; }
}

/** 보내지 못한 까닭. rejected = 제공자가 받지 않은 것이 확실해 다시 보내도 된다. 아니면 갔을 수도 있다. 메시지에 받는 사람 · 본문은 없다 */
export class MailError extends Error { constructor(readonly code: string, readonly rejected: boolean) { super(`mail ${rejected ? 'rejected' : 'unknown'}: ${code}`); } }
type SendFailure = { name?: string; status?: number; responseCode?: number; code?: string; command?: string; cause?: { code?: string } };
function classify(e: unknown): MailError {
  const x = e as SendFailure;
  if (typeof x.status === 'number') return new MailError(`http_${x.status}`, x.status < 500);
  if (typeof x.responseCode === 'number') return new MailError(`smtp_${x.responseCode}`, true);
  if (x.name === 'TimeoutError' || x.name === 'AbortError') return new MailError('timeout', false);
  // 연결하기 전에 끝난 것 (주소 · 인증 · 거절)
  const code = String(x.cause?.code ?? x.code ?? x.name ?? 'error');
  return new MailError(code.slice(0, 40), x.command === 'CONN' || ['EAUTH', 'EENVELOPE', 'EDNS', 'ENOTFOUND', 'ECONNREFUSED'].includes(code));
}

/** 받는 사람을 로그에 남기지 않는 보내기 (대기자 메일). 실패하면 MailError를 던진다. 돌려주는 것은 제공자 메시지 id */
export async function sendMailQuiet(to: string, subject: string, body: string): Promise<{ messageId: string | null }> {
  let t: MailTransport | null;
  try {
    t = transport();
    if (t && !injected && !from()) throw new Error('no sender');
  } catch { throw new MailError('config', true); }
  if (!t) {
    await appendMailLog(`${new Date().toISOString()}\t${to}\t${subject}\t${body.replace(/\n/g, ' ')}\n`);
    console.log(`[mail] subject="${subject}"`);
    return { messageId: null };
  }
  let res: { id?: unknown; messageId?: unknown } | null | undefined;
  try { res = await t.sendMail({ from: from(), to, subject, text: body }) as typeof res; }
  catch (e) { const error = classify(e); console.error(`[mail] FAILED subject="${subject}": ${error.code}`); throw error; }
  console.log(`[mail] sent subject="${subject}"`);
  const id = res?.id ?? res?.messageId;
  return { messageId: typeof id === 'string' ? id.slice(0, 200) : null };
}
