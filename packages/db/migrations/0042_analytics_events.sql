CREATE TABLE "analytics_events" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "analytics_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"kind" text NOT NULL,
	"target_kind" text,
	"target_id" uuid,
	"owner_id" uuid,
	"day" text NOT NULL,
	"visitor" text,
	"source" text,
	"medium" text,
	"campaign" text,
	"country" text,
	"detail" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "analytics_events_kind_check" CHECK ("analytics_events"."kind" in ('landing_view', 'signup_completed', 'import_completed', 'work_published', 'media_rendered', 'media_downloaded', 'share_clicked', 'external_link_clicked', 'parts_exported', 'work_view', 'profile_view'))
);
--> statement-breakpoint
ALTER TABLE "analytics_events" ADD CONSTRAINT "analytics_events_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "analytics_events_owner_day_idx" ON "analytics_events" USING btree ("owner_id","day","kind");--> statement-breakpoint
CREATE INDEX "analytics_events_kind_day_idx" ON "analytics_events" USING btree ("kind","day");--> statement-breakpoint
CREATE INDEX "analytics_events_target_idx" ON "analytics_events" USING btree ("target_kind","target_id","day");--> statement-breakpoint
CREATE UNIQUE INDEX "analytics_events_daily_once_idx" ON "analytics_events" USING btree ("kind","day","visitor",coalesce("target_id", '00000000-0000-0000-0000-000000000000'::uuid)) WHERE "analytics_events"."kind" in ('landing_view', 'work_view', 'profile_view') and "analytics_events"."visitor" is not null;