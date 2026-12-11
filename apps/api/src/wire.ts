// API ↔ 웹이 주고받는 모양. 날짜 · Map 같은 값이 그대로 오가게 superjson으로 싼다 (웹도 이 파일을 쓴다 — 서버 전용 import 금지)
import superjson from 'superjson';

export type Envelope<T = unknown> =
  | { data: T; revalidate?: boolean }
  | { redirect: string; status?: 301 }
  | { notFound: true }
  | { error: string };

export const encode = (v: unknown): string => superjson.stringify(v);
export const decode = <T>(s: string): T => superjson.parse<T>(s);

/** 화면 데이터 읽기: 경로 변수 · 주소 검색어 · 주소 */
export type LoadArgs = { params: Record<string, string | undefined>; sp: Record<string, string | undefined>; url: URL };
export type LoadFn = (a: LoadArgs) => Promise<unknown>;

/** rpc 요청 머리 — 다른 사이트의 폼이 액션을 부르지 못하게 (사용자 정의 머리는 교차 출처면 사전 요청이 막는다) */
export const RPC_HEADER = 'x-lefa-rpc';
