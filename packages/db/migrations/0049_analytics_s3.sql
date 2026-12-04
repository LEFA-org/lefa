-- S3 · Studio › Analytics: 새 이벤트 종류(post_view · parts_viewed)와 링크별 클릭(link_id). 더하기만 한다 — 다시 돌려도 같다.
-- 종류 제약은 지금까지의 모든 종류(media_rendered · media_downloaded 포함) + 새 둘. 하루 한 번 인덱스는 조회류(새 둘 포함)로 다시 만든다
ALTER TABLE "analytics_events" DROP CONSTRAINT IF EXISTS "analytics_events_kind_check";--> statement-breakpoint
ALTER TABLE "analytics_events" ADD CONSTRAINT "analytics_events_kind_check" CHECK ("analytics_events"."kind" in ('landing_view', 'signup_completed', 'import_completed', 'work_published', 'media_rendered', 'media_downloaded', 'share_clicked', 'external_link_clicked', 'parts_exported', 'work_view', 'profile_view', 'post_view', 'parts_viewed'));--> statement-breakpoint
ALTER TABLE "analytics_events" ADD COLUMN IF NOT EXISTS "link_id" uuid;--> statement-breakpoint
DROP INDEX IF EXISTS "analytics_events_daily_once_idx";--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "analytics_events_daily_once_idx" ON "analytics_events" USING btree ("kind","day","visitor",coalesce("target_id", '00000000-0000-0000-0000-000000000000'::uuid)) WHERE "analytics_events"."kind" in ('landing_view', 'work_view', 'profile_view', 'post_view', 'parts_viewed') and "analytics_events"."visitor" is not null;
