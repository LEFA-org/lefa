CREATE TABLE "build_progress" (
	"user_id" uuid NOT NULL,
	"revision_id" uuid NOT NULL,
	"step" integer DEFAULT 1 NOT NULL,
	"total" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "build_progress_user_id_revision_id_pk" PRIMARY KEY("user_id","revision_id")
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
ALTER TABLE "build_progress" ADD CONSTRAINT "build_progress_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "build_progress" ADD CONSTRAINT "build_progress_revision_id_revisions_id_fk" FOREIGN KEY ("revision_id") REFERENCES "public"."revisions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "revision_step_images" ADD CONSTRAINT "revision_step_images_revision_id_revisions_id_fk" FOREIGN KEY ("revision_id") REFERENCES "public"."revisions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "revision_step_images" ADD CONSTRAINT "revision_step_images_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "build_progress_user_idx" ON "build_progress" USING btree ("user_id","updated_at");