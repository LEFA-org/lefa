// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/part-colors.ts를 부른다)
import type * as M from '@api/actions/part-colors';
import { rpc } from '@/lib/api';
export type { ColourState } from '@api/actions/part-colors';
export const { chooseColour } = rpc<typeof M>('part-colors');
