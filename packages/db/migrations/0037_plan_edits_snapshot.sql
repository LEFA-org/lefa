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
ALTER TABLE "wanted_line_edits" ADD CONSTRAINT "wanted_line_edits_list_id_wanted_lists_id_fk" FOREIGN KEY ("list_id") REFERENCES "public"."wanted_lists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wanted_substitutions" ADD CONSTRAINT "wanted_substitutions_list_id_wanted_lists_id_fk" FOREIGN KEY ("list_id") REFERENCES "public"."wanted_lists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wanted_substitutions" ADD CONSTRAINT "wanted_substitutions_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "wanted_substitutions_owner_idx" ON "wanted_substitutions" USING btree ("owner_id");