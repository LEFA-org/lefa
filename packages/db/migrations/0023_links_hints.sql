ALTER TABLE "project_sources" ADD COLUMN "title" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "project_sources" ADD COLUMN "embed" jsonb;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "dismissed_hints" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "project_sources_url_idx" ON "project_sources" USING btree ("project_id","url") WHERE "project_sources"."url" is not null;