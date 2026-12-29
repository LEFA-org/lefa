// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/series.ts를 부른다)
import type * as M from '@api/actions/series';
import { rpc } from '@/lib/api';
export type { SeriesState } from '@api/actions/series';
export const { saveSeries, deleteSeries } = rpc<typeof M>('series');
