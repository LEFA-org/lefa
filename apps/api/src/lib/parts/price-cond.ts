// 작품의 가격 상태는 두 가지다 (2026-12-22): "새것"과 "새것과 중고 포함"(싼 매물부터 채운다). 중고만 고르는 선택지는 없다.
// DB의 part_condition 값은 그대로 'new' · 'used'인데, 저장된 'used'는 이제 "새것과 중고 포함"을 뜻한다 — 새 마이그레이션 없이 경계(여기)에서 'any'로 바꾼다.
// 이 값을 쓰는 곳: 견적(estimateLines) · 구매 계획 만들기(createWantedFromProject) · 내보내기(missing.ts). 새것 · 중고 합계는 늘 "새것과 중고 포함" ≤ "새것".
import type { PartCondition } from '@lefa/db';

/** 줄에 허용하는 상태: 새것만 · 새것과 중고 */
export type PriceCond = 'new' | 'any';
/** 구매 목록 줄의 조건을 읽을 때: 옛 'used'(중고만)는 "새것과 중고 포함"(any)으로. 마이그레이션 0070이 저장된 값을 이미 바꿨지만 (늦게 합쳐진 브랜치 · 되돌린 DB 대비) 읽는 쪽도 같은 규칙을 쓴다 — 작품 쪽(priceCondOf)과 구매 계획 쪽 합계가 갈리지 않게 */
export const lineCondOf = <T extends string | null | undefined>(c: T): T | 'any' => (c === 'used' ? 'any' : c);
export const priceCondOf = (c: PartCondition | null | undefined): PriceCond => (c === 'used' ? 'any' : 'new');
