-- 초대 링크 (S3 · FND-06 · Figma AN07): 링크 표 · 가입 귀속 표, 새 이벤트 invite_opened, 새 혜택 종류 invite_links. 더하기만 한다 — 다시 돌려도 같다.
-- 하루 한 번 인덱스는 link_id까지 넣어 다시 만든다 (초대 링크는 링크마다 하루 한 사람 한 번 — 다른 종류는 link_id가 없어 뜻이 그대로)
CREATE TABLE IF NOT EXISTS "invite_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"project_id" uuid,
	"status" text DEFAULT 'active' NOT NULL,
	"repeats" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invite_links_status_check" CHECK ("invite_links"."status" in ('active', 'paused', 'review'))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "invite_signups" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"invite_id" uuid NOT NULL,
	"day" text NOT NULL,
	"visitor" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "analytics_events" DROP CONSTRAINT IF EXISTS "analytics_events_kind_check";--> statement-breakpoint
ALTER TABLE "entitlements" DROP CONSTRAINT IF EXISTS "entitlements_kind_check";--> statement-breakpoint
DROP INDEX IF EXISTS "analytics_events_daily_once_idx";--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "invite_links" ADD CONSTRAINT "invite_links_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "invite_links" ADD CONSTRAINT "invite_links_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "invite_signups" ADD CONSTRAINT "invite_signups_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "invite_signups" ADD CONSTRAINT "invite_signups_invite_id_invite_links_id_fk" FOREIGN KEY ("invite_id") REFERENCES "public"."invite_links"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "invite_links_code_key" ON "invite_links" USING btree ("code");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "invite_links_owner_idx" ON "invite_links" USING btree ("owner_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "invite_signups_once_key" ON "invite_signups" USING btree ("invite_id","day","visitor");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "analytics_events_daily_once_idx" ON "analytics_events" USING btree ("kind","day","visitor",coalesce("target_id", '00000000-0000-0000-0000-000000000000'::uuid),coalesce("link_id", '00000000-0000-0000-0000-000000000000'::uuid)) WHERE "analytics_events"."kind" in ('landing_view', 'work_view', 'profile_view', 'post_view', 'parts_viewed', 'invite_opened') and "analytics_events"."visitor" is not null;--> statement-breakpoint
ALTER TABLE "analytics_events" ADD CONSTRAINT "analytics_events_kind_check" CHECK ("analytics_events"."kind" in ('landing_view', 'signup_completed', 'import_completed', 'work_published', 'media_rendered', 'media_downloaded', 'share_clicked', 'external_link_clicked', 'parts_exported', 'work_view', 'profile_view', 'post_view', 'parts_viewed', 'invite_opened'));--> statement-breakpoint
ALTER TABLE "entitlements" ADD CONSTRAINT "entitlements_kind_check" CHECK ("entitlements"."kind" in ('media_video_monthly', 'media_image_monthly', 'founding_badge', 'invite_links'));
