import { appendFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { storagePath } from '@lefa/pipeline/storage';

// 메일 발송 자리. 개발에서는 .storage/outbox.log 를 받은편지함처럼 쓴다 (워커의 알림 메일도 이 함수를 쓴다).
// 서버 로그에는 받는 사람 · 제목만 — 본문에는 재설정 · 확인 링크(토큰)가 있다
export async function sendMail(to: string, subject: string, body: string): Promise<void> {
  const line = `${new Date().toISOString()}\t${to}\t${subject}\t${body.replace(/\n/g, ' ')}\n`;
  const p = storagePath('outbox.log');
  await mkdir(dirname(p), { recursive: true });
  await appendFile(p, line);
  console.log(`[mail] to=${to} subject="${subject}"`);
}
