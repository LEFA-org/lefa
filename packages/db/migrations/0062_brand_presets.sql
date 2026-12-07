-- 브랜드 프리셋 (ML-105 · IA-14): 주인 · 이름 · 내용(jsonb, media-scene brand-data가 검증) · 로고(media). 새 프로젝트에서 고른 브랜드는 media_projects.brand (그때의 값). 더하기만 한다
CREATE TABLE "brand_presets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"name" text NOT NULL,
	"data" jsonb NOT NULL,
	"logo_media_id" uuid,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "brand_presets_name_check" CHECK (char_length("brand_presets"."name") between 1 and 40)
);
--> statement-breakpoint
ALTER TABLE "media_projects" ADD COLUMN "brand" jsonb;--> statement-breakpoint
ALTER TABLE "brand_presets" ADD CONSTRAINT "brand_presets_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "brand_presets" ADD CONSTRAINT "brand_presets_logo_media_id_media_id_fk" FOREIGN KEY ("logo_media_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "brand_presets_owner_idx" ON "brand_presets" USING btree ("owner_id","position");--> statement-breakpoint
CREATE INDEX "brand_presets_logo_idx" ON "brand_presets" USING btree ("logo_media_id");