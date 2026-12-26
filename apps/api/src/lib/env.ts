import { dirname, join } from 'node:path';
import { isWorkers } from './runtime';

// .env는 저장소 루트 하나만 쓴다 (워커 · DB 스크립트와 같이). 이미 있는 환경 변수는 덮지 않는다
// Workers에는 저장소도 .env도 없다 (설정은 wrangler vars · secrets가 process.env로 들어온다) — fs를 불러오지도 않는다 (번들에 node:fs가 들어가지 않게 getBuiltinModule로)
const fs = isWorkers() ? undefined : (process.getBuiltinModule?.('node:fs') as typeof import('node:fs') | undefined);
const exists = (p: string) => !!fs?.existsSync(p);
export const repoRoot = (() => {
  let d = process.cwd();
  if (!fs) return d;
  while (!exists(join(d, 'pnpm-workspace.yaml'))) { const up = dirname(d); if (up === d) return process.cwd(); d = up; }
  return d;
})();
if (typeof process.loadEnvFile === 'function' && exists(join(repoRoot, '.env'))) process.loadEnvFile(join(repoRoot, '.env'));

// 실행 환경 — LEFA_ENV: development(기본) · test · staging · production. NODE_ENV=production이면 따로 적지 않아도 production.
// 배포 환경(staging · production)은 꼭 있어야 할 값이 빠졌으면 뜨지 않는다. 실제 결제는 production에서만 켤 수 있다
export type LefaEnv = 'development' | 'test' | 'staging' | 'production';
const ENVS: LefaEnv[] = ['development', 'test', 'staging', 'production'];

export function lefaEnv(env: NodeJS.ProcessEnv = process.env): LefaEnv {
  const v = env.LEFA_ENV as LefaEnv | undefined;
  if (v && ENVS.includes(v)) return v;
  return env.NODE_ENV === 'production' ? 'production' : env.NODE_ENV === 'test' ? 'test' : 'development';
}

/** 사용자를 비우는 seed를 돌려도 되는 환경인지 (배포 환경은 LEFA_ALLOW_SEED=1일 때만) */
export const seedAllowed = (env: NodeJS.ProcessEnv = process.env) => !['staging', 'production'].includes(lefaEnv(env)) || env.LEFA_ALLOW_SEED === '1';

/** 이 환경에서 맞지 않는 설정 (문장 목록). 비어 있으면 괜찮다 */
export function envProblems(env: NodeJS.ProcessEnv = process.env): string[] {
  const at = lefaEnv(env); const out: string[] = [];
  if (env.LEFA_ENV && !ENVS.includes(env.LEFA_ENV as LefaEnv)) out.push(`LEFA_ENV must be one of ${ENVS.join(', ')} (it is "${env.LEFA_ENV}").`);
  const pair = (names: string[]) => { const set = names.filter((n) => env[n]); if (set.length && set.length < names.length) out.push(`Set all of ${names.join(', ')} or none (missing ${names.filter((n) => !env[n]).join(', ')}).`); };
  pair(['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET']);
  pair(['BRICKLINK_CONSUMER_KEY', 'BRICKLINK_CONSUMER_SECRET', 'BRICKLINK_TOKEN', 'BRICKLINK_TOKEN_SECRET']);
  if (env.MAIL_PROVIDER?.toLowerCase() === 'http') for (const n of ['MAIL_HTTP_KEY', 'MAIL_FROM']) if (!env[n]) out.push(`${n} is required when MAIL_PROVIDER=http.`);
  if (env.COMMERCE_LIVE === '1' && at !== 'production') out.push(`COMMERCE_LIVE=1 takes real payments, so it only runs in production (this is ${at}).`);
  if (at === 'staging' || at === 'production') {
    // 파일 저장소: 로컬 디스크(STORAGE_DIR) 또는 S3 호환(STORAGE_DRIVER=s3 — packages/pipeline/src/storage.ts). R2 바인딩은 Workers 진입점이 직접 넣는다
    const files = env.STORAGE_DRIVER?.toLowerCase() === 's3' ? ['S3_ENDPOINT', 'S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'] : ['STORAGE_DIR'];
    for (const n of ['DATABASE_URL', 'APP_URL', 'API_ORIGIN', ...files]) if (!env[n]) out.push(`${n} is required in ${at}.`);
    if (env.APP_URL && !env.APP_URL.startsWith('https://')) out.push(`APP_URL must be https in ${at} (session cookies are Secure).`);
    if (env.NODE_ENV !== 'production') out.push(`NODE_ENV must be production in ${at}.`);
    if (env.DATABASE_URL && /\/lefa_(test|e2e)\b/.test(env.DATABASE_URL)) out.push(`DATABASE_URL points at a test database in ${at}.`);
  }
  return out;
}

/** 시작할 때: 배포 환경에서 문제가 있으면 멈추고, 개발에서는 알려만 준다 */
export function assertEnv(who: string, env: NodeJS.ProcessEnv = process.env): void {
  const problems = envProblems(env); const at = lefaEnv(env);
  if (!problems.length) return;
  const text = `[${who}] ${at} settings:\n${problems.map((p) => `  - ${p}`).join('\n')}`;
  if (at === 'staging' || at === 'production') throw new Error(text);
  console.warn(text);
}

/** 로그에 남기기 전에 비밀을 가린다: 주소의 비밀번호, lefa_ 토큰, Bearer, 쿼리의 token · code · secret · key */
export function redact(s: string): string {
  return s
    .replace(/(\/\/[^:/@\s]+:)[^@\s]+@/g, '$1***@')
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi, '$1***')
    .replace(/\blefa_[A-Za-z0-9_-]{6,}/g, 'lefa_***')
    .replace(/([?&](?:token|code|code_verifier|secret|key|password)=)[^&\s]+/gi, '$1***');
}
