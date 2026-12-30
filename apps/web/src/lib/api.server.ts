// 공개 화면: 웹 서버가 API를 읽어 첫 HTML에 담는다 (SSR). 브라우저의 쿠키를 그대로 넘긴다
import type { LoaderFunctionArgs } from 'react-router';
import { decode, type Envelope, type LoadFn } from '@api/wire';
import { loadUrl, unwrap, type Loaded } from './api';
import { pageUrl } from './site-guard';
import { SITE_HEADER, siteOfHost } from '../../site.mjs';

export const API_ORIGIN = process.env.API_ORIGIN ?? 'http://127.0.0.1:3100';
// cf-ipcountry · referer: Analytics(S3)의 조회 이벤트가 나라 · 유입처를 정리한다 (호스트 · ISO 국가 코드만 남는다 — docs/analytics-events.md). utm_*는 주소에 실려 간다
// cf-connecting-ip: Workers의 API는 이것만 접속자 IP로 믿는다 (진입점이 정한 값 — workers/client-ip.ts). Node 진입점은 이 머리를 지우므로 그쪽에는 오지 않는다
const FORWARD = ['cookie', 'user-agent', 'accept-language', 'x-forwarded-for', 'cf-connecting-ip', 'cf-ipcountry', 'referer'];

/** API를 부르는 길. Cloudflare Worker 진입점이 서비스 바인딩으로 바꿔 끼운다 (없으면 전역 fetch — Node) */
type ApiTransport = (req: Request) => Promise<Response>;
let transport: ApiTransport | null = null;
export const setApiTransport = (t: ApiTransport | null): void => { transport = t; };

export async function apiFetch<T>(name: string, request: Request, params: Record<string, string | undefined> = {}): Promise<T> {
  const headers = new Headers();
  for (const h of FORWARD) { const v = request.headers.get(h); if (v) headers.set(h, v); }
  const page = pageUrl(request.url);
  // 들어온 도메인은 브라우저가 보낸 머리를 넘기지 않고 요청 주소의 호스트로 정한다
  headers.set(SITE_HEADER, siteOfHost(page.host, process.env.BETA_URL));
  const url = loadUrl(name, page, params, API_ORIGIN);
  const res = transport ? await transport(new Request(url, { headers, signal: request.signal })) : await fetch(url, { headers, signal: request.signal });
  return unwrap(decode<Envelope<T>>(await res.text()));
}

export function apiLoader<F extends LoadFn>(name: string) {
  return ({ request, params }: LoaderFunctionArgs): Promise<Loaded<F>> => apiFetch<Loaded<F>>(name, request, params);
}
