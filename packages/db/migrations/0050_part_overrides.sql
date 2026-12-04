-- 부품 확인 (S3 · PT01 · PT02): 작품의 부품 줄마다 창작자가 정한 BrickLink 번호 · 색과 그 기록. 더하기만 한다 — 다시 돌려도 같다
CREATE TABLE IF NOT EXISTS "part_overrides" (
	"project_id" uuid NOT NULL,
	"part" text NOT NULL,
	"color" integer NOT NULL,
	"original_item" text,
	"original_color" integer,
	"item" text NOT NULL,
	"bl_color" integer NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "part_overrides_project_id_part_color_pk" PRIMARY KEY("project_id","part","color")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "part_override_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"part" text NOT NULL,
	"color" integer NOT NULL,
	"action" text NOT NULL,
	"from_item" text,
	"from_color" integer,
	"to_item" text,
	"to_color" integer,
	"actor_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "part_override_events_action_check" CHECK ("part_override_events"."action" in ('set', 'undo'))
);
--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "part_overrides" ADD CONSTRAINT "part_overrides_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "part_overrides" ADD CONSTRAINT "part_overrides_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "part_override_events" ADD CONSTRAINT "part_override_events_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "part_override_events" ADD CONSTRAINT "part_override_events_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "part_override_events_project_idx" ON "part_override_events" USING btree ("project_id","created_at");
