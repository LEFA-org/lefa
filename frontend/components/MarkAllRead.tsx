'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@lefa/ui';
import { apiFetch } from '@/lib/client';

export function MarkAllRead() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button size="sm" variant="secondary" disabled={busy} onClick={async () => {
      setBusy(true);
      await apiFetch('/me/notifications/read', { body: { all: true } }).catch(() => {});
      router.refresh();
      setBusy(false);
    }}>모두 읽음</Button>
  );
}
