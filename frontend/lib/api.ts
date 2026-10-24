import { cookies } from 'next/headers';
import type { Me } from './types';

const BACKEND = process.env.BACKEND_URL ?? 'http://127.0.0.1:4000';

export type ApiResult<T> = { ok: true; status: number; data: T } | { ok: false; status: number; error: { code: string; message: string } };

/**
 * Server-side backend call forwarding the visitor's session cookie.
 * Permission decisions stay in the API; pages render whatever it returns.
 */
export async function serverApi<T>(path: string): Promise<ApiResult<T>> {
  const jar = await cookies();
  const cookie = jar.getAll().map((c) => `${c.name}=${encodeURIComponent(c.value)}`).join('; ');
  let res: Response;
  try {
    res = await fetch(`${BACKEND}/api/v1${path}`, { headers: cookie ? { cookie } : {}, cache: 'no-store' });
  } catch {
    return { ok: false, status: 503, error: { code: 'unavailable', message: '서버에 연결할 수 없습니다.' } };
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) return { ok: false, status: res.status, error: body.error ?? { code: 'error', message: '오류가 발생했습니다.' } };
  return { ok: true, status: res.status, data: body as T };
}

export async function getMe(): Promise<Me | null> {
  const r = await serverApi<Me>('/me');
  return r.ok ? r.data : null;
}
