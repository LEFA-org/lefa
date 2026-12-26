// 요청 하나의 맥락 — 서버 코드가 쿠키 · 헤더를 읽고, 이동 · 404 · 새로 고침을 알린다
// (Next의 cookies() · redirect() · notFound() · revalidatePath()와 같은 모양이라 액션 · 쿼리 코드는 그대로 쓴다)
import { AsyncLocalStorage } from 'node:async_hooks';
import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';

type Ctx = {
  c: Context; memo: Map<string, Promise<unknown>>; revalidate: boolean;
  /** 요청마다 따로 두는 상태 (lib/shared-state · Workers의 요청별 DB 연결) */
  state: Map<string, unknown>;
  /** 응답 뒤에도 이어 가는 일 (lib/background) — 끝나야 요청의 정리(연결 닫기)를 한다 */
  background: Set<Promise<unknown>>;
  /** 요청이 끝난 뒤(백그라운드까지 끝난 뒤) 부를 정리 */
  cleanups: (() => unknown)[];
};
const als = new AsyncLocalStorage<Ctx>();

export async function runInRequest<T>(c: Context, fn: () => Promise<T>): Promise<T> {
  const s: Ctx = { c, memo: new Map(), revalidate: false, state: new Map(), background: new Set(), cleanups: [] };
  try { return await als.run(s, fn); } finally { finishRequest(s); }
}
const ctx = () => als.getStore();

/** 응답이 나간 뒤 이어지는 일이 모두 끝나면 정리를 부른다. Workers에서는 waitUntil에 맡겨 응답은 기다리지 않는다. Node는 정리할 것이 없으면 아무것도 하지 않는다 */
function finishRequest(s: Ctx): void {
  if (!s.cleanups.length) return;
  const settle = async () => {
    while (s.background.size) await Promise.allSettled([...s.background]);
    for (const f of s.cleanups) { try { await f(); } catch (e) { console.error(`[request] cleanup failed: ${(e as Error).message}`); } }
  };
  keepAlive(s.c, settle());
}

/** Workers의 waitUntil (없으면 — Node · 테스트 — 아무것도 하지 않는다: 일은 그냥 이어 간다) */
function keepAlive(c: Context, p: Promise<unknown>): void {
  try { c.executionCtx.waitUntil(p); } catch { /* 실행 맥락이 없다 (Node) */ }
}

/** 응답을 보낸 뒤에도 끝까지 해야 하는 일 (조회 기록 · 알림 같은 것). Workers에서는 waitUntil에 맡긴다. 요청 밖이면 그냥 돈다 */
export function runInBackground(p: Promise<unknown>): void {
  const s = ctx();
  const safe = p.catch((e) => { console.error(`[background] ${(e as Error)?.message ?? e}`); });
  if (!s) return;
  s.background.add(safe);
  void safe.finally(() => s.background.delete(safe));
  keepAlive(s.c, safe);
}

/** 요청마다 한 번 만드는 상태. 요청 밖이면 null (부른 쪽이 프로세스 하나를 쓴다) */
export function perRequestState<T>(key: string, init: () => T): { value: T } | null {
  const s = ctx();
  if (!s) return null;
  if (!s.state.has(key)) s.state.set(key, init());
  return { value: s.state.get(key) as T };
}

/** 요청이 끝난 뒤 부를 정리를 맡긴다 (요청 밖이면 false — 부른 쪽이 직접 정리) */
export function onRequestEnd(f: () => unknown): boolean {
  const s = ctx();
  if (!s) return false;
  s.cleanups.push(f);
  return true;
}

/** Workers 바인딩 (Hono의 c.env) — Node에서는 비어 있다 */
export function requestEnv(): Record<string, unknown> {
  return (ctx()?.c.env ?? {}) as Record<string, unknown>;
}

/** 이 요청에서 화면 데이터가 바뀌었는지 (rpc 응답이 클라이언트에 새로 읽으라고 알린다) */
export const needsRevalidate = () => !!ctx()?.revalidate;

/** 요청마다 한 번만 계산한다 (요청 밖 — 테스트 · 스크립트 — 에서는 매번 부른다) */
export function perRequest<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const s = ctx();
  if (!s) return fn();
  if (!s.memo.has(key)) s.memo.set(key, fn());
  return s.memo.get(key) as Promise<T>;
}

type CookieOpts = { httpOnly?: boolean; sameSite?: 'lax' | 'strict' | 'none'; secure?: boolean; path?: string; expires?: Date; maxAge?: number };
export async function cookies() {
  const c = ctx()?.c;
  return {
    get: (name: string) => { const value = c ? getCookie(c, name) : undefined; return value === undefined ? undefined : { name, value }; },
    has: (name: string) => !!c && getCookie(c, name) !== undefined,
    set: (name: string, value: string, o: CookieOpts = {}) => {
      if (!c) return;
      setCookie(c, name, value, { ...o, sameSite: o.sameSite === 'lax' ? 'Lax' : o.sameSite === 'strict' ? 'Strict' : o.sameSite === 'none' ? 'None' : undefined });
      ctx()!.revalidate = true;
    },
    delete: (name: string) => { if (!c) return; deleteCookie(c, name, { path: '/' }); ctx()!.revalidate = true; },
  };
}

export async function headers(): Promise<Headers> {
  return ctx()?.c.req.raw.headers ?? new Headers();
}

/** permanent = 301 (주소가 영영 옮겨 갔다 — 옛 템플릿 공개 주소). 기본은 302 */
export class Redirect extends Error { constructor(readonly url: string, readonly permanent = false) { super(`redirect ${url}`); } }
export class NotFound extends Error { constructor() { super('not found'); } }

export function redirect(url: string, o: { permanent?: boolean } = {}): never { throw new Redirect(url, !!o.permanent); }
export function notFound(): never { throw new NotFound(); }

/** 보고 있는 화면을 새로 읽게 한다. 경로는 따로 가리지 않는다 — 클라이언트가 지금 화면을 다시 읽는다 */
export function revalidatePath(_path?: string, _type?: 'page' | 'layout'): void {
  const s = ctx();
  if (s) s.revalidate = true;
}
