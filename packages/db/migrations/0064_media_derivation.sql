-- Studio IA v2 (S2): 다듬은 사진의 최초 원본(source_media_id) · 만든 방법(derivation) · 복사해 온 Media Lab 결과(output_id, 주인마다 하나) · Media Lab 작업이 작품에서 들어온 길(media_projects.entry). 모두 nullable — 더하기만 한다
ALTER TABLE "media" ADD COLUMN "source_media_id" uuid;--> statement-breakpoint
ALTER TABLE "media" ADD COLUMN "derivation" jsonb;--> statement-breakpoint
ALTER TABLE "media" ADD COLUMN "output_id" uuid;--> statement-breakpoint
ALTER TABLE "media_projects" ADD COLUMN "entry" jsonb;--> statement-breakpoint
ALTER TABLE "media" ADD CONSTRAINT "media_source_media_id_media_id_fk" FOREIGN KEY ("source_media_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "media_owner_output_key" ON "media" USING btree ("owner_id","output_id") WHERE "media"."output_id" is not null;--> statement-breakpoint
CREATE INDEX "media_source_idx" ON "media" USING btree ("source_media_id");