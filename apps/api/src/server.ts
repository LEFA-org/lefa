// Lefa API — Node 진입점 (로컬 개발 · 테스트 · 지금 운영). 앱(Hono) 자체는 app.ts에 있고, Workers는 worker.ts가 같은 앱을 쓴다.
// 이 파일에만 Node 전용 부팅(serve · 직접 실행 확인)을 둔다. 테스트는 이 파일의 default(앱)를 그대로 쓴다
import './lib/env';
import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import app from './app';
import { assertEnv, lefaEnv } from './lib/env';

export default app;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.API_PORT ?? 3100);
  assertEnv('api'); // 배포 환경에서 빠진 설정이 있으면 뜨지 않는다 (lib/env)
  serve({ fetch: app.fetch, port, hostname: process.env.API_HOST ?? '127.0.0.1' }, () => console.log(`[api] ${lefaEnv()} · http://127.0.0.1:${port}`));
}
