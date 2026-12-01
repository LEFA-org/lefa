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
ALTER TABLE "bom_color_choices" ADD CONSTRAINT "bom_color_choices_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bom_color_choices" ADD CONSTRAINT "bom_color_choices_revision_id_revisions_id_fk" FOREIGN KEY ("revision_id") REFERENCES "public"."revisions"("id") ON DELETE cascade ON UPDATE no action;