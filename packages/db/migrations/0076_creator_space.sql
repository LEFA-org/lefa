-- 창작자 공간 (CREATOR_SPACE_ENABLED): 포트폴리오 · 시리즈 · 전시 · 스토리 쇼케이스 표, 댓글의 스토리 블록 · 관람 포인트 자리, 짧은 주소가 작품 밖(프로필 · 전시 · 시리즈)도 가리키게. 기존 short_links 줄은 target_kind='project'로, 기존 댓글은 그대로. 더하기만 한다
CREATE TABLE "exhibitions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"title" text NOT NULL,
	"starts_on" date,
	"ends_on" date,
	"venue" text DEFAULT '' NOT NULL,
	"role" text DEFAULT '' NOT NULL,
	"intro" text DEFAULT '' NOT NULL,
	"links" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"photo_media_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"mode" text DEFAULT 'record' NOT NULL,
	"visibility" text DEFAULT 'private' NOT NULL,
	"ended_behavior" text DEFAULT 'keep' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "exhibitions_mode_check" CHECK ("exhibitions"."mode" in ('record', 'page')),
	CONSTRAINT "exhibitions_visibility_check" CHECK ("exhibitions"."visibility" in ('public', 'unlisted', 'private')),
	CONSTRAINT "exhibitions_ended_behavior_check" CHECK ("exhibitions"."ended_behavior" in ('keep', 'notice'))
);
--> statement-breakpoint
CREATE TABLE "exhibits" (
	"exhibition_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"label_text" text DEFAULT '' NOT NULL,
	CONSTRAINT "exhibits_exhibition_id_project_id_pk" PRIMARY KEY("exhibition_id","project_id")
);
--> statement-breakpoint
CREATE TABLE "portfolios" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"draft" jsonb NOT NULL,
	"published" jsonb,
	"published_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "series" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"title" text NOT NULL,
	"intro" text DEFAULT '' NOT NULL,
	"cover_media_id" uuid,
	"world" text DEFAULT '' NOT NULL,
	"characters" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"timeline" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"visibility" text DEFAULT 'private' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "series_visibility_check" CHECK ("series"."visibility" in ('public', 'unlisted', 'private'))
);
--> statement-breakpoint
CREATE TABLE "series_works" (
	"series_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	CONSTRAINT "series_works_series_id_project_id_pk" PRIMARY KEY("series_id","project_id")
);
--> statement-breakpoint
CREATE TABLE "work_stories" (
	"work_id" uuid PRIMARY KEY NOT NULL,
	"draft" jsonb NOT NULL,
	"version" integer NOT NULL,
	"published" jsonb,
	"published_media_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"published_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "short_links" ALTER COLUMN "work_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "comments" ADD COLUMN "story_block_id" text;--> statement-breakpoint
ALTER TABLE "comments" ADD COLUMN "point_id" text;--> statement-breakpoint
ALTER TABLE "short_links" ADD COLUMN "target_kind" text DEFAULT 'project' NOT NULL;--> statement-breakpoint
ALTER TABLE "short_links" ADD COLUMN "target_id" uuid;--> statement-breakpoint
ALTER TABLE "exhibitions" ADD CONSTRAINT "exhibitions_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exhibits" ADD CONSTRAINT "exhibits_exhibition_id_exhibitions_id_fk" FOREIGN KEY ("exhibition_id") REFERENCES "public"."exhibitions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exhibits" ADD CONSTRAINT "exhibits_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portfolios" ADD CONSTRAINT "portfolios_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "series" ADD CONSTRAINT "series_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "series" ADD CONSTRAINT "series_cover_media_id_media_id_fk" FOREIGN KEY ("cover_media_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "series_works" ADD CONSTRAINT "series_works_series_id_series_id_fk" FOREIGN KEY ("series_id") REFERENCES "public"."series"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "series_works" ADD CONSTRAINT "series_works_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_stories" ADD CONSTRAINT "work_stories_work_id_projects_id_fk" FOREIGN KEY ("work_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "exhibitions_owner_idx" ON "exhibitions" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "exhibits_project_idx" ON "exhibits" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "series_owner_idx" ON "series" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "series_works_project_idx" ON "series_works" USING btree ("project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "short_links_target_key" ON "short_links" USING btree ("target_kind","target_id");--> statement-breakpoint
ALTER TABLE "short_links" ADD CONSTRAINT "short_links_target_kind_check" CHECK ("short_links"."target_kind" in ('project', 'profile', 'exhibition', 'series'));--> statement-breakpoint
ALTER TABLE "short_links" ADD CONSTRAINT "short_links_target_shape_check" CHECK (("short_links"."target_kind" = 'project') = ("short_links"."work_id" is not null) and ("short_links"."target_kind" = 'project') = ("short_links"."target_id" is null));