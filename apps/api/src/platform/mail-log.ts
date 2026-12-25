// 개발용 받은편지함 — Node 구현: 저장소의 outbox.log에 한 줄씩 쌓는다 (Workers는 mail-log.workers.ts: 파일이 없어 서버 로그가 전부다)
import { appendFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { storagePath } from '@lefa/pipeline/storage';

export async function appendMailLog(line: string): Promise<void> {
  const p = storagePath('outbox.log');
  await mkdir(dirname(p), { recursive: true });
  await appendFile(p, line);
}
