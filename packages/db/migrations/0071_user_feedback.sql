ALTER TYPE "public"."notification_kind" ADD VALUE IF NOT EXISTS 'feedback';--> statement-breakpoint
CREATE TABLE "feedback_attachments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"feedback_id" uuid NOT NULL,
	"comment_id" uuid,
	"uploader_id" uuid NOT NULL,
	"file_path" text NOT NULL,
	"file_name" text NOT NULL,
	"mime_type" text NOT NULL,
	"file_size" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "feedback_comments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"feedback_id" uuid NOT NULL,
	"author_id" uuid,
	"content" text NOT NULL,
	"kind" text DEFAULT 'comment' NOT NULL,
	"staff" boolean DEFAULT false NOT NULL,
	"is_internal" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "feedback_references" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"feedback_id" uuid NOT NULL,
	"url" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "feedback_status_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"feedback_id" uuid NOT NULL,
	"previous_status" text NOT NULL,
	"new_status" text NOT NULL,
	"changed_by" uuid,
	"reason" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "feedbacks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"type" text NOT NULL,
	"category" text NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"status" text DEFAULT 'received' NOT NULL,
	"priority" text DEFAULT 'normal' NOT NULL,
	"context" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"client_key" uuid,
	"last_actor" text DEFAULT 'user' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "feedbacks_type_check" CHECK ("feedbacks"."type" in ('bug', 'usability', 'feature', 'media', 'quality', 'other')),
	CONSTRAINT "feedbacks_status_check" CHECK ("feedbacks"."status" in ('received', 'reviewing', 'in_progress', 'done', 'deferred', 'declined')),
	CONSTRAINT "feedbacks_priority_check" CHECK ("feedbacks"."priority" in ('low', 'normal', 'high', 'urgent'))
);
--> statement-breakpoint
ALTER TABLE "feedback_attachments" ADD CONSTRAINT "feedback_attachments_feedback_id_feedbacks_id_fk" FOREIGN KEY ("feedback_id") REFERENCES "public"."feedbacks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_attachments" ADD CONSTRAINT "feedback_attachments_comment_id_feedback_comments_id_fk" FOREIGN KEY ("comment_id") REFERENCES "public"."feedback_comments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_attachments" ADD CONSTRAINT "feedback_attachments_uploader_id_users_id_fk" FOREIGN KEY ("uploader_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_comments" ADD CONSTRAINT "feedback_comments_feedback_id_feedbacks_id_fk" FOREIGN KEY ("feedback_id") REFERENCES "public"."feedbacks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_comments" ADD CONSTRAINT "feedback_comments_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_references" ADD CONSTRAINT "feedback_references_feedback_id_feedbacks_id_fk" FOREIGN KEY ("feedback_id") REFERENCES "public"."feedbacks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_status_history" ADD CONSTRAINT "feedback_status_history_feedback_id_feedbacks_id_fk" FOREIGN KEY ("feedback_id") REFERENCES "public"."feedbacks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_status_history" ADD CONSTRAINT "feedback_status_history_changed_by_users_id_fk" FOREIGN KEY ("changed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedbacks" ADD CONSTRAINT "feedbacks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "feedback_attachments_idx" ON "feedback_attachments" USING btree ("feedback_id");--> statement-breakpoint
CREATE INDEX "feedback_comments_idx" ON "feedback_comments" USING btree ("feedback_id","created_at");--> statement-breakpoint
CREATE INDEX "feedback_references_idx" ON "feedback_references" USING btree ("feedback_id");--> statement-breakpoint
CREATE INDEX "feedback_status_history_idx" ON "feedback_status_history" USING btree ("feedback_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "feedbacks_client_key_idx" ON "feedbacks" USING btree ("user_id","client_key");--> statement-breakpoint
CREATE INDEX "feedbacks_user_idx" ON "feedbacks" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "feedbacks_status_idx" ON "feedbacks" USING btree ("status","updated_at");--> statement-breakpoint
-- 예전 Settings › Help › Send feedback(creator_feedback)에 온 글을 새 피드백으로 옮긴다. 옛 표는 지우지 않는다
INSERT INTO "feedbacks" ("id", "user_id", "type", "category", "title", "description", "status", "context", "created_at", "updated_at")
SELECT c."id", c."user_id", CASE c."kind" WHEN 'broken' THEN 'bug' WHEN 'idea' THEN 'feature' WHEN 'missing' THEN 'feature' ELSE 'other' END, 'other',
  left(split_part(c."message", E'\n', 1), 120), c."message", CASE c."status" WHEN 'read' THEN 'reviewing' ELSE 'received' END,
  CASE WHEN c."project_id" IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('project', jsonb_build_object('projectId', c."project_id")) END, c."created_at", c."created_at"
FROM "creator_feedback" c JOIN "users" u ON u."id" = c."user_id" WHERE u."deleted_at" IS NULL
ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "feedback_attachments" ("feedback_id", "uploader_id", "file_path", "file_name", "mime_type", "file_size", "created_at")
SELECT c."id", c."user_id", m."storage_key", 'screenshot.' || regexp_replace(m."storage_key", '^.*\.', ''), m."mime", coalesce(m."bytes", 0)::int, c."created_at"
FROM "creator_feedback" c JOIN "media" m ON m."id" = c."screenshot_media_id" JOIN "feedbacks" f ON f."id" = c."id";
