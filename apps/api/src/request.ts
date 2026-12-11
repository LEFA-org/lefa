// 요청 하나의 맥락 — 서버 코드가 쿠키 · 헤더를 읽고, 이동 · 404 · 새로 고침을 알린다
// (Next의 cookies() · redirect() · notFound() · revalidatePath()와 같은 모양이라 액션 · 쿼리 코드는 그대로 쓴다)
import { AsyncLocalStorage } from 'node:async_hooks';
import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';

type Ctx = { c: Context; memo: Map<string, Promise<unknown>>; revalidate: boolean };
const als = new AsyncLocalStorage<Ctx>();

export function runInRequest<T>(c: Context, fn: () => Promise<T>): Promise<T> {
  return als.run({ c, memo: new Map(), revalidate: false }, fn);
}
const ctx = () => als.getStore();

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
