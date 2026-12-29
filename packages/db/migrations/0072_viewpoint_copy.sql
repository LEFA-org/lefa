ALTER TABLE "media_projects" ADD COLUMN "source_project_id" uuid;--> statement-breakpoint
ALTER TABLE "media_projects" ADD COLUMN "source_revision" integer;--> statement-breakpoint
ALTER TABLE "media_projects" ADD COLUMN "source_request_id" text;--> statement-breakpoint
ALTER TABLE "media_projects" ADD CONSTRAINT "media_projects_source_project_id_media_projects_id_fk" FOREIGN KEY ("source_project_id") REFERENCES "public"."media_projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "media_projects_source_request_key" ON "media_projects" USING btree ("owner_id","source_request_id") WHERE "media_projects"."source_request_id" is not null;--> statement-breakpoint
CREATE INDEX "media_projects_source_project_idx" ON "media_projects" USING btree ("source_project_id");