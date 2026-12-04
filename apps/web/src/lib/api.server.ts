// 공개 화면: 웹 서버가 API를 읽어 첫 HTML에 담는다 (SSR). 브라우저의 쿠키를 그대로 넘긴다
import type { LoaderFunctionArgs } from 'react-router';
import { decode, type Envelope, type LoadFn } from '@api/wire';
import { loadUrl, unwrap, type Loaded } from './api';

export const API_ORIGIN = process.env.API_ORIGIN ?? 'http://127.0.0.1:3100';
// cf-ipcountry · referer: Analytics(S3)의 조회 이벤트가 나라 · 유입처를 정리한다 (호스트 · ISO 국가 코드만 남는다 — docs/analytics-events.md). utm_*는 주소에 실려 간다
const FORWARD = ['cookie', 'user-agent', 'accept-language', 'x-forwarded-for', 'cf-ipcountry', 'referer'];

export async function apiFetch<T>(name: string, request: Request, params: Record<string, string | undefined> = {}): Promise<T> {
  const headers = new Headers();
  for (const h of FORWARD) { const v = request.headers.get(h); if (v) headers.set(h, v); }
  const res = await fetch(loadUrl(name, new URL(request.url), params, API_ORIGIN), { headers, signal: request.signal });
  return unwrap(decode<Envelope<T>>(await res.text()));
}

export function apiLoader<F extends LoadFn>(name: string) {
  return ({ request, params }: LoaderFunctionArgs): Promise<Loaded<F>> => apiFetch<Loaded<F>>(name, request, params);
}
