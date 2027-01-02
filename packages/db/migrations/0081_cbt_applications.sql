CREATE TABLE "cbt_application_tokens" (
	"id" text PRIMARY KEY NOT NULL,
	"application_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cbt_applications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text,
	"email_hash" text,
	"creator_type" text,
	"note" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"consent_version" text NOT NULL,
	"consented_at" timestamp with time zone DEFAULT now() NOT NULL,
	"entry" text NOT NULL,
	"locale" text DEFAULT 'en' NOT NULL,
	"source" text,
	"medium" text,
	"campaign" text,
	"content" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"access_id" uuid,
	"receipt_mail_at" timestamp with time zone,
	"decision_mail_at" timestamp with time zone,
	CONSTRAINT "cbt_applications_type_check" CHECK ("cbt_applications"."creator_type" is null or "cbt_applications"."creator_type" in ('digital', 'physical', 'both', 'viewer')),
	CONSTRAINT "cbt_applications_status_check" CHECK ("cbt_applications"."status" in ('pending', 'approved', 'rejected', 'expired', 'withdrawn')),
	CONSTRAINT "cbt_applications_entry_check" CHECK ("cbt_applications"."entry" in ('home', 'work', 'creator', 'direct')),
	CONSTRAINT "cbt_applications_locale_check" CHECK ("cbt_applications"."locale" in ('en', 'ko', 'ja'))
);
--> statement-breakpoint
ALTER TABLE "cbt_application_tokens" ADD CONSTRAINT "cbt_application_tokens_application_id_cbt_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."cbt_applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cbt_applications" ADD CONSTRAINT "cbt_applications_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cbt_applications" ADD CONSTRAINT "cbt_applications_access_id_cbt_access_id_fk" FOREIGN KEY ("access_id") REFERENCES "public"."cbt_access"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cbt_application_tokens_app_idx" ON "cbt_application_tokens" USING btree ("application_id");--> statement-breakpoint
CREATE UNIQUE INDEX "cbt_applications_email_key" ON "cbt_applications" USING btree ("email_hash");--> statement-breakpoint
CREATE INDEX "cbt_applications_status_idx" ON "cbt_applications" USING btree ("status","created_at");--> statement-breakpoint
-- 새 표는 서버(DB 직접 연결)만 쓴다. Supabase의 anon · authenticated 역할이 있으면 권한을 거둔다 (로컬에는 그 역할이 없다)
DO $$
DECLARE r text;
BEGIN
	FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
		IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
			EXECUTE format('REVOKE ALL ON TABLE public.cbt_applications, public.cbt_application_tokens FROM %I', r);
		END IF;
	END LOOP;
END $$;
