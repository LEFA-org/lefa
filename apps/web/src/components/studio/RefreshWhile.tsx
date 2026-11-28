'use client';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

// 변환 중인 버전이 있으면 몇 초마다 다시 그린다
export function RefreshWhile({ active, ms = 2000 }: { active: boolean; ms?: number }) {
  const router = useRouter();
  useEffect(() => { if (!active) return; const t = setInterval(() => router.refresh(), ms); return () => clearInterval(t); }, [active, ms, router]);
  return null;
}
