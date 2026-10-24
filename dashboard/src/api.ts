export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly details?: unknown) {
    super(message);
  }
}

export async function api<T = any>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(`/api/v1${path}`, {
    method: init.method ?? 'GET',
    credentials: 'include',
    headers: init.body !== undefined ? { 'content-type': 'application/json' } : undefined,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const e = data?.error ?? {};
    throw new ApiError(res.status, e.code ?? 'error', e.message ?? `요청 실패 (${res.status})`, e.details);
  }
  return data as T;
}

export function errorText(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 401) return '로그인이 필요합니다.';
    if (e.status === 403) return `권한이 없습니다. ${e.message !== '권한이 없습니다.' ? e.message : ''}`.trim();
    // Field errors (zod flatten shape) only; constraint/structured details are not user-facing.
    const fields = e.details && typeof e.details === 'object' && !('constraint' in (e.details as object))
      ? Object.entries(e.details as Record<string, unknown>).filter(([, v]) => Array.isArray(v) && v.length)
      : [];
    const details = fields.length ? ' — ' + fields.map(([k, v]) => `${k}: ${(v as string[]).join(', ')}`).join('; ') : '';
    return e.message + details;
  }
  return (e as Error)?.message ?? '알 수 없는 오류';
}

export const fmtDate = (s?: string | null) => (s ? new Date(s).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' }) : '—');

export const FRONTEND_URL = (import.meta.env.VITE_FRONTEND_URL as string | undefined) ?? 'http://localhost:3000';

export interface Me {
  user: { id: string; email: string; displayName: string };
  profile: { handle: string };
  roles: string[];
}

export const isStaff = (me: Me | null) => !!me && (me.roles.includes('moderator') || me.roles.includes('admin'));
