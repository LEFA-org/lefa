CREATE TYPE "public"."instruction_report_kind" AS ENUM('wrong_part', 'missing_step', 'wrong_color', 'unclear', 'other');--> statement-breakpoint
CREATE TYPE "public"."instruction_report_status" AS ENUM('open', 'acknowledged', 'fixed', 'declined');--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'instructions_report';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'instructions_report_update';--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'build_record';--> statement-breakpoint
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
CREATE UNIQUE INDEX "build_records_project_user_key" ON "build_records" USING btree ("project_id","user_id");--> statement-breakpoint
CREATE INDEX "build_records_public_idx" ON "build_records" USING btree ("project_id","is_public","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "instruction_pdfs_revision_key" ON "instruction_pdfs" USING btree ("project_id","revision_id") WHERE "instruction_pdfs"."revision_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "instruction_pdfs_unversioned_key" ON "instruction_pdfs" USING btree ("project_id") WHERE "instruction_pdfs"."revision_id" is null;--> statement-breakpoint
CREATE INDEX "instruction_reports_project_idx" ON "instruction_reports" USING btree ("project_id","status","created_at");--> statement-breakpoint
CREATE INDEX "instruction_reports_reporter_idx" ON "instruction_reports" USING btree ("reporter_id","created_at");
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
