// @핸들: 가입 때 정한다. 규칙 · 예약어 · 중복 확인을 한곳에 — 가입, 첫 로그인 뒤 안내(welcome), 설정이 같은 규칙을 쓴다.
import { and, ne, sql } from 'drizzle-orm';
import { profiles } from '@lefa/db';
import { db } from './db';
import { cleanHandle, handleProblem } from './handle-rules';
export { cleanHandle, handleBase, handleProblem, HANDLE_RULE } from './handle-rules';

export async function handleTaken(h: string, exceptUserId?: string): Promise<boolean> {
  const where = exceptUserId ? and(sql`lower(${profiles.handle}) = ${h}`, ne(profiles.userId, exceptUserId)) : sql`lower(${profiles.handle}) = ${h}`;
  const [row] = await db.select({ id: profiles.userId }).from(profiles).where(where).limit(1);
  return !!row;
}

/** 규칙 → 중복 순으로 보고, 쓸 수 없으면 이유와 비슷한 빈 핸들 하나를 같이 돌려준다 */
export type HandleCheck = { ok: true; handle: string } | { ok: false; error: string; suggestion?: string };
export async function checkHandle(raw: unknown, exceptUserId?: string): Promise<HandleCheck> {
  const handle = cleanHandle(raw);
  const bad = handleProblem(handle);
  if (bad) return { ok: false, error: bad };
  if (await handleTaken(handle, exceptUserId)) return { ok: false, error: `@${handle} is taken.`, suggestion: await freeHandle(handle, exceptUserId) };
  return { ok: true, handle };
}

/** 비어 있는 핸들 하나: base, base2, base3 … (규칙에 맞게 다듬고, 끝내 못 찾으면 무작위 숫자) */
export async function freeHandle(base: string, exceptUserId?: string): Promise<string> {
  const stem = (cleanHandle(base).replace(/[^a-z0-9_]/g, '') || 'builder').padEnd(3, '0').slice(0, 24);
  for (let n = 1; n <= 30; n++) {
    const h = n === 1 ? stem : `${stem}${n}`;
    if (!handleProblem(h) && !(await handleTaken(h, exceptUserId))) return h;
  }
  return `${stem}${Math.floor(1000 + Math.random() * 9000)}`;
}

/** 같은 핸들을 두 사람이 동시에 가져가면 데이터베이스의 유일 인덱스가 막는다 — 그 오류인지 */
export function isHandleConflict(e: unknown): boolean {
  const err = e as { code?: string; constraint_name?: string; cause?: { code?: string; constraint_name?: string } } | null;
  const code = err?.code ?? err?.cause?.code, name = err?.constraint_name ?? err?.cause?.constraint_name;
  return code === '23505' && name === 'profiles_handle_key';
}
