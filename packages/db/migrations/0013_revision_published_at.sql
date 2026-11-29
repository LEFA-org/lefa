ALTER TABLE "revisions" ADD COLUMN "published_at" timestamp with time zone;--> statement-breakpoint
-- 지금까지 남에게 보이던 버전: 현재 버전과 그보다 앞선 변환된 버전 (예전 버전 기록은 그대로 보인다), 공개 게시물에 붙은 버전
UPDATE "revisions" r SET "published_at" = r."created_at"
FROM "projects" p
WHERE r."project_id" = p."id" AND r."status" = 'ready' AND p."current_revision_id" IS NOT NULL
  AND r."number" <= (SELECT c."number" FROM "revisions" c WHERE c."id" = p."current_revision_id");--> statement-breakpoint
UPDATE "revisions" r SET "published_at" = r."created_at"
WHERE r."published_at" IS NULL AND r."status" = 'ready'
  AND EXISTS (SELECT 1 FROM "posts" po WHERE po."revision_id" = r."id" AND po."visibility" IN ('public', 'followers'));
