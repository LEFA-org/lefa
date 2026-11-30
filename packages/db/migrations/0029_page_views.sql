CREATE TABLE "page_views" (
	"target_kind" text NOT NULL,
	"target_id" uuid NOT NULL,
	"owner_id" uuid NOT NULL,
	"day" text NOT NULL,
	"visitor" text NOT NULL,
	CONSTRAINT "page_views_target_kind_target_id_day_visitor_pk" PRIMARY KEY("target_kind","target_id","day","visitor")
);
--> statement-breakpoint
ALTER TABLE "page_views" ADD CONSTRAINT "page_views_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "page_views_owner_idx" ON "page_views" USING btree ("owner_id","day");