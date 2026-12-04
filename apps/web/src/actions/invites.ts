// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/invites.ts를 부른다)
import type * as M from '@api/actions/invites';
import { rpc } from '@/lib/api';
export type { InviteState } from '@api/actions/invites';
export const { createInviteLink, renameInviteLink, stopInviteLink, resumeInviteLink, deleteInviteLink } = rpc<typeof M>('invites');
