import { appendFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { storagePath } from '@lefa/pipeline/storage';

// 메일 발송 자리. 개발에서는 .storage/outbox.log 에 남기고 서버 로그에 찍는다 (워커의 알림 메일도 이 함수를 쓴다)
export async function sendMail(to: string, subject: string, body: string): Promise<void> {
  const line = `${new Date().toISOString()}\t${to}\t${subject}\t${body.replace(/\n/g, ' ')}\n`;
  const p = storagePath('outbox.log');
  await mkdir(dirname(p), { recursive: true });
  await appendFile(p, line);
  console.log(`[mail] to=${to} subject="${subject}" ${body}`);
}
