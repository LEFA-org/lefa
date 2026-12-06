-- Media Lab v2 · 프로젝트를 여는 편집기 (quick | advanced). null = 예전 프로젝트 — 화면이 템플릿 규칙(템플릿 → Quick)으로 고른다. 더하기만 한다
ALTER TABLE "media_projects" ADD COLUMN "mode" text;--> statement-breakpoint
ALTER TABLE "media_projects" ADD CONSTRAINT "media_projects_mode_check" CHECK ("media_projects"."mode" is null or "media_projects"."mode" in ('quick', 'advanced'));