// Ops 두 칸 화면(Testers · Inbox)이 한 화면에서 여러 로더를 함께 읽는 길. 주소의 검색어는 그대로 넘기고, 필요한 것만 덮어쓴다
import type { ClientLoaderFunctionArgs } from 'react-router';
import { decode, type Envelope, type LoadFn } from '@api/wire';
import { loadUrl, unwrap, type Loaded } from './api';

export async function opsLoad<F extends LoadFn>(name: string, { request, params }: ClientLoaderFunctionArgs, over: Record<string, string | undefined> = {}, withParams: Record<string, string> = {}): Promise<Loaded<F>> {
  const url = new URL(request.url);
  for (const [k, v] of Object.entries(over)) { if (v === undefined) url.searchParams.delete(k); else url.searchParams.set(k, v); }
  const res = await fetch(loadUrl(name, url, { ...params, ...withParams }), { credentials: 'same-origin', signal: request.signal });
  return unwrap(decode<Envelope<Loaded<F>>>(await res.text()));
}
