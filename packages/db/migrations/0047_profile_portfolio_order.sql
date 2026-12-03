-- Studio › Portfolio (S1 · PTF-06): 프로필의 작품 순서(최신순 · 직접 정한 순서)와 컬렉션 순서. 더하기만 한다 — 다시 돌려도 같다
ALTER TABLE "profiles" ADD COLUMN IF NOT EXISTS "works_sort" text DEFAULT 'recent' NOT NULL;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN IF NOT EXISTS "works_order" uuid[] DEFAULT '{}'::uuid[] NOT NULL;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN IF NOT EXISTS "collection_order" uuid[] DEFAULT '{}'::uuid[] NOT NULL;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "profiles" ADD CONSTRAINT "profiles_works_sort_check" CHECK ("profiles"."works_sort" in ('recent', 'custom'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
