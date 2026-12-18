-- Photo Mode (PRD 4 · 6): 촬영 결과(photo_results — 주인 · 작품 · 모델 버전 · 촬영 설정 jsonb · 영구 이미지 · 요청 id(멱등 키) · 출력 크기) + 분석 이벤트 종류 8개(제약 교체). 지난 행은 그대로, 더하기만 한다
CREATE TABLE "photo_results" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"revision_id" uuid,
	"media_id" uuid,
	"snapshot" jsonb NOT NULL,
	"request_id" text NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"source" text DEFAULT 'manual' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "photo_results_request_check" CHECK (char_length("photo_results"."request_id") between 8 and 200),
	CONSTRAINT "photo_results_size_check" CHECK ("photo_results"."width" > 0 and "photo_results"."height" > 0),
	CONSTRAINT "photo_results_source_check" CHECK ("photo_results"."source" in ('manual', 'composition', 'detail'))
);
--> statement-breakpoint
ALTER TABLE "analytics_events" DROP CONSTRAINT "analytics_events_kind_check";--> statement-breakpoint
ALTER TABLE "photo_results" ADD CONSTRAINT "photo_results_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "photo_results" ADD CONSTRAINT "photo_results_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "photo_results" ADD CONSTRAINT "photo_results_revision_id_revisions_id_fk" FOREIGN KEY ("revision_id") REFERENCES "public"."revisions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "photo_results" ADD CONSTRAINT "photo_results_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "photo_results_owner_request_key" ON "photo_results" USING btree ("owner_id","request_id");--> statement-breakpoint
CREATE INDEX "photo_results_project_idx" ON "photo_results" USING btree ("project_id","created_at");--> statement-breakpoint
CREATE INDEX "photo_results_media_idx" ON "photo_results" USING btree ("media_id");--> statement-breakpoint
ALTER TABLE "analytics_events" ADD CONSTRAINT "analytics_events_kind_check" CHECK ("analytics_events"."kind" in ('landing_view', 'signup_completed', 'import_completed', 'work_published', 'media_rendered', 'media_downloaded', 'share_clicked', 'external_link_clicked', 'parts_exported', 'work_view', 'profile_view', 'post_view', 'parts_viewed', 'invite_opened', 'media_opened', 'media_entry_clicked', 'media_project_created', 'asset_imported', 'template_applied', 'preview_played', 'render_requested', 'render_succeeded', 'render_failed', 'project_reopened', 'media_project_archived', 'photo_opened', 'composition_selected', 'capture_requested', 'render_finished', 'result_saved', 'photo_applied', 'photo_downloaded', 'photo_failed'));