'use client';
import { useRouter } from 'next/navigation';
import { useTransition, type ReactNode } from 'react';
import { Button, useToast } from 'ultima-ds';

type Result = { ok?: boolean; error?: string; message?: string } | undefined | void;

// 서버 액션 하나를 부르는 버튼. 결과는 토스트로
export function ActionButton({ action, children, variant = 'secondary', size = 'sm', icon, confirm }: { action: () => Promise<Result>; children: ReactNode; variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'soft'; size?: 'sm' | 'md'; icon?: ReactNode; confirm?: string }) {
  const [pending, start] = useTransition(); const { toast } = useToast(); const router = useRouter();
  return (
    <Button variant={variant} size={size} leadingIcon={icon} loading={pending} onClick={() => {
      if (confirm && !window.confirm(confirm)) return;
      start(async () => { const r = await action(); if (r?.error) toast({ title: r.error, tone: 'danger' }); else if (r?.message) toast({ title: r.message, tone: 'success' }); router.refresh(); });
    }}>{children}</Button>
  );
}
