import 'server-only';
import './env';
import { connect, type Db } from '@lefa/db';

// 개발 서버가 모듈을 다시 불러와도 연결을 하나만 쓴다
const g = globalThis as unknown as { __lefaDb?: Db };
export const db: Db = g.__lefaDb ?? (g.__lefaDb = connect().db);
