#!/usr/bin/env bash
# 서버(EC2)에는 시세 · 판매자 모사 서버(bricklink_turn_api)만 남아 있다. LEFA 앱은 Cloudflare Workers에서 돈다 (docs/cloudflare-api-workers.md).
#   scripts/deploy.sh status     모사 서버의 상태
#   scripts/deploy.sh bl-turn    모사 서버를 심거나 갱신하고 부품 하나를 읽어 본다
# 보통은 Deploy 워크플로(gh workflow run deploy.yml -f mode=status|bl-turn)로 돌린다.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CONF="${DEPLOY_CONF:-$ROOT/scripts/deploy.env}"
# shellcheck disable=SC1090
[ -f "$CONF" ] && . "$CONF"

HOST="${DEPLOY_HOST:-}"
SSH_OPTS="${DEPLOY_SSH_OPTS:--o BatchMode=yes -o ConnectTimeout=10}"
die() { echo "deploy: $*" >&2; exit 1; }

cmd="${1:-status}"
case "$cmd" in
  status|bl-turn) ;;
  -h|--help|help) sed -n '2,5p' "$0"; exit 0 ;;
  *) die "모르는 명령: $cmd (status · bl-turn). LEFA 앱은 서버에 배포하지 않아요" ;;
esac
[ -n "$HOST" ] || die "DEPLOY_HOST가 없어요 (scripts/deploy.env 에 DEPLOY_HOST=user@server)."

read -r -d '' REMOTE <<'EOS' || true
set -euo pipefail
die() { echo "deploy(server): $*" >&2; exit 1; }
say() { echo "▸ $*"; }
SUDO=""; [ "$(id -u)" = 0 ] || SUDO="sudo -n"
PNPM=pnpm; command -v pnpm >/dev/null 2>&1 || PNPM="corepack pnpm"
envget() { grep -E "^$1=" "$2" | tail -1 | cut -d= -f2- | sed -e 's/^"//; s/"$//' -e "s/^'//; s/'\$//"; }
TURN_DIR=/srv/bricklink_turn_api

case "$MODE" in
status)
  for u in bl-turn cloudflared; do printf '%s: ' "$u"; systemctl is-active "$u" || true; done
  df -h / | tail -1
  ;;
bl-turn)
  command -v node >/dev/null 2>&1 || die "서버에 node가 없어요."
  CHROME=""; for b in google-chrome-stable google-chrome chromium chromium-browser; do command -v "$b" >/dev/null 2>&1 && { CHROME="$b"; break; }; done
  [ -n "$CHROME" ] || die "서버에 Chrome이 없어요 (sudo apt install google-chrome-stable)."
  [ -f "$TURN_DIR/package.json" ] || die "$TURN_DIR 에 프록시 파일이 없어요 (Deploy(mode=bl-turn)가 올려요)."
  (cd "$TURN_DIR" && $PNPM install) || die "프록시 pnpm install 실패"
  [ -f "$TURN_DIR/.env" ] || cp "$TURN_DIR/.env.example" "$TURN_DIR/.env"
  # 러너가 올릴 때 .env는 건드리지 않는다. 키를 넘기면 다시 적는다
  if [ -n "${BL_TURN_KEY:-}" ]; then
    sed -i.bak '/^BL_TURN_KEY=/d' "$TURN_DIR/.env" && printf 'BL_TURN_KEY=%s\n' "$BL_TURN_KEY" >> "$TURN_DIR/.env" && rm -f "$TURN_DIR/.env.bak"
  fi
  grep -qE '^BL_TURN_KEY=.' "$TURN_DIR/.env" || die "BL_TURN_KEY가 없어요 — 공개 주소라 키 없이는 띄우지 않아요."
  grep -qE '^BASEPREFIX=bl-turn$' "$TURN_DIR/.env" || printf 'BASEPREFIX=bl-turn\n' >> "$TURN_DIR/.env"
  $SUDO systemctl stop bl-turn 2>/dev/null || true
  # 재시작 직후 크롬이 늦게 꺼지면 프로필 잠금으로 시작이 실패한다
  for _i in $(seq 1 30); do pgrep -f -- '--user-data-dir' >/dev/null 2>&1 || break; sleep 0.5; done
  (cd "$TURN_DIR" && bash scripts/install-service.sh) || { $SUDO journalctl -u bl-turn -n 40 --no-pager 2>/dev/null | tail -30 || true; die "bl-turn 등록 실패"; }
  TP="$(envget PORT "$TURN_DIR/.env" || true)"; TP="${TP:-4150}"
  KEY="$(envget BL_TURN_KEY "$TURN_DIR/.env")"
  read_test() { printf 'header = "x-bl-turn-key: %s"\n' "$KEY" | curl -fsS -m 120 -K - "http://127.0.0.1:$TP/api/store/v1/items/PART/3024/price?color_id=88&guide_type=stock&new_or_used=N&currency_code=USD" -o /tmp/bl-turn-price.json; }
  if ! read_test; then
    say "첫 읽기가 실패했다 — 30초 뒤 한 번 더"
    sleep 30
    read_test || { $SUDO journalctl -u bl-turn -n 40 --no-pager 2>/dev/null | tail -30 || true; die "프록시가 시세를 못 냈어요."; }
  fi
  grep -q '"meta":{"code":200' /tmp/bl-turn-price.json || die "답이 200이 아니에요."
  say "bl-turn 준비 끝"
  ;;
esac
EOS

{
  printf 'export MODE=%q BL_TURN_KEY=%q\n' "$cmd" "${DEPLOY_BL_TURN_KEY:-}"
  printf '%s\n' "$REMOTE"
} | {
  # shellcheck disable=SC2086
  ssh $SSH_OPTS "$HOST" 'bash -s'
}
