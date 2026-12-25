import './env';
import { connect, type Db } from '@lefa/db';
import { wakeAfterCommit } from '@lefa/pipeline/enqueue';
import { onRequestEnd, perRequestState, requestEnv } from '../request';
import { isWorkers } from './runtime';

// ── DB 연결
// Node(로컬 · 테스트 · 지금 운영): 프로세스에 연결 하나 (개발 서버가 모듈을 다시 불러와도 하나만 쓴다). 이 경로는 전과 같다.
// Workers: 요청마다 새 클라이언트를 만든다 — 한 요청이 연 소켓을 다른 요청이 쓸 수 없기 때문이다. 주소는 Hyperdrive 바인딩(env.HYPERDRIVE.connectionString),
//   연결은 작게(max 5) 두고 요청이 (백그라운드까지) 끝나면 닫는다. Hyperdrive 설정은 쿼리 캐시를 꺼서 만든다 (`wrangler hyperdrive create … --caching-disabled`):
//   쓰고 바로 읽는 화면이 오래된 답을 보면 안 된다. 요청 안의 ALS 맥락(request.ts)이 현재 요청을 알려 주므로 부르는 쪽 코드는 그대로 `db`를 쓴다.
// 두 경우 모두 db.transaction에 "커밋된 뒤에 작업 깨우기"가 붙는다 (@lefa/pipeline/enqueue).
export const WORKERS_DB_MAX = 5;
type Hyperdrive = { connectionString: string };

const g = globalThis as unknown as { __lefaDb?: Db };
const nodeDb = (): Db => g.__lefaDb ?? (g.__lefaDb = wakeAfterCommit(connect().db));

/** 지금 요청의 DB. Hyperdrive 바인딩이 없으면 DATABASE_URL (wrangler dev · 테스트). 요청 밖이면 undefined */
function requestDb(): Db | undefined {
  const s = perRequestState<Db>('lefa:db', () => {
    const hd = requestEnv().HYPERDRIVE as Hyperdrive | undefined;
    const { db, client } = connect(hd?.connectionString ?? process.env.DATABASE_URL, { max: WORKERS_DB_MAX });
    onRequestEnd(() => client.end({ timeout: 5 }));
    return wakeAfterCommit(db);
  });
  return s?.value;
}

/** db처럼 쓰이는 값: 호출할 때마다 현재 요청의 연결로 넘긴다 (요청 밖이면 DATABASE_URL로 연 프로세스 하나) */
export function requestScopedDb(): Db {
  return new Proxy({} as Db, {
    get(_t, prop) {
      const target = (requestDb() ?? nodeDb()) as unknown as Record<string | symbol, unknown>;
      const v = target[prop];
      return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(target) : v;
    },
    has: (_t, prop) => prop in (requestDb() ?? nodeDb()),
  });
}

export const db: Db = isWorkers() ? requestScopedDb() : nodeDb();
