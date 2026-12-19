-- 가격 계산 설정 (D37 · 0068): 작품마다 전체 상태(work_price_plans: new · used)와 줄마다 따로 고른 새것/중고(part_conditions). 새 표 둘만 더한다 — 지난 행은 그대로, 행이 없으면 새것
CREATE TABLE "part_conditions" (
	"project_id" uuid NOT NULL,
	"part" text NOT NULL,
	"color" integer NOT NULL,
	"cond" text NOT NULL,
	"decided_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "part_conditions_project_id_part_color_pk" PRIMARY KEY("project_id","part","color"),
	CONSTRAINT "part_conditions_cond_check" CHECK ("part_conditions"."cond" in ('new', 'used'))
);
--> statement-breakpoint
CREATE TABLE "work_price_plans" (
	"project_id" uuid PRIMARY KEY NOT NULL,
	"cond" text DEFAULT 'new' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "work_price_plans_cond_check" CHECK ("work_price_plans"."cond" in ('new', 'used'))
);
--> statement-breakpoint
ALTER TABLE "part_conditions" ADD CONSTRAINT "part_conditions_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_price_plans" ADD CONSTRAINT "work_price_plans_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;