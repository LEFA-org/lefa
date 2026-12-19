-- 구매 계획이 Studio의 선택을 이어 받는다 (0069): wanted_lines에 원래 필요한 수량 · 줄의 새것/중고 · 창작자가 확인한 BrickLink 번호 · 색, wanted_lists에 만들 때 복사한 가격 기준, work_price_plans에 작품의 가격 기준.
-- 이미 있던 작품은 지금까지 평균가로 열렸으니 기준을 average로 못 박는다(저장된 기준이 없는 기존 작품은 평균). 행이 없는 작품 = 앞으로 만들어질 새 작품은 기본 기준으로 연다.
ALTER TABLE "wanted_lines" ADD COLUMN "required" integer;--> statement-breakpoint
ALTER TABLE "wanted_lines" ADD COLUMN "cond" text;--> statement-breakpoint
ALTER TABLE "wanted_lines" ADD COLUMN "bl_item" text;--> statement-breakpoint
ALTER TABLE "wanted_lines" ADD COLUMN "bl_color" integer;--> statement-breakpoint
ALTER TABLE "wanted_lists" ADD COLUMN "basis" text;--> statement-breakpoint
ALTER TABLE "work_price_plans" ADD COLUMN "basis" text;--> statement-breakpoint
ALTER TABLE "work_price_plans" ADD CONSTRAINT "work_price_plans_basis_check" CHECK ("work_price_plans"."basis" is null or "work_price_plans"."basis" in ('average', 'lowest'));--> statement-breakpoint
INSERT INTO "work_price_plans" ("project_id", "basis") SELECT "id", 'average' FROM "projects" ON CONFLICT ("project_id") DO UPDATE SET "basis" = 'average' WHERE "work_price_plans"."basis" IS NULL;
