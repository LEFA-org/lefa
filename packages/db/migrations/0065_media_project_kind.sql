-- Media Lab v2 · 프로젝트 종류 (image | video, 이미지 모드). 기존 행은 모두 video. 더하기만 한다 — enum이 아니라 text + CHECK
ALTER TABLE "media_projects" ADD COLUMN "kind" text DEFAULT 'video' NOT NULL;--> statement-breakpoint
ALTER TABLE "media_projects" ADD CONSTRAINT "media_projects_kind_check" CHECK ("media_projects"."kind" in ('image', 'video'));