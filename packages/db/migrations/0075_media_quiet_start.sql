-- v3.1 R04: 새 작업만 효과음을 끈 채 시작한다. 지금 있는 작업은 false, 이 뒤로 만드는 작업은 true
ALTER TABLE "media_projects" ADD COLUMN "quiet_start" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "media_projects" ALTER COLUMN "quiet_start" SET DEFAULT true;
