CREATE TABLE "web_tours" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"work_id" uuid NOT NULL,
	"media_project_id" uuid,
	"position" text DEFAULT 'body' NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"published" jsonb,
	"media_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "web_tours_status_check" CHECK ("web_tours"."status" in ('draft', 'published', 'unpublished')),
	CONSTRAINT "web_tours_position_check" CHECK ("web_tours"."position" in ('body')),
	CONSTRAINT "web_tours_published_check" CHECK (("web_tours"."status" = 'published') = ("web_tours"."published" is not null and "web_tours"."published_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "web_tours" ADD CONSTRAINT "web_tours_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "web_tours" ADD CONSTRAINT "web_tours_work_id_projects_id_fk" FOREIGN KEY ("work_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "web_tours" ADD CONSTRAINT "web_tours_media_project_id_media_projects_id_fk" FOREIGN KEY ("media_project_id") REFERENCES "public"."media_projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "web_tours_work_key" ON "web_tours" USING btree ("work_id");--> statement-breakpoint
CREATE INDEX "web_tours_owner_idx" ON "web_tours" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "web_tours_media_project_idx" ON "web_tours" USING btree ("media_project_id");