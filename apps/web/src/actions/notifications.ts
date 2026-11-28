// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/notifications.ts를 부른다)
import type * as M from '@api/actions/notifications';
import { rpc } from '@/lib/api';
export const { markAllRead, markRead, dismiss } = rpc<typeof M>('notifications');
