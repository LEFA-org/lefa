-- Media Lab v2 내보내기가 그린 프로젝트 스냅샷을 작업에 얼린다 (API-08 · D-06): Try again은 이것으로 다시 그린다. 예전 작업은 null — 지금처럼. 더하기만 한다
ALTER TABLE "media_jobs" ADD COLUMN "snapshot" jsonb;--> statement-breakpoint
ALTER TABLE "media_jobs" ADD COLUMN "snapshot_hash" text;