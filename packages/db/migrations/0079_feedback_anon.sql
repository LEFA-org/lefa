ALTER TABLE "feedbacks" DROP CONSTRAINT "feedbacks_type_check";--> statement-breakpoint
ALTER TABLE "feedbacks" ALTER COLUMN "user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "feedbacks" ADD COLUMN "expected" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "feedbacks" ADD COLUMN "actual" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "feedbacks" ADD COLUMN "steps" text DEFAULT '' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "feedbacks_anon_client_key_idx" ON "feedbacks" USING btree ("client_key") WHERE "feedbacks"."user_id" is null;--> statement-breakpoint
ALTER TABLE "feedbacks" ADD CONSTRAINT "feedbacks_type_check" CHECK ("feedbacks"."type" in ('bug', 'usability', 'feature', 'media', 'quality', 'expression', 'security', 'other'));