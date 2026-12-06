-- Media Lab v2 · 장면 그래프 저장 (ML-024): 프로젝트의 스냅샷. null이면 템플릿에서 만든다. 더하기만 한다
ALTER TABLE "media_projects" ADD COLUMN IF NOT EXISTS "snapshot" jsonb;
