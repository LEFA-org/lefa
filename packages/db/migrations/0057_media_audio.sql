-- Media Lab v2 · 음원 올리기: media.kind에 'audio'를 더한다. 더하기만 한다 — 다시 돌려도 같다 (IF NOT EXISTS).
-- 마이그레이터는 남은 마이그레이션을 한 트랜잭션으로 돌린다: 새 enum 값은 커밋 전에 쓸 수 없으므로 이 파일은 값을 더하기만 하고, 쓰는 것은 앱(커밋 뒤)이다
ALTER TYPE "public"."media_kind" ADD VALUE IF NOT EXISTS 'audio';
