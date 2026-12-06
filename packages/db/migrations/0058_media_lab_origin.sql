-- Media Lab에서 올린 모델 파일을 담는 숨은 작품 (origin = 'media_lab'): Studio · 공개 목록 어디에도 나오지 않고 공개할 수 없다. null = 보통 작품. 더하기만 한다
ALTER TABLE "projects" ADD COLUMN "origin" text;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_origin_check" CHECK ("projects"."origin" is null or "projects"."origin" in ('media_lab'));--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_media_lab_unpublished" CHECK ("projects"."origin" is null or ("projects"."status" <> 'published' and "projects"."published_at" is null));