// Workers에는 SMTP가 없다 (nodemailer를 번들에 넣지 않는다). MAIL_PROVIDER=http로 HTTP 메일 API를 쓴다 (lib/outbox.ts)
import type { MailTransport } from '../lib/outbox';

export function createSmtpTransport(): MailTransport {
  throw new Error('MAIL_PROVIDER=smtp can’t run on Cloudflare Workers (no SMTP sockets). Use MAIL_PROVIDER=http with MAIL_HTTP_KEY.');
}
