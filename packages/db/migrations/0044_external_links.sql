CREATE TABLE "external_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"label" text NOT NULL,
	"url" text NOT NULL,
	"sale_status" text DEFAULT 'available' NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"clicks" integer DEFAULT 0 NOT NULL,
	"hidden_at" timestamp with time zone,
	"moderation" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "external_links_kind_check" CHECK ("external_links"."kind" in ('free', 'paid', 'other')),
	CONSTRAINT "external_links_sale_status_check" CHECK ("external_links"."sale_status" in ('available', 'sold_out', 'not_for_sale'))
);
--> statement-breakpoint
ALTER TABLE "external_links" ADD CONSTRAINT "external_links_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "external_links_project_idx" ON "external_links" USING btree ("project_id","position");--> statement-breakpoint
-- 프로필 링크를 글자 배열에서 {kind, label, url} 배열로 (S1 · PTF-03). 순서는 그대로, 주소는 그대로 남기고 https://를 붙인다 (예전 저장은 https://를 떼고 적었다).
-- 이름은 호스트(www. · 경로를 뺀 것). 이미 옮긴 값(객체)은 그대로 둔다 — 다시 돌려도 같다
UPDATE "profiles" SET "links" = (
	SELECT coalesce(jsonb_agg(CASE WHEN jsonb_typeof(e.v) = 'string' THEN jsonb_build_object(
		'kind', 'website',
		'label', left(regexp_replace(regexp_replace(e.v #>> '{}', '^[a-zA-Z][a-zA-Z0-9+.-]*://', ''), '^www\.|[:/?#].*$', '', 'g'), 40),
		'url', CASE WHEN e.v #>> '{}' ~* '^https?://' THEN regexp_replace(e.v #>> '{}', '^http://', 'https://', 'i') ELSE 'https://' || (e.v #>> '{}') END
	) ELSE e.v END ORDER BY e.i), '[]'::jsonb)
	FROM jsonb_array_elements("profiles"."links") WITH ORDINALITY AS e(v, i)
) WHERE jsonb_typeof("links") = 'array' AND EXISTS (SELECT 1 FROM jsonb_array_elements("profiles"."links") x WHERE jsonb_typeof(x) = 'string');
