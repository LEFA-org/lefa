-- Media Lab v2 · slice 1 (ML-002 · ML-005 · ML-028): 영상 프로젝트와 그 파일, 그리고 media_jobs에서 프로젝트를 가리키는 열. 더하기만 한다 — 다시 돌려도 같다
CREATE TABLE IF NOT EXISTS "media_projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"title" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"aspect" text DEFAULT '9:16' NOT NULL,
	"duration_s" integer DEFAULT 20 NOT NULL,
	"template" text DEFAULT 'blank' NOT NULL,
	"source_kind" text NOT NULL,
	"work_id" uuid,
	"model_revision_id" uuid,
	"visibility" text DEFAULT 'private' NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "media_projects_status_check" CHECK ("media_projects"."status" in ('draft', 'ready', 'archived')),
	CONSTRAINT "media_projects_source_check" CHECK ("media_projects"."source_kind" in ('work', 'upload', 'photos', 'sample')),
	CONSTRAINT "media_projects_aspect_check" CHECK ("media_projects"."aspect" in ('9:16', '16:9', '1:1', '4:5')),
	CONSTRAINT "media_projects_visibility_check" CHECK ("media_projects"."visibility" = 'private'),
	CONSTRAINT "media_projects_duration_check" CHECK ("media_projects"."duration_s" between 1 and 600)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "media_project_assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"bytes" bigint,
	"media_id" uuid,
	"revision_id" uuid,
	"status" text DEFAULT 'pending' NOT NULL,
	"meta" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "media_project_assets_kind_check" CHECK ("media_project_assets"."kind" in ('model', 'image', 'video', 'audio')),
	CONSTRAINT "media_project_assets_status_check" CHECK ("media_project_assets"."status" in ('pending', 'ready', 'failed'))
);
--> statement-breakpoint
ALTER TABLE "media_jobs" ADD COLUMN IF NOT EXISTS "media_project_id" uuid;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "media_project_assets" ADD CONSTRAINT "media_project_assets_project_id_media_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."media_projects"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "media_project_assets" ADD CONSTRAINT "media_project_assets_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "media_project_assets" ADD CONSTRAINT "media_project_assets_revision_id_revisions_id_fk" FOREIGN KEY ("revision_id") REFERENCES "public"."revisions"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "media_projects" ADD CONSTRAINT "media_projects_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "media_projects" ADD CONSTRAINT "media_projects_work_id_projects_id_fk" FOREIGN KEY ("work_id") REFERENCES "public"."projects"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "media_projects" ADD CONSTRAINT "media_projects_model_revision_id_revisions_id_fk" FOREIGN KEY ("model_revision_id") REFERENCES "public"."revisions"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "media_jobs" ADD CONSTRAINT "media_jobs_media_project_id_media_projects_id_fk" FOREIGN KEY ("media_project_id") REFERENCES "public"."media_projects"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "media_project_assets_project_idx" ON "media_project_assets" USING btree ("project_id","position");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "media_project_assets_media_idx" ON "media_project_assets" USING btree ("media_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "media_projects_owner_idx" ON "media_projects" USING btree ("owner_id","updated_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "media_projects_work_idx" ON "media_projects" USING btree ("work_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "media_jobs_media_project_idx" ON "media_jobs" USING btree ("media_project_id");
