'use client';
import { ArrowLeft } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { IconButton } from 'ultima-ds';

// 이 사이트 안에서 왔으면 뒤로, 바로 들어왔으면 fallback으로
export function BackButton({ fallback, label = 'Back' }: { fallback: string; label?: string }) {
  const router = useRouter();
  return <IconButton variant="secondary" icon={<ArrowLeft size={16} />} aria-label={label}
    onClick={() => { if (document.referrer && new URL(document.referrer).origin === location.origin && history.length > 1) router.back(); else router.push(fallback); }} />;
}
