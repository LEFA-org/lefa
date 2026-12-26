// SMTP 보내기 — Node 구현 (nodemailer). Workers는 TCP 소켓으로 SMTP를 말할 수 없어 mail-smtp.workers.ts로 바뀐다 (package.json imports) — 거기서는 MAIL_PROVIDER=http를 쓴다
import nodemailer from 'nodemailer';
import type { MailMessage, MailTransport } from '../lib/outbox';

export function createSmtpTransport(): MailTransport {
  const user = process.env.MAIL_USER; const pass = process.env.MAIL_PASSWORD;
  if (!user || !pass) throw new Error('MAIL_PROVIDER=smtp needs MAIL_USER and MAIL_PASSWORD.');
  const port = Number(process.env.MAIL_SMTP_PORT ?? 465);
  const t = nodemailer.createTransport({
    host: process.env.MAIL_SMTP_HOST ?? 'smtp.gmail.com', port, secure: port === 465, auth: { user, pass },
    connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000,
  });
  return { sendMail: (m: MailMessage) => t.sendMail(m) };
}
