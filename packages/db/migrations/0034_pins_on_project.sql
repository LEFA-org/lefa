ALTER TABLE "annotations" ADD COLUMN "origin_post_id" uuid;--> statement-breakpoint
ALTER TABLE "annotations" ADD CONSTRAINT "annotations_origin_post_id_posts_id_fk" FOREIGN KEY ("origin_post_id") REFERENCES "public"."posts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- 게시물에 달린 3D 댓글을 그 프로젝트로 옮긴다: 핀이 하나라도 있는 스레드(맨 위 + 답글)를 통째로, 핀 번호는 프로젝트의 번호 뒤로, 출처는 origin_post_id
CREATE TEMP TABLE pin_move ON COMMIT DROP AS
SELECT c.id AS comment_id, c.target_id AS post_id, coalesce(po.project_id, rv.project_id) AS project_id
FROM comments c
JOIN (SELECT DISTINCT coalesce(c2.parent_id, c2.id) AS root_id FROM comments c2 JOIN annotations a2 ON a2.comment_id = c2.id WHERE c2.target_kind = 'post') r
  ON c.id = r.root_id OR c.parent_id = r.root_id
JOIN posts po ON po.id = c.target_id
LEFT JOIN revisions rv ON rv.id = po.revision_id
WHERE c.target_kind = 'post' AND coalesce(po.project_id, rv.project_id) IS NOT NULL;--> statement-breakpoint
CREATE TEMP TABLE pin_number ON COMMIT DROP AS
SELECT a.comment_id, m.project_id, a.number AS old_number,
  (SELECT coalesce(max(a3.number), 0) FROM annotations a3 JOIN comments c3 ON c3.id = a3.comment_id WHERE c3.target_kind = 'project' AND c3.target_id = m.project_id)
    + row_number() OVER (PARTITION BY m.project_id ORDER BY m.post_id, a.number) AS new_number
FROM annotations a JOIN pin_move m ON m.comment_id = a.comment_id;--> statement-breakpoint
UPDATE annotations a SET number = n.new_number, origin_post_id = m.post_id
FROM pin_number n JOIN pin_move m ON m.comment_id = n.comment_id WHERE a.comment_id = n.comment_id;--> statement-breakpoint
UPDATE comments c SET target_kind = 'project', target_id = m.project_id FROM pin_move m WHERE c.id = m.comment_id;--> statement-breakpoint
-- 알림도 프로젝트의 3D로 (핀 번호는 새 번호)
UPDATE notifications n SET target_kind = 'project', target_id = m.project_id,
  data = CASE WHEN n.data ? 'pin' AND pn.new_number IS NOT NULL THEN jsonb_set(n.data, '{pin}', to_jsonb(pn.new_number)) ELSE n.data END
FROM pin_move m LEFT JOIN pin_number pn ON pn.comment_id = m.comment_id
WHERE n.target_kind = 'post' AND n.data->>'commentId' = m.comment_id::text;
