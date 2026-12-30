CREATE TABLE "cbt_access" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"email_key" text,
	"status" text DEFAULT 'active' NOT NULL,
	"granted_by" uuid,
	"granted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"claimed_at" timestamp with time zone,
	"revoked_by" uuid,
	"revoked_at" timestamp with time zone,
	"note" text DEFAULT '' NOT NULL,
	CONSTRAINT "cbt_access_who_check" CHECK ("cbt_access"."user_id" is not null or "cbt_access"."email_key" is not null),
	CONSTRAINT "cbt_access_status_check" CHECK ("cbt_access"."status" in ('active', 'revoked'))
);
--> statement-breakpoint
CREATE TABLE "mail_campaigns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"created_by" uuid,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mail_campaigns_kind_check" CHECK ("mail_campaigns"."kind" in ('obt_open')),
	CONSTRAINT "mail_campaigns_status_check" CHECK ("mail_campaigns"."status" in ('draft', 'sending', 'paused', 'done'))
);
--> statement-breakpoint
CREATE TABLE "mail_deliveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campaign_id" uuid NOT NULL,
	"signup_id" uuid NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"attempted_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"provider_message_id" text,
	"error_code" text,
	CONSTRAINT "mail_deliveries_status_check" CHECK ("mail_deliveries"."status" in ('queued', 'sending', 'sent', 'failed', 'unknown', 'skipped'))
);
--> statement-breakpoint
CREATE TABLE "publications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"target_kind" text NOT NULL,
	"target_id" uuid NOT NULL,
	"owner_id" uuid NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"revision_id" uuid,
	"selection" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"snapshot" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"media_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"consent" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"reject_reason" text,
	"withdrawn_at" timestamp with time zone,
	"withdrawn_by" uuid,
	"external_action_at" timestamp with time zone,
	"external_done_at" timestamp with time zone,
	CONSTRAINT "publications_target_check" CHECK ("publications"."target_kind" in ('work', 'creator')),
	CONSTRAINT "publications_status_check" CHECK ("publications"."status" in ('pending', 'approved', 'rejected', 'cancelled', 'withdrawn', 'superseded'))
);
--> statement-breakpoint
CREATE TABLE "service_phase_log" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "service_phase_log_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"from_phase" text,
	"to_phase" text NOT NULL,
	"kept_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"observed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor_id" uuid,
	"result" text,
	"note" text DEFAULT '' NOT NULL,
	"confirmed_at" timestamp with time zone,
	CONSTRAINT "service_phase_log_from_check" CHECK ("service_phase_log"."from_phase" is null or "service_phase_log"."from_phase" in ('CBT', 'OBT', 'RELEASE')),
	CONSTRAINT "service_phase_log_to_check" CHECK ("service_phase_log"."to_phase" in ('CBT', 'OBT', 'RELEASE')),
	CONSTRAINT "service_phase_log_result_check" CHECK ("service_phase_log"."result" is null or "service_phase_log"."result" in ('ok', 'failed', 'rolled_back'))
);
--> statement-breakpoint
CREATE TABLE "waitlist_signups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text,
	"email_hash" text,
	"creator_type" text,
	"consent_version" text NOT NULL,
	"consented_at" timestamp with time zone DEFAULT now() NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"entry" text NOT NULL,
	"locale" text DEFAULT 'en' NOT NULL,
	"source" text,
	"medium" text,
	"campaign" text,
	"content" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"cancelled_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "waitlist_signups_type_check" CHECK ("waitlist_signups"."creator_type" is null or "waitlist_signups"."creator_type" in ('digital', 'physical', 'both', 'viewer')),
	CONSTRAINT "waitlist_signups_status_check" CHECK ("waitlist_signups"."status" in ('active', 'cancelled', 'expired')),
	CONSTRAINT "waitlist_signups_entry_check" CHECK ("waitlist_signups"."entry" in ('home', 'work', 'creator', 'direct')),
	CONSTRAINT "waitlist_signups_locale_check" CHECK ("waitlist_signups"."locale" in ('en', 'ko', 'ja'))
);
--> statement-breakpoint
CREATE TABLE "waitlist_tokens" (
	"id" text PRIMARY KEY NOT NULL,
	"signup_id" uuid NOT NULL,
	"purpose" text NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "waitlist_tokens_purpose_check" CHECK ("waitlist_tokens"."purpose" in ('manage', 'resubscribe'))
);
--> statement-breakpoint
ALTER TABLE "analytics_events" DROP CONSTRAINT "analytics_events_kind_check";--> statement-breakpoint
DROP INDEX "analytics_events_daily_once_idx";--> statement-breakpoint
ALTER TABLE "analytics_events" ADD COLUMN "content" text;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "public_hold" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "public_hold" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "cbt_access" ADD CONSTRAINT "cbt_access_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cbt_access" ADD CONSTRAINT "cbt_access_granted_by_users_id_fk" FOREIGN KEY ("granted_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cbt_access" ADD CONSTRAINT "cbt_access_revoked_by_users_id_fk" FOREIGN KEY ("revoked_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mail_campaigns" ADD CONSTRAINT "mail_campaigns_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mail_deliveries" ADD CONSTRAINT "mail_deliveries_campaign_id_mail_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."mail_campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mail_deliveries" ADD CONSTRAINT "mail_deliveries_signup_id_waitlist_signups_id_fk" FOREIGN KEY ("signup_id") REFERENCES "public"."waitlist_signups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "publications" ADD CONSTRAINT "publications_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "publications" ADD CONSTRAINT "publications_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "publications" ADD CONSTRAINT "publications_withdrawn_by_users_id_fk" FOREIGN KEY ("withdrawn_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_phase_log" ADD CONSTRAINT "service_phase_log_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waitlist_tokens" ADD CONSTRAINT "waitlist_tokens_signup_id_waitlist_signups_id_fk" FOREIGN KEY ("signup_id") REFERENCES "public"."waitlist_signups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "cbt_access_active_user_key" ON "cbt_access" USING btree ("user_id") WHERE "cbt_access"."status" = 'active';--> statement-breakpoint
CREATE UNIQUE INDEX "cbt_access_active_email_key" ON "cbt_access" USING btree ("email_key") WHERE "cbt_access"."status" = 'active';--> statement-breakpoint
CREATE UNIQUE INDEX "mail_campaigns_kind_key" ON "mail_campaigns" USING btree ("kind");--> statement-breakpoint
CREATE UNIQUE INDEX "mail_deliveries_campaign_signup_key" ON "mail_deliveries" USING btree ("campaign_id","signup_id");--> statement-breakpoint
CREATE UNIQUE INDEX "publications_pending_key" ON "publications" USING btree ("target_kind","target_id") WHERE "publications"."status" = 'pending';--> statement-breakpoint
CREATE UNIQUE INDEX "publications_approved_key" ON "publications" USING btree ("target_kind","target_id") WHERE "publications"."status" = 'approved';--> statement-breakpoint
CREATE INDEX "publications_status_idx" ON "publications" USING btree ("status","submitted_at");--> statement-breakpoint
CREATE UNIQUE INDEX "waitlist_signups_email_key" ON "waitlist_signups" USING btree ("email_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "analytics_events_daily_once_idx" ON "analytics_events" USING btree ("kind","day","visitor",coalesce("target_id", '00000000-0000-0000-0000-000000000000'::uuid),coalesce("link_id", '00000000-0000-0000-0000-000000000000'::uuid)) WHERE "analytics_events"."kind" in ('landing_view', 'work_view', 'profile_view', 'post_view', 'parts_viewed', 'invite_opened', 'media_opened', 'preview_played', 'project_reopened', 'public_work_view', 'waitlist_open') and "analytics_events"."visitor" is not null;--> statement-breakpoint
ALTER TABLE "analytics_events" ADD CONSTRAINT "analytics_events_kind_check" CHECK ("analytics_events"."kind" in ('landing_view', 'signup_completed', 'import_completed', 'work_published', 'media_rendered', 'media_downloaded', 'share_clicked', 'external_link_clicked', 'parts_exported', 'work_view', 'profile_view', 'post_view', 'parts_viewed', 'invite_opened', 'media_opened', 'media_entry_clicked', 'media_project_created', 'asset_imported', 'template_applied', 'preview_played', 'render_requested', 'render_succeeded', 'render_failed', 'project_reopened', 'media_project_archived', 'photo_opened', 'composition_selected', 'capture_requested', 'render_finished', 'result_saved', 'photo_applied', 'photo_downloaded', 'photo_failed', 'photo_to_medialab', 'photo_reshoot_from_editor', 'assets_selected', 'preview_ready', 'point_added', 'format_copied', 'export_finished', 'export_failed', 'publish_confirmed', 'public_work_view', 'waitlist_open', 'waitlist_created', 'waitlist_cancelled'));--> statement-breakpoint
CREATE INDEX "mail_deliveries_signup_idx" ON "mail_deliveries" USING btree ("signup_id");--> statement-breakpoint
CREATE INDEX "publications_target_idx" ON "publications" USING btree ("target_kind","target_id");--> statement-breakpoint
CREATE INDEX "waitlist_tokens_signup_idx" ON "waitlist_tokens" USING btree ("signup_id");--> statement-breakpoint
ALTER TABLE "cbt_access" ADD CONSTRAINT "cbt_access_email_key_check" CHECK ("cbt_access"."email_key" = lower(btrim("cbt_access"."email_key")));--> statement-breakpoint
-- 새 표는 서버(DB 직접 연결)만 쓴다. Supabase의 anon · authenticated 역할이 있으면 권한을 거둔다 (로컬에는 그 역할이 없다)
DO $$
DECLARE r text;
BEGIN
	FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
		IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
			EXECUTE format('REVOKE ALL ON TABLE public.cbt_access, public.publications, public.waitlist_signups, public.waitlist_tokens, public.mail_campaigns, public.mail_deliveries, public.service_phase_log FROM %I', r);
			EXECUTE format('REVOKE ALL ON SEQUENCE public.service_phase_log_id_seq FROM %I', r);
		END IF;
	END LOOP;
END $$;
