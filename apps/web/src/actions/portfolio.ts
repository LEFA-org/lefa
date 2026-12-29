// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/portfolio.ts를 부른다)
import type * as M from '@api/actions/portfolio';
import { rpc } from '@/lib/api';
export type { PortfolioState } from '@api/actions/portfolio';
export const { savePortfolioDraft, publishPortfolio, unpublishPortfolio } = rpc<typeof M>('portfolio');
