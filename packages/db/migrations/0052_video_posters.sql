-- 동영상 포스터 (S1 · IMP-02): 작품 갤러리에 올린 영상의 첫 화면 이미지. 브라우저가 올릴 때 한 장면을 그려 보낸다 (서버는 영상을 다시 만들지 않는다)
ALTER TABLE "media" ADD COLUMN "poster_media_id" uuid;--> statement-breakpoint
ALTER TABLE "media" ADD CONSTRAINT "media_poster_media_id_media_id_fk" FOREIGN KEY ("poster_media_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
