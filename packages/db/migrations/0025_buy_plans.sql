CREATE TABLE "market_calls" (
	"source" text NOT NULL,
	"day" text NOT NULL,
	"calls" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "market_calls_source_day_pk" PRIMARY KEY("source","day")
);
--> statement-breakpoint
CREATE TABLE "market_colors" (
	"source" text NOT NULL,
	"item_id" text NOT NULL,
	"colors" jsonb NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "market_colors_source_item_id_pk" PRIMARY KEY("source","item_id")
);
--> statement-breakpoint
CREATE TABLE "market_quotes" (
	"source" text NOT NULL,
	"item_id" text NOT NULL,
	"color" integer NOT NULL,
	"condition" text NOT NULL,
	"currency" text NOT NULL,
	"quote" jsonb,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "market_quotes_source_item_id_color_condition_currency_pk" PRIMARY KEY("source","item_id","color","condition","currency")
);
--> statement-breakpoint
CREATE TABLE "wanted_plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"list_id" uuid NOT NULL,
	"owner_id" uuid NOT NULL,
	"prefs" jsonb NOT NULL,
	"currency" text NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"progress" jsonb,
	"plan" jsonb,
	"market" jsonb,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "wanted_lists" ADD COLUMN "owned_subtracted" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "wanted_plans" ADD CONSTRAINT "wanted_plans_list_id_wanted_lists_id_fk" FOREIGN KEY ("list_id") REFERENCES "public"."wanted_lists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wanted_plans" ADD CONSTRAINT "wanted_plans_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "wanted_plans_list_idx" ON "wanted_plans" USING btree ("list_id","created_at");--> statement-breakpoint
-- 이미 있는 "missing parts" 목록은 만들 때 내 부품을 뺐다 (createWantedFromProject가 이 이름으로 만든다)
UPDATE "wanted_lists" SET "owned_subtracted" = true WHERE "name" LIKE '% — missing parts (v%)';
