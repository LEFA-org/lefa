// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/commerce.ts를 부른다)
import type * as M from '@api/actions/commerce';
import { rpc } from '@/lib/api';
export type { CommerceState } from '@api/actions/commerce';
export const { getPartsForProject, requestQuote, checkout, withdrawQuote, payOrder, cancelOrder, addToParts, approveQuote, saveQuoteOptions, refreshMarketPrices, rejectQuote, createProcurement, placePO, answerPO, inspectPO, cancelShortfall, ship, reorderShortfall, markDelivered, importOffers, addSupplier, setSupplierStatus, resolvePayment, retryRefund } = rpc<typeof M>('commerce');
