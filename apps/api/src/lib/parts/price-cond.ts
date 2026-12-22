// 작품의 가격 상태는 두 가지다 (2026-12-22): "새것"과 "새것과 중고 포함"(싼 매물부터 채운다). 중고만 고르는 선택지는 없다.
// DB의 part_condition 값은 그대로 'new' · 'used'인데, 저장된 'used'는 이제 "새것과 중고 포함"을 뜻한다 — 새 마이그레이션 없이 경계(여기)에서 'any'로 바꾼다.
// 이 값을 쓰는 곳: 견적(estimateLines) · 구매 계획 만들기(createWantedFromProject) · 내보내기(missing.ts). 새것 · 중고 합계는 늘 "새것과 중고 포함" ≤ "새것".
import type { PartCondition } from '@lefa/db';

/** 줄에 허용하는 상태: 새것만 · 새것과 중고 */
export type PriceCond = 'new' | 'any';
export const priceCondOf = (c: PartCondition | null | undefined): PriceCond => (c === 'used' ? 'any' : 'new');
