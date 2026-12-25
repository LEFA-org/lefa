#!/usr/bin/env bash
# 작업 워커 컨테이너 이미지의 빌드 컨텍스트를 모은다 (docs/cloudflare-worker-container.md).
#   scripts/worker-image-context.sh [출력 폴더]      기본: build-cf/worker-image (git에 올라가지 않아요)
# lefa에서는 워커 · API 코드 · 패키지 3개만, litor에서는 소스만(target · .git · LDraw 제외) 복사한다. litor 저장소는 읽기만 한다.
# litor 위치: LITOR_DIR (기본: 저장소 루트의 litor 링크). 이어서: docker build --platform linux/amd64 -t lefa-worker <출력 폴더>
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${1:-$ROOT/build-cf/worker-image}"
LITOR="$(cd "${LITOR_DIR:-$ROOT/litor}" && pwd -P)"
[ -f "$LITOR/Cargo.toml" ] || { echo "litor 소스가 없어요: $LITOR (LITOR_DIR로 알려 줘요)" >&2; exit 1; }
rm -rf "$OUT"; mkdir -p "$OUT/lefa" "$OUT/litor"
cd "$ROOT"
# 추적되는 파일 + 아직 추가 안 한 새 파일 (.gitignore에 걸리는 node_modules · .env는 빼고)
git ls-files -z -co --exclude-standard -- package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json \
  'apps/*/package.json' 'packages/*/package.json' apps/api/tsconfig.json apps/worker/tsconfig.json \
  apps/api/src apps/worker/src packages/db packages/pipeline packages/model-package \
  | grep -zv -e '/test/' -e '\.test\.ts$' -e '^packages/model-package/.*\.md$' \
  | rsync -a --from0 --files-from=- ./ "$OUT/lefa/"
rsync -a --exclude target --exclude .git --exclude .omc --exclude litor --exclude litor-scratch --exclude assets/ldraw --exclude assets/rebrickable --exclude .claude "$LITOR/" "$OUT/litor/"
cp apps/worker/container/Dockerfile "$OUT/Dockerfile"
cat > "$OUT/.dockerignore" <<'IGN'
**/target
**/node_modules
IGN
echo "컨텍스트: $OUT ($(du -sh "$OUT" | cut -f1)) — litor $(git -C "$LITOR" rev-parse --short HEAD 2>/dev/null || echo '?')"
