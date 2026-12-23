// 구매 계획의 줄 → 가장 싼 판매자의 BrickLink 매장. 순수 규칙만 (서버 · 화면이 같이 쓴다)
import type { SellerLot } from '../bricklink';
import { STORE_LINK } from './store-link-config';

/** 줄의 단가 기준: 새것이면 N, 중고면 U, 둘 다면(X) 둘 다 물어 싼 쪽 */
export type RowCond = 'N' | 'U' | 'X';
export const condsToAsk = (c: RowCond): ('N' | 'U')[] => (c === 'N' ? ['N'] : c === 'U' ? ['U'] : ['N', 'U']);

/** 매장 주소의 호스트는 상수다 — 서버가 준 값은 이름 한 조각으로만 쓴다 (오픈 리다이렉트 방지) */
export const STORE_ORIGIN = 'https://store.bricklink.com';
/** BrickLink 매장 이름으로 받아들이는 모양: 글자 · 숫자 · . _ - 공백(글자나 숫자가 하나는 있어야 한다 — '.' · '..' 같은 경로 조각은 거른다). 경로 · 쿼리 문자는 거른다 */
export const isStoreName = (s: unknown): s is string => typeof s === 'string' && s === s.trim() && s.length > 0 && s.length <= STORE_LINK.storeNameMax && /^[\p{L}\p{N}._ -]+$/u.test(s) && /[\p{L}\p{N}]/u.test(s);
/**
 * 매장 주소. BrickLink 판매 목록이 쓰는 형식 그대로 store.bricklink.com/<판매자>?itemID=<lot 번호> — 그 판매자의 그 부품 줄이 열린다.
 * lot 번호가 없거나 양의 정수가 아니면 매장 첫 화면까지만 간다. 이름이 모양에 안 맞으면 null — 부르는 쪽이 그 부품 · 색 판매 목록으로 간다
 */
export const blStoreHref = (store: unknown, lot?: unknown): string | null => {
  if (!isStoreName(store)) return null;
  const base = `${STORE_ORIGIN}/${encodeURIComponent(store)}`;
  return typeof lot === 'number' && Number.isSafeInteger(lot) && lot > 0 ? `${base}?itemID=${lot}` : base;
};

/** 가장 싼 lot의 매장. 값이 같으면 평점이 높은 쪽, 그다음 수량이 많은 쪽. 쓸 수 있는 매장 이름이 없으면 null */
export function cheapestStore(lots: SellerLot[]): { store: string; unit: number; lot?: number } | null {
  const ok = lots.filter((l) => isStoreName(l.seller) && Number.isFinite(l.unit) && l.unit > 0);
  if (!ok.length) return null;
  const best = [...ok].sort((a, b) => a.unit - b.unit || (b.feedback ?? -1) - (a.feedback ?? -1) || b.qty - a.qty)[0]!;
  return { store: best.seller!, unit: best.unit, ...(best.lot ? { lot: best.lot } : {}) };
}

/** 한 번의 조회 결과. store가 없으면 이유와 함께 폴백(그 부품 · 색 판매 목록)으로 간다 */
export type StoreLookup = { store: string; lot?: number } | { store: null; why: 'none' | 'limit' | 'off' };
