import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

export * from './schema';
export { schema };

/** max: 연결 수 (기본 10). Workers는 요청마다 만드는 클라이언트라 작게 둔다 (Hyperdrive가 뒤에서 풀을 관리한다) */
export function connect(url = process.env.DATABASE_URL, opts: { max?: number } = {}) {
  if (!url) throw new Error('DATABASE_URL is not set');
  const client = postgres(url, { max: opts.max ?? 10 });
  return { db: drizzle(client, { schema }), client };
}

export type Db = ReturnType<typeof connect>['db'];
