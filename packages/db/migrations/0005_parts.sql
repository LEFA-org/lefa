CREATE TYPE "public"."part_condition" AS ENUM('new', 'used');--> statement-breakpoint
CREATE TABLE "inventory_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"part" text NOT NULL,
	"color" integer NOT NULL,
	"condition" "part_condition" DEFAULT 'new' NOT NULL,
	"qty" integer NOT NULL,
	"source" text NOT NULL,
	"source_ref" text,
	"needs_check" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wanted_lines" (
	"list_id" uuid NOT NULL,
	"part" text NOT NULL,
	"color" integer NOT NULL,
	"qty" integer NOT NULL,
	"received" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "wanted_lines_list_id_part_color_pk" PRIMARY KEY("list_id","part","color")
);
--> statement-breakpoint
CREATE TABLE "wanted_lists" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"name" text NOT NULL,
	"project_id" uuid,
	"revision_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wanted_lines" ADD CONSTRAINT "wanted_lines_list_id_wanted_lists_id_fk" FOREIGN KEY ("list_id") REFERENCES "public"."wanted_lists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wanted_lists" ADD CONSTRAINT "wanted_lists_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wanted_lists" ADD CONSTRAINT "wanted_lists_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wanted_lists" ADD CONSTRAINT "wanted_lists_revision_id_revisions_id_fk" FOREIGN KEY ("revision_id") REFERENCES "public"."revisions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_user_part_key" ON "inventory_items" USING btree ("user_id","part","color","condition");--> statement-breakpoint
CREATE INDEX "wanted_lists_owner_idx" ON "wanted_lists" USING btree ("owner_id","updated_at");