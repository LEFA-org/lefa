// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/exhibitions.ts를 부른다)
import type * as M from '@api/actions/exhibitions';
import { rpc } from '@/lib/api';
export type { ExhibitionState } from '@api/actions/exhibitions';
export const { saveExhibition, deleteExhibition } = rpc<typeof M>('exhibitions');
