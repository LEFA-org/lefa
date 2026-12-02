import { appendFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import nodemailer, { type Transporter } from 'nodemailer';
import { storagePath } from '@lefa/pipeline/storage';

// 메일 발송 자리 (워커의 알림 메일도 이 함수를 쓴다). MAIL_PROVIDER로 고른다:
//   log(기본)  개발: .storage/outbox.log를 받은편지함처럼 쓴다. 서버 로그에는 받는 사람 · 제목만 — 본문에는 재설정 · 확인 링크(토큰)가 있다
//   smtp       실제로 보낸다. Gmail이면 MAIL_USER=계정, MAIL_PASSWORD=앱 비밀번호(2단계 인증 뒤 만든 16자리). 다른 SMTP는 MAIL_SMTP_HOST · MAIL_SMTP_PORT
// 보내기가 실패하면 던진다 — 부르는 쪽이 사용자 흐름(가입 · 재설정)을 막지 않을지 정한다
type Transport = Pick<Transporter, 'sendMail'>;
let cached: Transport | null = null;
let injected: Transport | null = null;
/** 테스트에서 실제 SMTP 대신 */
export function setMailTransport(t: Transport | null) { injected = t; cached = null; }

export const mailProvider = () => (process.env.MAIL_PROVIDER ?? 'log').toLowerCase();
/** 보내는 사람: MAIL_FROM(예: "Lefa <hello@…>"), 없으면 로그인 계정 */
const from = () => process.env.MAIL_FROM || process.env.MAIL_USER;

function smtp(): Transport {
  if (injected) return injected;
  const user = process.env.MAIL_USER; const pass = process.env.MAIL_PASSWORD;
  if (!user || !pass) throw new Error('MAIL_PROVIDER=smtp needs MAIL_USER and MAIL_PASSWORD.');
  const port = Number(process.env.MAIL_SMTP_PORT ?? 465);
  return (cached ??= nodemailer.createTransport({
    host: process.env.MAIL_SMTP_HOST ?? 'smtp.gmail.com', port, secure: port === 465, auth: { user, pass },
    connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000,
  }));
}

export async function sendMail(to: string, subject: string, body: string): Promise<void> {
  if (mailProvider() === 'smtp' || injected) {
    await smtp().sendMail({ from: from(), to, subject, text: body });
    console.log(`[mail] sent to=${to} subject="${subject}"`);
    return;
  }
  const line = `${new Date().toISOString()}\t${to}\t${subject}\t${body.replace(/\n/g, ' ')}\n`;
  const p = storagePath('outbox.log');
  await mkdir(dirname(p), { recursive: true });
  await appendFile(p, line);
  console.log(`[mail] to=${to} subject="${subject}"`);
}

/** 사용자 흐름을 막으면 안 되는 메일(가입 확인 · 재설정 · 준비됐다는 알림): 실패는 기록만 하고 넘어간다. 본문은 기록하지 않는다 */
export async function sendMailSoft(to: string, subject: string, body: string): Promise<boolean> {
  try { await sendMail(to, subject, body); return true; }
  catch (e) { console.error(`[mail] FAILED to=${to} subject="${subject}": ${(e as Error).message}`); return false; }
}
