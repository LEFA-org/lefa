CREATE TABLE "market_fx" (
	"base" text PRIMARY KEY NOT NULL,
	"date" text NOT NULL,
	"rates" jsonb NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL
);
