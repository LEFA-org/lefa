-- 부품 가격의 새 기본 (0070, 데이터만 · 스키마 변경 없음). 주인 결정 2026-12-22: 이미 만든 작품도 새 기본으로 연다.
-- 1) 작품에 저장된 가격 기준 average → lowest. 0069가 이미 있던 작품 전부에 'average'를 못 박아 둬서 새 기본(수량 기준 부품가)이 새 작품에만 적용되고 있었다. 기준 칸이 비어 있는 작품은 원래 기본으로 열려 건드리지 않는다.
-- 2) 작품에서 만든 구매 목록이 복사해 둔 기준도 같이: wanted_lists.basis average → lowest (직접 만든 목록은 칸이 비어 있어 그대로 평균).
-- 3) 구매 목록의 "중고만"(used) → "새것과 중고 포함"(any): 줄의 기본 wanted_lines.cond, 줄마다 직접 고른 wanted_line_edits.condition.
--    work_price_plans.cond · part_conditions.cond는 CHECK가 ('new','used')라 그대로 두고 읽는 쪽이 used를 "새것과 중고 포함"으로 읽는다. wanted_plans(이미 계산한 계획의 결과·스냅샷)는 고치지 않는다 — 입력 지문이 달라져 "오래됐다"고 뜨고 다시 계산하면 새 기본으로 나온다.
-- 다시 돌려도 같다(조건에 맞는 행만 바꾼다). 되돌리려면: 되돌릴 행을 알 수 없어(옛 average · used가 어느 행이었는지 남기지 않는다) 자동으로는 안 된다.
--   작품 기준만 다시 평균으로 하려면 UPDATE "work_price_plans" SET "basis" = 'average'; (모든 작품이 평균으로 돌아간다 — 0069의 처음 상태) 로 되돌릴 수 있다.
UPDATE "work_price_plans" SET "basis" = 'lowest' WHERE "basis" = 'average';--> statement-breakpoint
UPDATE "wanted_lists" SET "basis" = 'lowest' WHERE "basis" = 'average';--> statement-breakpoint
UPDATE "wanted_lines" SET "cond" = 'any' WHERE "cond" = 'used';--> statement-breakpoint
UPDATE "wanted_line_edits" SET "condition" = 'any' WHERE "condition" = 'used';
