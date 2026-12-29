-- 탐색 · 검색의 거르기: 작품의 제작 방식 · 주제 · 설계와 다른 점. 더하기만 한다
ALTER TABLE "projects" ADD COLUMN "production_method" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "topics" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "design_diff_note" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_production_method_check" CHECK ("projects"."production_method" is null or "projects"."production_method" in ('physical', 'digital', 'hybrid'));