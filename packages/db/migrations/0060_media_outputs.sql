-- Media Lab 결과의 계정 보관 사본 (ML-027 · API-10 · D-07): 주인이 "Save to my account"를 누른 내보내기만. 만료 · 지운 것은 워커가 줄 · 파일을 치운다. 새 표만 더한다
CREATE TABLE "media_outputs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"media_project_id" uuid,
	"job_id" uuid,
	"kind" text NOT NULL,
	"format" text NOT NULL,
	"aspect" text NOT NULL,
	"width" integer,
	"height" integer,
	"duration_ms" integer,
	"bytes" bigint NOT NULL,
	"file_name" text NOT NULL,
	"storage_key" text NOT NULL,
	"sha256" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "media_outputs_kind_check" CHECK ("media_outputs"."kind" in ('image', 'video')),
	CONSTRAINT "media_outputs_bytes_check" CHECK ("media_outputs"."bytes" > 0)
);
--> statement-breakpoint
ALTER TABLE "media_outputs" ADD CONSTRAINT "media_outputs_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_outputs" ADD CONSTRAINT "media_outputs_media_project_id_media_projects_id_fk" FOREIGN KEY ("media_project_id") REFERENCES "public"."media_projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_outputs" ADD CONSTRAINT "media_outputs_job_id_media_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."media_jobs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "media_outputs_owner_idx" ON "media_outputs" USING btree ("owner_id","created_at");--> statement-breakpoint
CREATE INDEX "media_outputs_expires_idx" ON "media_outputs" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "media_outputs_job_key" ON "media_outputs" USING btree ("job_id") WHERE "media_outputs"."deleted_at" is null;