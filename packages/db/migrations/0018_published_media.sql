CREATE TABLE "project_media_published" (
	"project_id" uuid NOT NULL,
	"media_id" uuid NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "project_media_published_project_id_media_id_pk" PRIMARY KEY("project_id","media_id")
);
--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "published_cover_media_id" uuid;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "published_instructions_media_id" uuid;--> statement-breakpoint
ALTER TABLE "project_media_published" ADD CONSTRAINT "project_media_published_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_media_published" ADD CONSTRAINT "project_media_published_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_published_cover_media_id_media_id_fk" FOREIGN KEY ("published_cover_media_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_published_instructions_media_id_media_id_fk" FOREIGN KEY ("published_instructions_media_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- 지금 공개된(또는 공개된 적 있는) 프로젝트는 지금 보이는 그대로가 공개본이다
UPDATE "projects" SET "published_cover_media_id" = "cover_media_id", "published_instructions_media_id" = "instructions_media_id" WHERE "published_at" IS NOT NULL;--> statement-breakpoint
INSERT INTO "project_media_published" ("project_id", "media_id", "position")
SELECT pm."project_id", pm."media_id", pm."position" FROM "project_media" pm JOIN "projects" p ON p."id" = pm."project_id" WHERE p."published_at" IS NOT NULL;
