'use client';
import { useEffect } from 'react';
import { markAllRead } from '@/app/actions/notifications';

// 알림 화면을 열면 읽음으로 — 화면에는 이번에 새로 온 것을 강조한 채로 둔다
export function MarkRead({ unread }: { unread: number }) {
  useEffect(() => { if (unread > 0) void markAllRead(); }, [unread]);
  return null;
}
