-- Media Lab v2 · 편집기 (MLE01 · MLM03): 저장한 장면 그래프(ProjectSnapshot). null이면 아직 편집 전. 더하기만 한다 — 다시 돌려도 같다
ALTER TABLE "media_projects" ADD COLUMN IF NOT EXISTS "snapshot" jsonb;
