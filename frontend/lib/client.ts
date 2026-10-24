'use client';

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly details?: Record<string, string[]>) {
    super(message);
  }
}

/** Browser-side call through the same-origin `/api` rewrite (session cookie is first-party). */
export async function apiFetch<T = unknown>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(`/api/v1${path}`, {
    method: init.method ?? (init.body !== undefined ? 'POST' : 'GET'),
    credentials: 'include',
    headers: init.body !== undefined ? { 'content-type': 'application/json' } : undefined,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(res.status, body.error?.code ?? 'error', body.error?.message ?? '오류가 발생했습니다.', body.error?.details);
  }
  return body as T;
}

/** First field error (zod flatten shape) or the message. */
export function errorText(e: unknown): string {
  if (e instanceof ApiError) {
    const first = e.details && Object.entries(e.details).find(([, v]) => Array.isArray(v) && v.length);
    return first ? `${e.message} (${first[0]}: ${first[1]![0]})` : e.message;
  }
  return (e as Error)?.message ?? '오류가 발생했습니다.';
}
