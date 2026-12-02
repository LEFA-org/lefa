CREATE TYPE "public"."instruction_report_kind" AS ENUM('wrong_part', 'missing_step', 'wrong_color', 'unclear', 'other');--> statement-breakpoint
CREATE TYPE "public"."instruction_report_status" AS ENUM('open', 'acknowledged', 'fixed', 'declined');--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'instructions_report';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'instructions_report_update';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'build_record';--> statement-breakpoint
CREATE TABLE "bom_color_choices" (
	"user_id" uuid NOT NULL,
	"revision_id" uuid NOT NULL,
	"part" text NOT NULL,
	"color" integer NOT NULL,
	"chosen_color" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bom_color_choices_user_id_revision_id_part_color_pk" PRIMARY KEY("user_id","revision_id","part","color")
);
--> statement-breakpoint
CREATE TABLE "build_progress" (
	"user_id" uuid NOT NULL,
	"revision_id" uuid NOT NULL,
	"step" integer DEFAULT 1 NOT NULL,
	"total" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "build_progress_user_id_revision_id_pk" PRIMARY KEY("user_id","revision_id")
);
--> statement-breakpoint
CREATE TABLE "build_record_media" (
	"record_id" uuid NOT NULL,
	"media_id" uuid NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "build_record_media_record_id_media_id_pk" PRIMARY KEY("record_id","media_id")
);
--> statement-breakpoint
CREATE TABLE "build_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"revision_id" uuid,
	"user_id" uuid NOT NULL,
	"review" text DEFAULT '' NOT NULL,
	"is_public" boolean DEFAULT false NOT NULL,
	"notified_at" timestamp with time zone,
	"hidden_at" timestamp with time zone,
	"moderation" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "instruction_pdfs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"revision_id" uuid,
	"media_id" uuid,
	"published_media_id" uuid,
	"retired_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "instruction_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"revision_id" uuid,
	"reporter_id" uuid NOT NULL,
	"kind" "instruction_report_kind" NOT NULL,
	"step" integer,
	"pdf_page" integer,
	"pdf_media_id" uuid,
	"body" text DEFAULT '' NOT NULL,
	"status" "instruction_report_status" DEFAULT 'open' NOT NULL,
	"creator_note" text DEFAULT '' NOT NULL,
	"handled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "revision_step_images" (
	"revision_id" uuid NOT NULL,
	"step" integer NOT NULL,
	"media_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "revision_step_images_revision_id_step_pk" PRIMARY KEY("revision_id","step")
);
--> statement-breakpoint
CREATE TABLE "wanted_line_edits" (
	"list_id" uuid NOT NULL,
	"part" text NOT NULL,
	"color" integer NOT NULL,
	"excluded" boolean DEFAULT false NOT NULL,
	"qty" integer,
	"condition" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wanted_line_edits_list_id_part_color_pk" PRIMARY KEY("list_id","part","color")
);
--> statement-breakpoint
CREATE TABLE "wanted_substitutions" (
	"list_id" uuid NOT NULL,
	"owner_id" uuid NOT NULL,
	"part" text NOT NULL,
	"color" integer NOT NULL,
	"hidden" boolean DEFAULT false NOT NULL,
	"alt_id" text NOT NULL,
	"kind" text NOT NULL,
	"approved_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wanted_substitutions_list_id_part_color_hidden_pk" PRIMARY KEY("list_id","part","color","hidden")
);
--> statement-breakpoint
ALTER TABLE "wanted_plans" ADD COLUMN "snapshot" jsonb;--> statement-breakpoint
ALTER TABLE "bom_color_choices" ADD CONSTRAINT "bom_color_choices_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bom_color_choices" ADD CONSTRAINT "bom_color_choices_revision_id_revisions_id_fk" FOREIGN KEY ("revision_id") REFERENCES "public"."revisions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "build_progress" ADD CONSTRAINT "build_progress_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "build_progress" ADD CONSTRAINT "build_progress_revision_id_revisions_id_fk" FOREIGN KEY ("revision_id") REFERENCES "public"."revisions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "build_record_media" ADD CONSTRAINT "build_record_media_record_id_build_records_id_fk" FOREIGN KEY ("record_id") REFERENCES "public"."build_records"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "build_record_media" ADD CONSTRAINT "build_record_media_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "build_records" ADD CONSTRAINT "build_records_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "build_records" ADD CONSTRAINT "build_records_revision_id_revisions_id_fk" FOREIGN KEY ("revision_id") REFERENCES "public"."revisions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "build_records" ADD CONSTRAINT "build_records_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instruction_pdfs" ADD CONSTRAINT "instruction_pdfs_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instruction_pdfs" ADD CONSTRAINT "instruction_pdfs_revision_id_revisions_id_fk" FOREIGN KEY ("revision_id") REFERENCES "public"."revisions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instruction_pdfs" ADD CONSTRAINT "instruction_pdfs_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instruction_pdfs" ADD CONSTRAINT "instruction_pdfs_published_media_id_media_id_fk" FOREIGN KEY ("published_media_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instruction_reports" ADD CONSTRAINT "instruction_reports_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instruction_reports" ADD CONSTRAINT "instruction_reports_revision_id_revisions_id_fk" FOREIGN KEY ("revision_id") REFERENCES "public"."revisions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instruction_reports" ADD CONSTRAINT "instruction_reports_reporter_id_users_id_fk" FOREIGN KEY ("reporter_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instruction_reports" ADD CONSTRAINT "instruction_reports_pdf_media_id_media_id_fk" FOREIGN KEY ("pdf_media_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "revision_step_images" ADD CONSTRAINT "revision_step_images_revision_id_revisions_id_fk" FOREIGN KEY ("revision_id") REFERENCES "public"."revisions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "revision_step_images" ADD CONSTRAINT "revision_step_images_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wanted_line_edits" ADD CONSTRAINT "wanted_line_edits_list_id_wanted_lists_id_fk" FOREIGN KEY ("list_id") REFERENCES "public"."wanted_lists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wanted_substitutions" ADD CONSTRAINT "wanted_substitutions_list_id_wanted_lists_id_fk" FOREIGN KEY ("list_id") REFERENCES "public"."wanted_lists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wanted_substitutions" ADD CONSTRAINT "wanted_substitutions_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "build_progress_user_idx" ON "build_progress" USING btree ("user_id","updated_at");--> statement-breakpoint
CREATE UNIQUE INDEX "build_records_project_user_key" ON "build_records" USING btree ("project_id","user_id");--> statement-breakpoint
CREATE INDEX "build_records_public_idx" ON "build_records" USING btree ("project_id","is_public","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "instruction_pdfs_revision_key" ON "instruction_pdfs" USING btree ("project_id","revision_id") WHERE "instruction_pdfs"."revision_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "instruction_pdfs_unversioned_key" ON "instruction_pdfs" USING btree ("project_id") WHERE "instruction_pdfs"."revision_id" is null;--> statement-breakpoint
CREATE INDEX "instruction_reports_project_idx" ON "instruction_reports" USING btree ("project_id","status","created_at");--> statement-breakpoint
CREATE INDEX "instruction_reports_reporter_idx" ON "instruction_reports" USING btree ("reporter_id","created_at");--> statement-breakpoint
CREATE INDEX "wanted_substitutions_owner_idx" ON "wanted_substitutions" USING btree ("owner_id");
--> statement-breakpoint
-- 10-06 backfill: 지금까지 올린 설명서 PDF(고치는 쪽 · 공개본)를 올린 시각에 현재였던 버전에 붙인다 —
-- 올린 시각 이전에 만들어진 가장 최근 버전(변환 실패 제외), 그런 버전이 없으면 가장 오래된 버전, 버전이 하나도 없으면 버전 없음(NULL)
INSERT INTO "instruction_pdfs" ("project_id", "revision_id", "media_id", "published_media_id")
SELECT p."project_id", p."revision_id",
  (array_agg(p."media_id") FILTER (WHERE p."slot" = 'work'))[1], (array_agg(p."media_id") FILTER (WHERE p."slot" = 'pub'))[1]
FROM (
  SELECT s."project_id", s."media_id", s."slot", COALESCE(
    (SELECT rv."id" FROM "revisions" rv WHERE rv."project_id" = s."project_id" AND rv."status" <> 'failed' AND rv."created_at" <= s."at" ORDER BY rv."created_at" DESC LIMIT 1),
    (SELECT rv."id" FROM "revisions" rv WHERE rv."project_id" = s."project_id" AND rv."status" <> 'failed' ORDER BY rv."created_at" ASC LIMIT 1)) AS "revision_id"
  FROM (
    SELECT pr."id" AS "project_id", m."id" AS "media_id", m."created_at" AS "at", 'pub' AS "slot" FROM "projects" pr JOIN "media" m ON m."id" = pr."published_instructions_media_id"
    UNION ALL
    SELECT pr."id", m."id", m."created_at", 'work' FROM "projects" pr JOIN "media" m ON m."id" = pr."instructions_media_id"
  ) s
) p GROUP BY p."project_id", p."revision_id";
