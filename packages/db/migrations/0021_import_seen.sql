CREATE TABLE "import_seen" (
	"user_id" uuid NOT NULL,
	"external_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "import_seen_user_id_external_id_pk" PRIMARY KEY("user_id","external_id")
);
--> statement-breakpoint
ALTER TABLE "import_seen" ADD CONSTRAINT "import_seen_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- 지금까지 가져온 것도 기억한다
INSERT INTO "import_seen" ("user_id", "external_id") SELECT DISTINCT j."user_id", i."external_id" FROM "import_items" i JOIN "import_jobs" j ON j."id" = i."job_id" WHERE i."status" = 'imported' ON CONFLICT DO NOTHING;
