-- 짧은 주소 (ML-106): 영상 엔딩의 /r/<slug>. 작품 하나에 줄 하나 (slug · work_id 모두 유일). 작품 · 계정을 지우면 함께 지워진다. 더하기만 한다
CREATE TABLE "short_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"work_id" uuid NOT NULL,
	"owner_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "short_links" ADD CONSTRAINT "short_links_work_id_projects_id_fk" FOREIGN KEY ("work_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "short_links" ADD CONSTRAINT "short_links_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "short_links_slug_key" ON "short_links" USING btree ("slug");--> statement-breakpoint
CREATE UNIQUE INDEX "short_links_work_key" ON "short_links" USING btree ("work_id");--> statement-breakpoint
CREATE INDEX "short_links_owner_idx" ON "short_links" USING btree ("owner_id");