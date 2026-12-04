-- Founding Creators · 혜택 · 창작자 피드백 (S2 · FND-01 ~ 05). 더하기만 한다 — 다시 돌려도 같다. 숫자(한도 · 기간 · 자리 수)는 DB가 아니라 apps/api/src/lib/founding-config.ts
ALTER TYPE "public"."notification_kind" ADD VALUE IF NOT EXISTS 'founding';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "creator_applications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"number" integer GENERATED ALWAYS AS IDENTITY (sequence name "creator_applications_number_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"user_id" uuid NOT NULL,
	"round" integer NOT NULL,
	"status" text DEFAULT 'received' NOT NULL,
	"builds" text[] DEFAULT '{}'::text[] NOT NULL,
	"links" text[] DEFAULT '{}'::text[] NOT NULL,
	"work_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"message" text DEFAULT '' NOT NULL,
	"own_builds" boolean DEFAULT false NOT NULL,
	"email_news" boolean DEFAULT false NOT NULL,
	"assignee_id" uuid,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"reason" text,
	"message_to_applicant" text,
	"apply_again_after" timestamp with time zone,
	"duplicate_of" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "creator_applications_status_check" CHECK ("creator_applications"."status" in ('received', 'approved', 'rejected', 'duplicate', 'withdrawn'))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "creator_feedback" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"message" text NOT NULL,
	"project_id" uuid,
	"screenshot_media_id" uuid,
	"may_email" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'sent' NOT NULL,
	"read_by" uuid,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "creator_feedback_kind_check" CHECK ("creator_feedback"."kind" in ('idea', 'broken', 'missing', 'other')),
	CONSTRAINT "creator_feedback_status_check" CHECK ("creator_feedback"."status" in ('sent', 'read'))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "entitlements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"limit" integer,
	"period" text,
	"source" text NOT NULL,
	"application_id" uuid,
	"starts_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ends_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"revoked_by" uuid,
	"revoke_reason" text,
	"revoke_message" text,
	"note" text DEFAULT '' NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "entitlements_kind_check" CHECK ("entitlements"."kind" in ('media_video_monthly', 'media_image_monthly', 'founding_badge')),
	CONSTRAINT "entitlements_source_check" CHECK ("entitlements"."source" in ('free', 'founding', 'grant')),
	CONSTRAINT "entitlements_period_check" CHECK ("entitlements"."period" is null or "entitlements"."period" in ('month', 'once')),
	CONSTRAINT "entitlements_limit_check" CHECK ("entitlements"."limit" is null or "entitlements"."limit" >= 0)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "founding_rounds" (
	"round" integer PRIMARY KEY NOT NULL,
	"closed_at" timestamp with time zone,
	"closed_by" uuid
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "founding_watchers" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "creator_applications" ADD CONSTRAINT "creator_applications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "creator_applications" ADD CONSTRAINT "creator_applications_assignee_id_users_id_fk" FOREIGN KEY ("assignee_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "creator_applications" ADD CONSTRAINT "creator_applications_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "creator_feedback" ADD CONSTRAINT "creator_feedback_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "creator_feedback" ADD CONSTRAINT "creator_feedback_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "creator_feedback" ADD CONSTRAINT "creator_feedback_screenshot_media_id_media_id_fk" FOREIGN KEY ("screenshot_media_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "creator_feedback" ADD CONSTRAINT "creator_feedback_read_by_users_id_fk" FOREIGN KEY ("read_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "entitlements" ADD CONSTRAINT "entitlements_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "entitlements" ADD CONSTRAINT "entitlements_application_id_creator_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."creator_applications"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "entitlements" ADD CONSTRAINT "entitlements_revoked_by_users_id_fk" FOREIGN KEY ("revoked_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "entitlements" ADD CONSTRAINT "entitlements_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "founding_rounds" ADD CONSTRAINT "founding_rounds_closed_by_users_id_fk" FOREIGN KEY ("closed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "founding_watchers" ADD CONSTRAINT "founding_watchers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "creator_applications_number_key" ON "creator_applications" USING btree ("number");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "creator_applications_user_idx" ON "creator_applications" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "creator_applications_status_idx" ON "creator_applications" USING btree ("status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "creator_applications_open_key" ON "creator_applications" USING btree ("user_id") WHERE "creator_applications"."status" = 'received';--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "creator_feedback_user_idx" ON "creator_feedback" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "creator_feedback_status_idx" ON "creator_feedback" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "entitlements_user_kind_idx" ON "entitlements" USING btree ("user_id","kind");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "entitlements_created_idx" ON "entitlements" USING btree ("created_at");