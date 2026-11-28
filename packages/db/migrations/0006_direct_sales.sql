CREATE TYPE "public"."offer_certainty" AS ENUM('confirmed', 'manual_review', 'unavailable');--> statement-breakpoint
CREATE TYPE "public"."order_state" AS ENUM('awaiting_payment', 'paid', 'procuring', 'receiving', 'packing', 'shipped', 'delivered', 'completed', 'cancelled', 'procurement_exception');--> statement-breakpoint
CREATE TYPE "public"."procurement_status" AS ENUM('draft', 'placed', 'acknowledged', 'received', 'closed', 'rejected', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."quote_status" AS ENUM('reviewing', 'firm', 'converted', 'expired', 'rejected', 'withdrawn');--> statement-breakpoint
CREATE TABLE "customer_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_no" text NOT NULL,
	"buyer_id" uuid NOT NULL,
	"quote_id" uuid NOT NULL,
	"state" "order_state" DEFAULT 'awaiting_payment' NOT NULL,
	"parts_krw" integer NOT NULL,
	"shipping_krw" integer NOT NULL,
	"total_krw" integer NOT NULL,
	"terms_version" text NOT NULL,
	"seller" jsonb NOT NULL,
	"ship_name" text NOT NULL,
	"ship_phone" text NOT NULL,
	"ship_address" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"paid_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "order_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"type" text NOT NULL,
	"actor_id" uuid,
	"from_state" text,
	"to_state" text,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "order_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"part" text NOT NULL,
	"color" integer NOT NULL,
	"condition" "part_condition" NOT NULL,
	"qty" integer NOT NULL,
	"unit_krw" integer NOT NULL,
	"qty_cancelled" integer DEFAULT 0 NOT NULL,
	"qty_added_to_parts" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "order_lines_qty" CHECK ("order_lines"."qty_cancelled" >= 0 and "order_lines"."qty_cancelled" <= "order_lines"."qty" and "order_lines"."qty_added_to_parts" >= 0)
);
--> statement-breakpoint
CREATE TABLE "payment_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider_event_id" text NOT NULL,
	"order_id" uuid,
	"kind" text NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"processed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"provider_key" text,
	"idempotency_key" text NOT NULL,
	"amount_krw" integer NOT NULL,
	"state" text DEFAULT 'ready' NOT NULL,
	"approved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "procurement_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"procurement_order_id" uuid NOT NULL,
	"order_line_id" uuid NOT NULL,
	"supplier_sku" text NOT NULL,
	"qty" integer NOT NULL,
	"unit_cost_krw" integer NOT NULL,
	"received_qty" integer DEFAULT 0 NOT NULL,
	"defect_qty" integer DEFAULT 0 NOT NULL,
	"inspected" boolean DEFAULT false NOT NULL,
	CONSTRAINT "procurement_lines_qty" CHECK ("procurement_lines"."received_qty" >= 0 and "procurement_lines"."received_qty" <= "procurement_lines"."qty" and "procurement_lines"."defect_qty" >= 0)
);
--> statement-breakpoint
CREATE TABLE "procurement_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"supplier_id" uuid NOT NULL,
	"status" "procurement_status" DEFAULT 'draft' NOT NULL,
	"supplier_ref" text,
	"cost_krw" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"placed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "purchase_quotes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"wanted_list_id" uuid,
	"project_id" uuid,
	"revision_id" uuid,
	"status" "quote_status" DEFAULT 'reviewing' NOT NULL,
	"condition_pref" text DEFAULT 'new' NOT NULL,
	"allow_partial" boolean DEFAULT false NOT NULL,
	"buyer_note" text DEFAULT '' NOT NULL,
	"staff_note" text DEFAULT '' NOT NULL,
	"parts_krw" integer,
	"shipping_krw" integer,
	"total_krw" integer,
	"cost_krw" integer,
	"expires_at" timestamp with time zone,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "quote_allocations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"quote_line_id" uuid NOT NULL,
	"offer_id" uuid,
	"supplier_id" uuid NOT NULL,
	"supplier_sku" text NOT NULL,
	"qty" integer NOT NULL,
	"unit_cost_krw" integer NOT NULL,
	"lead_days" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "quote_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"quote_id" uuid NOT NULL,
	"part" text NOT NULL,
	"color" integer NOT NULL,
	"condition" "part_condition" NOT NULL,
	"qty_requested" integer NOT NULL,
	"qty_offered" integer DEFAULT 0 NOT NULL,
	"sell_unit_krw" integer,
	"status" text DEFAULT 'pending' NOT NULL,
	"block_reason" text,
	CONSTRAINT "quote_lines_qty" CHECK ("quote_lines"."qty_offered" >= 0 and "quote_lines"."qty_offered" <= "quote_lines"."qty_requested")
);
--> statement-breakpoint
CREATE TABLE "refunds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"payment_id" uuid NOT NULL,
	"amount_krw" integer NOT NULL,
	"reason" text NOT NULL,
	"lines" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"state" text DEFAULT 'pending' NOT NULL,
	"idempotency_key" text NOT NULL,
	"provider_refund_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shipment_lines" (
	"shipment_id" uuid NOT NULL,
	"order_line_id" uuid NOT NULL,
	"qty" integer NOT NULL,
	CONSTRAINT "shipment_lines_shipment_id_order_line_id_pk" PRIMARY KEY("shipment_id","order_line_id")
);
--> statement-breakpoint
CREATE TABLE "shipments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"carrier" text NOT NULL,
	"tracking_no" text NOT NULL,
	"status" text DEFAULT 'shipped' NOT NULL,
	"shipped_at" timestamp with time zone DEFAULT now() NOT NULL,
	"delivered_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "supplier_offers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"supplier_id" uuid NOT NULL,
	"supplier_sku" text NOT NULL,
	"part" text NOT NULL,
	"color" integer NOT NULL,
	"condition" "part_condition" NOT NULL,
	"qty_available" integer NOT NULL,
	"cost_krw" integer NOT NULL,
	"lead_days" integer NOT NULL,
	"certainty" "offer_certainty" DEFAULT 'confirmed' NOT NULL,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"valid_until" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "suppliers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"contact" text DEFAULT '' NOT NULL,
	"lead_days" integer DEFAULT 3 NOT NULL,
	"inbound_shipping_krw" integer DEFAULT 0 NOT NULL,
	"min_order_krw" integer DEFAULT 0 NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "role" text DEFAULT 'member' NOT NULL;--> statement-breakpoint
ALTER TABLE "customer_orders" ADD CONSTRAINT "customer_orders_buyer_id_users_id_fk" FOREIGN KEY ("buyer_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_orders" ADD CONSTRAINT "customer_orders_quote_id_purchase_quotes_id_fk" FOREIGN KEY ("quote_id") REFERENCES "public"."purchase_quotes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_events" ADD CONSTRAINT "order_events_order_id_customer_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."customer_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_events" ADD CONSTRAINT "order_events_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_lines" ADD CONSTRAINT "order_lines_order_id_customer_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."customer_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_events" ADD CONSTRAINT "payment_events_order_id_customer_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."customer_orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_order_id_customer_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."customer_orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "procurement_lines" ADD CONSTRAINT "procurement_lines_procurement_order_id_procurement_orders_id_fk" FOREIGN KEY ("procurement_order_id") REFERENCES "public"."procurement_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "procurement_lines" ADD CONSTRAINT "procurement_lines_order_line_id_order_lines_id_fk" FOREIGN KEY ("order_line_id") REFERENCES "public"."order_lines"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "procurement_orders" ADD CONSTRAINT "procurement_orders_order_id_customer_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."customer_orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "procurement_orders" ADD CONSTRAINT "procurement_orders_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_quotes" ADD CONSTRAINT "purchase_quotes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_quotes" ADD CONSTRAINT "purchase_quotes_wanted_list_id_wanted_lists_id_fk" FOREIGN KEY ("wanted_list_id") REFERENCES "public"."wanted_lists"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_quotes" ADD CONSTRAINT "purchase_quotes_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_quotes" ADD CONSTRAINT "purchase_quotes_revision_id_revisions_id_fk" FOREIGN KEY ("revision_id") REFERENCES "public"."revisions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_quotes" ADD CONSTRAINT "purchase_quotes_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quote_allocations" ADD CONSTRAINT "quote_allocations_quote_line_id_quote_lines_id_fk" FOREIGN KEY ("quote_line_id") REFERENCES "public"."quote_lines"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quote_allocations" ADD CONSTRAINT "quote_allocations_offer_id_supplier_offers_id_fk" FOREIGN KEY ("offer_id") REFERENCES "public"."supplier_offers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quote_allocations" ADD CONSTRAINT "quote_allocations_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quote_lines" ADD CONSTRAINT "quote_lines_quote_id_purchase_quotes_id_fk" FOREIGN KEY ("quote_id") REFERENCES "public"."purchase_quotes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_order_id_customer_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."customer_orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_payment_id_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment_lines" ADD CONSTRAINT "shipment_lines_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment_lines" ADD CONSTRAINT "shipment_lines_order_line_id_order_lines_id_fk" FOREIGN KEY ("order_line_id") REFERENCES "public"."order_lines"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_order_id_customer_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."customer_orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_offers" ADD CONSTRAINT "supplier_offers_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "customer_orders_no_key" ON "customer_orders" USING btree ("order_no");--> statement-breakpoint
CREATE UNIQUE INDEX "customer_orders_quote_key" ON "customer_orders" USING btree ("quote_id");--> statement-breakpoint
CREATE INDEX "customer_orders_buyer_idx" ON "customer_orders" USING btree ("buyer_id","created_at");--> statement-breakpoint
CREATE INDEX "order_events_order_idx" ON "order_events" USING btree ("order_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_events_provider_key" ON "payment_events" USING btree ("provider_event_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payments_idem_key" ON "payments" USING btree ("idempotency_key");--> statement-breakpoint
CREATE UNIQUE INDEX "payments_provider_key" ON "payments" USING btree ("provider","provider_key");--> statement-breakpoint
CREATE UNIQUE INDEX "procurement_orders_once_key" ON "procurement_orders" USING btree ("order_id","supplier_id");--> statement-breakpoint
CREATE INDEX "purchase_quotes_user_idx" ON "purchase_quotes" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "purchase_quotes_status_idx" ON "purchase_quotes" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "refunds_idem_key" ON "refunds" USING btree ("idempotency_key");--> statement-breakpoint
CREATE UNIQUE INDEX "supplier_offers_key" ON "supplier_offers" USING btree ("supplier_id","supplier_sku","part","color","condition");--> statement-breakpoint
CREATE INDEX "supplier_offers_part_idx" ON "supplier_offers" USING btree ("part","color");