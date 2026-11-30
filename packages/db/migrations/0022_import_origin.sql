ALTER TABLE "media" ADD COLUMN "origin" jsonb;--> statement-breakpoint
ALTER TABLE "posts" ADD COLUMN "origin" jsonb;--> statement-breakpoint
-- 지금까지 가져와 만든 글: 원래 출처를 채우고, 원래 날짜로 넣었던 만든 날짜는 가져온 날로 되돌린다
WITH src AS (
  SELECT DISTINCT ON (i."post_id") i."post_id", i."external_id", i."source_url", i."taken_at", j."source", j."stats"->>'account' AS account, coalesce(j."completed_at", j."updated_at") AS imported_at
  FROM "import_items" i JOIN "import_jobs" j ON j."id" = i."job_id"
  WHERE i."post_id" IS NOT NULL AND i."status" = 'imported'
  ORDER BY i."post_id", i."taken_at" NULLS LAST
)
UPDATE "posts" p SET
  "origin" = jsonb_build_object('provider', src."source", 'externalId', src."external_id", 'url', src."source_url", 'postedAt', to_jsonb(src."taken_at"), 'account', src.account),
  "created_at" = CASE WHEN p."created_at" = src."taken_at" THEN src.imported_at ELSE p."created_at" END
FROM src WHERE p."id" = src."post_id" AND p."origin" IS NULL;
