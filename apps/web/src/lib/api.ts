// 화면 데이터 읽기 · 액션 부르기. API 서버(apps/api)의 /api/load · /api/rpc와 짝
import { data, redirect, type ClientLoaderFunctionArgs, type NavigateFunction } from 'react-router';
import { decode, encode, RPC_HEADER, type Envelope, type LoadFn } from '@api/wire';
import { externalizeBigFiles } from './big-upload';
import { noteError } from './feedback-log';
import { localizeReply, serverMessage } from './server-message';

export type Loaded<F extends LoadFn> = Awaited<ReturnType<F>>;

export function loadUrl(name: string, url: URL, params: Record<string, string | undefined>, origin = ''): string {
  const q = new URLSearchParams(url.search);
  q.delete('_data'); q.delete('index');
  q.set('__p', JSON.stringify(params)); q.set('__path', url.pathname);
  return `${origin}/api/load/${name}?${q}`;
}

/** 봉투를 풀어 데이터만. 이동 · 404는 React Router가 알아듣게 던진다 */
export function unwrap<T>(env: Envelope<T>): T {
  if ('redirect' in env) throw redirect(env.redirect, env.status ?? 302);
  if ('notFound' in env) throw data('Not found', { status: 404 });
  if ('error' in env) throw new Error(env.error);
  return env.data;
}

/** 로그인한 사람만 보는 화면: 브라우저에서 바로 API를 읽는다 (서버에서는 HydrateFallback만 그린다) */
export function apiClientLoader<F extends LoadFn>(name: string) {
  return async ({ request, params }: ClientLoaderFunctionArgs): Promise<Loaded<F>> => {
    const res = await fetch(loadUrl(name, new URL(request.url), params), { credentials: 'same-origin', signal: request.signal });
    return unwrap(decode<Envelope<Loaded<F>>>(await res.text()));
  };
}

// ── 액션 (Next의 서버 액션 자리). 끝나고 화면을 다시 읽거나(revalidate) 이동한다
type Nav = { navigate: NavigateFunction; revalidate: () => Promise<void> };
let nav: Nav | null = null;
export const setNav = (n: Nav) => { nav = n; };

async function call(mod: string, fn: string, args0: unknown[]): Promise<unknown> {
  // 20MB를 넘을 수 있는 파일은 먼저 조각으로 올리고 요청에는 참조만 (lib/big-upload)
  const { args } = await externalizeBigFiles(args0);
  const headers: Record<string, string> = { [RPC_HEADER]: '1' };
  let body: BodyInit;
  if (args.some((a) => a instanceof FormData)) {
    const f = new FormData();
    const marked = args.map((a, i) => {
      if (!(a instanceof FormData)) return a;
      for (const [k, v] of a) f.append(`__${i}:${k}`, v);
      return { __form: i };
    });
    f.set('__args', encode(marked));
    body = f;
  } else {
    body = encode(args);
    headers['content-type'] = 'application/json';
  }
  // 08-04: 부를 때마다 키 하나. 응답을 못 받으면(연결 끊김 · 502~504) 같은 키로 한 번 더 — 서버는 처음 결과를 돌려주고 다시 만들지 않는다
  headers['idempotency-key'] = crypto.randomUUID();
  const send = () => fetch(`/api/rpc/${mod}/${fn}`, { method: 'POST', body, headers, credentials: 'same-origin' });
  let res: Response;
  try { res = await send(); if (res.status >= 502 && res.status <= 504) throw new Error(`HTTP ${res.status}`); }
  catch { await new Promise((r) => setTimeout(r, 600)); res = await send(); }
  const env = decode<Envelope>(await res.text());
  if ('redirect' in env) { await nav?.navigate(env.redirect); return undefined; }
  if ('notFound' in env) throw new Error('Not found');
  // 서버의 영어 메시지는 여기서 화면 언어로 (root.tsx가 <html lang>을 적는다)
  const lang = document.documentElement.lang;
  if ('error' in env) { noteError(`${mod}/${fn}: ${env.error}`, `rpc:${mod}/${fn}`); throw new Error(serverMessage(lang, env.error)); }
  if (env.revalidate) await nav?.revalidate();
  return localizeReply(lang, env.data);
}

/** 액션 묶음 하나를 부르는 함수들로. 타입은 API 쪽 파일에서 그대로 온다 */
export function rpc<M>(mod: string): M {
  return new Proxy({}, { get: (_, fn) => (typeof fn === 'string' ? (...args: unknown[]) => call(mod, fn, args) : undefined) }) as M;
}
