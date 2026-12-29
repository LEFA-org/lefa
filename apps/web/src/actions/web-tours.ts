// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/web-tours.ts를 부른다)
import type * as M from '@api/actions/web-tours';
import { rpc } from '@/lib/api';
export const { linkTour, publishTour, unpublishTour } = rpc<typeof M>('web-tours');
