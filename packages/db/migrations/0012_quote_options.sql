CREATE TYPE "public"."quote_option_key" AS ENUM('cheap', 'fast', 'used');--> statement-breakpoint
CREATE TABLE "market_prices" (
	"part" text NOT NULL,
	"color" integer NOT NULL,
	"condition" "part_condition" NOT NULL,
	"avg_krw" integer,
	"lots" integer DEFAULT 0 NOT NULL,
	"qty" integer DEFAULT 0 NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "market_prices_part_color_condition_pk" PRIMARY KEY("part","color","condition")
);
--> statement-breakpoint
CREATE TABLE "quote_option_lines" (
	"option_id" uuid NOT NULL,
	"quote_line_id" uuid NOT NULL,
	"condition" "part_condition" DEFAULT 'new' NOT NULL,
	"sell_unit_krw" integer,
	"unit_cost_krw" integer,
	CONSTRAINT "quote_option_lines_option_id_quote_line_id_pk" PRIMARY KEY("option_id","quote_line_id")
);
--> statement-breakpoint
CREATE TABLE "quote_options" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"quote_id" uuid NOT NULL,
	"key" "quote_option_key" NOT NULL,
	"included" boolean DEFAULT true NOT NULL,
	"cart_krw" integer DEFAULT 0 NOT NULL,
	"inbound_krw" integer DEFAULT 0 NOT NULL,
	"lead_days" integer DEFAULT 14 NOT NULL,
	"parts_krw" integer,
	"shipping_krw" integer,
	"total_krw" integer,
	"cost_krw" integer
);
--> statement-breakpoint
ALTER TABLE "customer_orders" ADD COLUMN "option_key" "quote_option_key";--> statement-breakpoint
ALTER TABLE "customer_orders" ADD COLUMN "lead_days" integer;--> statement-breakpoint
ALTER TABLE "purchase_quotes" ADD COLUMN "sourcing" text DEFAULT 'suppliers' NOT NULL;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "kind" text DEFAULT 'direct' NOT NULL;--> statement-breakpoint
ALTER TABLE "quote_option_lines" ADD CONSTRAINT "quote_option_lines_option_id_quote_options_id_fk" FOREIGN KEY ("option_id") REFERENCES "public"."quote_options"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quote_option_lines" ADD CONSTRAINT "quote_option_lines_quote_line_id_quote_lines_id_fk" FOREIGN KEY ("quote_line_id") REFERENCES "public"."quote_lines"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quote_options" ADD CONSTRAINT "quote_options_quote_id_purchase_quotes_id_fk" FOREIGN KEY ("quote_id") REFERENCES "public"."purchase_quotes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "quote_options_key" ON "quote_options" USING btree ("quote_id","key");