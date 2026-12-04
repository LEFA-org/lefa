-- 거절된 Sync (PT05): Litor가 받은 409 base_conflict(작품마다 하나) · 404 not_found(계정에 하나, 작품 없이)의 마지막 기록. 더하기만 한다 — 다시 돌려도 같다
CREATE TABLE IF NOT EXISTS "refused_syncs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"project_id" uuid,
	"reason" text NOT NULL,
	"base" integer,
	"latest" integer,
	"device" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "refused_syncs_reason_check" CHECK ("refused_syncs"."reason" in ('base_conflict', 'not_found')),
	CONSTRAINT "refused_syncs_shape_check" CHECK (("refused_syncs"."reason" = 'base_conflict') = ("refused_syncs"."project_id" is not null))
);
--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "refused_syncs" ADD CONSTRAINT "refused_syncs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "refused_syncs" ADD CONSTRAINT "refused_syncs_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "refused_syncs_project_uq" ON "refused_syncs" USING btree ("project_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "refused_syncs_account_uq" ON "refused_syncs" USING btree ("user_id") WHERE project_id is null;
