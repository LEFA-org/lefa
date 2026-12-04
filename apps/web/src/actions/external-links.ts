// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/external-links.ts를 부른다)
import type * as M from '@api/actions/external-links';
import { rpc } from '@/lib/api';
export type { LinkState } from '@api/actions/external-links';
export const { addExternalLink, updateExternalLink, removeExternalLink, saveExternalLinks, reorderExternalLinks } = rpc<typeof M>('external-links');
