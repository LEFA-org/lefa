'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Alert, Button, Field, Input } from '@lefa/ui';
import { apiFetch, ApiError, errorText } from '@/lib/client';
import { safeNext } from '@/lib/safe-next';

export function AuthForm({ mode, next }: { mode: 'login' | 'signup'; next: string }) {
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const body = Object.fromEntries(f.entries());
    setBusy(true);
    setError(null);
    setFieldErrors({});
    try {
      await apiFetch(mode === 'login' ? '/auth/login' : '/auth/signup', { body });
      // Full navigation so the server-rendered header picks up the new session.
      window.location.assign(safeNext(next));
    } catch (err) {
      setError(errorText(err));
      if (err instanceof ApiError && err.details) setFieldErrors(err.details);
      setBusy(false);
    }
  }

  const q = next !== '/' ? `?next=${encodeURIComponent(next)}` : '';
  return (
    <form className="form" onSubmit={onSubmit} noValidate>
      {error && <Alert tone="danger">{error}</Alert>}
      <Field label="이메일" error={fieldErrors.email}>
        {(id, d) => <Input id={id} aria-describedby={d} name="email" type="email" autoComplete="email" required />}
      </Field>
      <Field label="비밀번호" hint={mode === 'signup' ? '10자 이상' : undefined} error={fieldErrors.password}>
        {(id, d) => <Input id={id} aria-describedby={d} name="password" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength={mode === 'signup' ? 10 : undefined} />}
      </Field>
      {mode === 'signup' && (
        <>
          <Field label="표시 이름" error={fieldErrors.displayName}>
            {(id, d) => <Input id={id} aria-describedby={d} name="displayName" required maxLength={60} />}
          </Field>
          <Field label="핸들" hint="영문 소문자·숫자·밑줄 3~30자. 프로필 주소에 쓰여요." error={fieldErrors.handle}>
            {(id, d) => <Input id={id} aria-describedby={d} name="handle" required pattern="[a-z0-9_]{3,30}" autoCapitalize="none" />}
          </Field>
        </>
      )}
      <Button type="submit" disabled={busy}>{mode === 'login' ? '로그인' : '가입하기'}</Button>
      <p className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>
        {mode === 'login'
          ? <>계정이 없나요? <Link href={`/signup${q}`}>가입하기</Link></>
          : <>이미 계정이 있나요? <Link href={`/login${q}`}>로그인</Link> · 가입하면 <Link href="/legal/ugc">이용자 콘텐츠 정책</Link>과 <Link href="/legal/privacy">개인정보 처리 방침</Link>에 동의하게 됩니다.</>}
      </p>
    </form>
  );
}
