#!/usr/bin/env bash
# LEFA 단일 서버 배포 (SSH). 내 컴퓨터에서 실행하면 서버에 새 릴리스를 올리고 바꾼다.
#
#   scripts/deploy.sh setup              서버 처음 한 번: 폴더 · systemd 유닛(lefa-api · lefa-web · lefa-worker) 만들기
#   scripts/deploy.sh [deploy] [--ref X] 배포 (기본 origin/main). 서버에서 설치 · 빌드 · DB 백업 · 마이그레이션 · 재시작 · 확인
#   scripts/deploy.sh rollback [릴리스]   바로 앞 릴리스(또는 지정한 것)로 되돌린다. DB 마이그레이션은 되돌리지 않는다
#   scripts/deploy.sh bl-turn [off]      시세 · 판매자 모사 서버(bricklink_turn_api, github.com/officeshinyujun/bricklink_turn_api)를
#                                        서버에 심고 shared/.env에 BRICKLINK_BASE_URL을 넣어 재시작. off를 붙이면 공식 API로 회귀.
#                                        비공개 저장소라 Deploy 워크플로(mode=bl-turn)가 먼저 /srv/bricklink_turn_api에 파일을 올린 다음 돈다
#   scripts/deploy.sh status             서버의 릴리스 목록과 서비스 상태
#
# 설정은 scripts/deploy.env (git에 올리지 않음, scripts/deploy.env.example 참고) 또는 환경 변수로 준다.
# 서버 폴더:  $DEPLOY_DIR/{releases/<시각-커밋>, current -> 릴리스, ultima(디자인 시스템 dist), shared/{.env, storage, backups}}
# 서버에 있어야 하는 것: node 22+, pnpm(또는 corepack), pg_dump, litor-pack 변환기(.env의 LITOR_PACK_BIN),
#   배포 사용자가 비밀번호 없이 `sudo systemctl`을 쓸 수 있는 설정. HTTPS 프록시(Caddy · nginx)는 따로 둔다: 80/443 → 127.0.0.1:$WEB_PORT.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CONF="${DEPLOY_CONF:-$ROOT/scripts/deploy.env}"
# shellcheck disable=SC1090
[ -f "$CONF" ] && . "$CONF"

HOST="${DEPLOY_HOST:-}"                                  # user@server. 비워 두고 DEPLOY_LOCAL=1이면 이 컴퓨터에서 그대로 (연습용)
DIR="${DEPLOY_DIR:-/srv/lefa}"
REF="${DEPLOY_REF:-origin/main}"
KEEP="${DEPLOY_KEEP:-5}"                                  # 남겨 둘 릴리스 수
SERVICES="${DEPLOY_SERVICES-lefa-api lefa-worker lefa-web}" # 비우면 재시작 · 확인을 건너뛴다
API_PORT="${API_PORT:-3100}"
WEB_PORT="${WEB_PORT:-3000}"
ULTIMA="${DEPLOY_ULTIMA:-$ROOT/../ultima}"               # 웹이 file:로 쓰는 디자인 시스템 (apps/web/package.json). 서버에서는 $DIR/ultima
SSH_OPTS="${DEPLOY_SSH_OPTS:--o BatchMode=yes -o ConnectTimeout=10}"

die() { echo "deploy: $*" >&2; exit 1; }
say() { echo "▸ $*"; }

[ -n "$HOST" ] || [ "${DEPLOY_LOCAL:-}" = 1 ] || die "DEPLOY_HOST가 없어요 (scripts/deploy.env 에 DEPLOY_HOST=user@server)."

# 서버(또는 DEPLOY_LOCAL이면 이 컴퓨터)에서 명령 하나를 실행한다. 표준 입력은 그대로 넘어간다
on() {
  if [ -n "$HOST" ]; then
    # shellcheck disable=SC2086
    ssh $SSH_OPTS "$@"
  else
    shift; bash -c "$*"
  fi
}
remote() { if [ -n "$HOST" ]; then on "$HOST" "$@"; else on _ "$@"; fi; }
# 서버에서 돌릴 스크립트(아래 REMOTE)에 값을 넘겨 실행한다
run_remote() {
  local mode="$1"; shift
  {
    printf 'export MODE=%q DIR=%q KEEP=%q SERVICES=%q API_PORT=%q WEB_PORT=%q NO_BACKUP=%q\n' \
      "$mode" "$DIR" "$KEEP" "$SERVICES" "$API_PORT" "$WEB_PORT" "${DEPLOY_NO_BACKUP:-}"
    printf 'export ARG1=%q ARG2=%q\n' "${1:-}" "${2:-}"
    printf 'export FLAGS=%q\n' "${DEPLOY_FLAGS:-}"
    printf 'export BL_TURN_KEY=%q\n' "${DEPLOY_BL_TURN_KEY:-}"
    printf 'export DUMP_CERT=%q\n' "${DEPLOY_DUMP_CERT:-}"
    printf '%s\n' "$REMOTE"
  } | { if [ -n "$HOST" ]; then
          # shellcheck disable=SC2086
          ssh $SSH_OPTS "$HOST" 'bash -s'
        else bash -s; fi; }
}

# ── 서버에서 도는 부분 ────────────────────────────────────────────────
read -r -d '' REMOTE <<'EOS' || true
set -euo pipefail
die() { echo "deploy(server): $*" >&2; exit 1; }
say() { echo "▸ $*"; }
SUDO=""; [ "$(id -u)" = 0 ] || SUDO="sudo -n"
PNPM=pnpm; command -v pnpm >/dev/null 2>&1 || PNPM="corepack pnpm"
svc() { [ -n "$SERVICES" ] || return 0; $SUDO systemctl "$@"; }
current() { readlink "$DIR/current" 2>/dev/null || true; }
envget() { grep -E "^$1=" "$2" | tail -1 | cut -d= -f2- | sed -e 's/^"//; s/"$//' -e "s/^'//; s/'\$//"; }

# 서비스가 응답하는지 (최대 ~60초)
healthy() {
  [ -n "$SERVICES" ] || return 0
  local i
  for i in $(seq 1 30); do
    if curl -fs -o /dev/null "http://127.0.0.1:$API_PORT/api/search?q=lego" && curl -fs -o /dev/null "http://127.0.0.1:$WEB_PORT/"; then return 0; fi
    sleep 2
  done
  return 1
}
logs() { [ -n "$SERVICES" ] || return 0; for u in $SERVICES; do echo "── $u"; $SUDO journalctl -u "$u" -n 20 --no-pager 2>/dev/null || true; done; }

# current를 target으로 바꾸고 다시 띄운다. 응답이 없으면 1
switch_to() {
  ln -sfn "$1" "$DIR/current"
  svc restart $SERVICES
  healthy
}

case "$MODE" in
setup)
  mkdir -p "$DIR/releases" "$DIR/shared/storage" "$DIR/shared/backups"
  NODE="$(command -v node)" || die "node가 없어요 (22 이상)."
  U="$(id -un)"; NODEDIR="$(dirname "$NODE")"
  unit() { # 이름 · 설명 · 작업 폴더 · 실행 줄 · 추가 환경
    cat <<UNIT
[Unit]
Description=$2
After=network.target postgresql.service

[Service]
User=$U
WorkingDirectory=$DIR/current/$3
Environment=NODE_ENV=production
Environment=PATH=$NODEDIR:/usr/local/bin:/usr/bin:/bin
$5
ExecStart=$4
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
UNIT
  }
  T="$(mktemp -d)"
  unit lefa-api "LEFA API" apps/api "$DIR/current/apps/api/node_modules/.bin/tsx src/server.ts" "Environment=API_PORT=$API_PORT" > "$T/lefa-api.service"
  unit lefa-worker "LEFA worker" apps/worker "$DIR/current/apps/worker/node_modules/.bin/tsx --env-file-if-exists=../../.env src/main.ts" "" > "$T/lefa-worker.service"
  unit lefa-web "LEFA web" apps/web "$NODE --env-file=$DIR/shared/.env server.mjs" "Environment=PORT=$WEB_PORT" > "$T/lefa-web.service"
  $SUDO install -m 644 "$T"/lefa-*.service /etc/systemd/system/
  rm -rf "$T"
  $SUDO systemctl daemon-reload
  $SUDO systemctl enable lefa-api lefa-worker lefa-web
  say "유닛을 만들고 켜 두었어요 (첫 배포 때 시작돼요)."
  [ -f "$DIR/shared/.env" ] || echo "! $DIR/shared/.env 를 만들어 주세요 (.env.example 참고): LEFA_ENV=production NODE_ENV=production DATABASE_URL APP_URL(https) API_ORIGIN=http://127.0.0.1:$API_PORT STORAGE_DIR=$DIR/shared/storage LITOR_PACK_BIN ..."
  echo "! 배포 사용자($U)가 비밀번호 없이 쓸 수 있어야 해요: sudo systemctl · journalctl (예: /etc/sudoers.d/lefa)"
  ;;

deploy)
  REL="$ARG1"; REL_DIR="$DIR/releases/$REL"
  [ -d "$REL_DIR" ] || die "올라온 릴리스가 없어요: $REL_DIR"
  [ -f "$DIR/shared/.env" ] || die "$DIR/shared/.env 가 없어요 (scripts/deploy.sh setup 뒤에 만들어요)."
  cd "$REL_DIR"
  ln -sfn "$DIR/shared/.env" .env
  for n in DATABASE_URL APP_URL API_ORIGIN STORAGE_DIR; do [ -n "$(envget $n .env)" ] || die "$DIR/shared/.env 에 $n 이 없어요."; done
  # 기능 스위치: 배포 때 넘어온 NAME=VALUE만 shared/.env에 쓴다 (비밀값이 아닌 0 · 1 스위치만 — 클라이언트 쪽 허용 목록이 거른다)
  for kv in $FLAGS; do
    k="${kv%%=*}"; v="${kv#*=}"
    case "$k" in *[!A-Z0-9_]*|"") die "스위치 이름이 이상해요: $k";; esac
    case "$v" in *[!A-Za-z0-9_.-]*) die "스위치 값이 이상해요: $k";; esac
    if grep -qE "^$k=" "$DIR/shared/.env"; then sed -i.bak "s/^$k=.*/$k=$v/" "$DIR/shared/.env" && rm -f "$DIR/shared/.env.bak"; else printf '%s=%s\n' "$k" "$v" >> "$DIR/shared/.env"; fi
    say "스위치: $k=$v"
  done
  # LDraw 부품 라이브러리: 변환기(litor-pack)와 부품 카탈로그가 필요로 한다. 없으면 3D 올리기가 "no LDraw parts library"로 실패한다.
  # shared/ldraw에 한 번만 받고(LDRAW_DIR이 .env에 없으면 적는다), 새로 받았거나 카탈로그가 없으면 카탈로그를 만든다
  LD="$(envget LDRAW_DIR .env || true)" # 없으면 grep이 1을 돌려줘 set -e로 멈춘다
  if [ -z "$LD" ]; then LD="$DIR/shared/ldraw"; printf 'LDRAW_DIR=%s\n' "$LD" >> "$DIR/shared/.env"; say "설정: LDRAW_DIR=$LD"; fi
  NEWLD=""
  if [ ! -f "$LD/LDConfig.ldr" ]; then
    say "LDraw 부품 라이브러리 내려받기 → $LD"
    # 임시 폴더는 대상과 같은 디스크에 둔다 (/tmp는 작을 수 있다). 풀다가 실패하면 치우고 디스크 상태를 보여 준다
    # 앞서 /tmp에서 풀다 멈춘 찌꺼기(complete.zip이 든 폴더)가 있으면 치운다
    find /tmp -maxdepth 2 -name complete.zip -user "$(id -u)" 2>/dev/null | while read -r z; do rm -rf "$(dirname "$z")"; done || true # find가 읽을 수 없는 폴더에서 1을 돌려줘도 멈추지 않는다
    df -h "$DIR/shared" | tail -n 1
    mkdir -p "$DIR/shared"; LDT="$(mktemp -d "$DIR/shared/.ldraw.XXXXXX")"
    ldfail() { echo "디스크 여유:"; df -h "$DIR/shared" | tail -n 1; rm -rf "$LDT"; die "$1"; }
    curl -fsSL -o "$LDT/complete.zip" https://library.ldraw.org/library/updates/complete.zip || ldfail "LDraw 라이브러리를 받지 못했어요."
    if command -v unzip >/dev/null 2>&1; then unzip -q "$LDT/complete.zip" -d "$LDT" || ldfail "LDraw 라이브러리를 풀지 못했어요."; else python3 -m zipfile -e "$LDT/complete.zip" "$LDT" || ldfail "LDraw 라이브러리를 풀지 못했어요."; fi
    rm -f "$LDT/complete.zip"
    [ -f "$LDT/ldraw/LDConfig.ldr" ] || ldfail "받은 LDraw 라이브러리가 이상해요."
    mkdir -p "$(dirname "$LD")"; rm -rf "$LD"; mv "$LDT/ldraw" "$LD"; rm -rf "$LDT"; NEWLD=1
  fi
  BIN="$(envget LITOR_PACK_BIN .env)"; [ -x "${BIN:-}" ] || die "LITOR_PACK_BIN 이 실행 가능한 변환기를 가리키지 않아요: '${BIN:-}'"
  DBURL="$(envget DATABASE_URL .env)"

  say "의존성 설치"; $PNPM install --frozen-lockfile
  say "빌드";        $PNPM build
  STO="$(envget STORAGE_DIR .env)"
  if [ -n "$NEWLD" ] || [ ! -f "$STO/catalog/ldraw.json" ]; then
    say "부품 카탈로그 만들기"
    (cd apps/worker && LDRAW_DIR="$LD" $PNPM exec tsx --env-file=../../.env -e "import('@lefa/pipeline').then(async (m) => console.log('catalog', await m.writeCatalog()))") || die "부품 카탈로그를 만들지 못했어요."
  fi

  if [ -z "$NO_BACKUP" ]; then
    command -v pg_dump >/dev/null 2>&1 || die "pg_dump가 없어요 (DB를 백업하고 올려요). 건너뛰려면 DEPLOY_NO_BACKUP=1."
    say "DB 백업 → $DIR/shared/backups/lefa-$REL.dump"
    pg_dump --format=custom --file "$DIR/shared/backups/lefa-$REL.dump" "$DBURL"
    ls -1t "$DIR"/shared/backups/lefa-*.dump | tail -n +11 | xargs -r rm -f # 최근 10개만
  fi

  say "마이그레이션"
  (cd packages/db && $PNPM exec tsx --env-file=../../.env src/migrate.ts)

  PREV="$(current)"
  say "전환 · 재시작: ${PREV:+$(basename "$PREV") → }$REL"
  if ! switch_to "$REL_DIR"; then
    echo "! 새 릴리스가 응답하지 않아요."; logs
    if [ -n "$PREV" ] && [ -d "$PREV" ]; then
      say "이전 릴리스로 되돌려요: $(basename "$PREV")"
      switch_to "$PREV" && echo "되돌렸어요. (마이그레이션은 그대로예요 — 백업: $DIR/shared/backups/lefa-$REL.dump)" || echo "! 이전 릴리스도 응답하지 않아요. 직접 확인이 필요해요."
    fi
    exit 1
  fi
  say "응답 확인 끝"

  # 오래된 릴리스 지우기 (지금 것 · 바로 앞 것은 남긴다)
  CUR="$(basename "$REL_DIR")"
  ls -1 "$DIR/releases" | sort -r | tail -n +$((KEEP + 1)) | while read -r old; do
    [ "$old" = "$CUR" ] || [ "$old" = "$(basename "${PREV:-x}")" ] || rm -rf "$DIR/releases/$old"
  done
  say "배포 완료: $REL"
  ;;

rollback)
  CUR="$(basename "$(current)")"; [ -n "$CUR" ] || die "지금 배포된 릴리스가 없어요."
  TARGET="$ARG1"
  [ -n "$TARGET" ] || TARGET="$(ls -1 "$DIR/releases" | sort -r | awk -v c="$CUR" 'f{print; exit} $0==c{f=1}')"
  [ -n "$TARGET" ] && [ -d "$DIR/releases/$TARGET" ] || die "되돌아갈 릴리스가 없어요."
  say "롤백: $CUR → $TARGET (DB 마이그레이션은 되돌리지 않아요)"
  switch_to "$DIR/releases/$TARGET" || { logs; die "되돌린 릴리스가 응답하지 않아요."; }
  say "롤백 완료"
  ;;

status)
  echo "current: $(basename "$(current)")"
  ls -1 "$DIR/releases" | sort -r | sed 's/^/  /'
  for u in $SERVICES; do printf '%s: ' "$u"; systemctl is-active "$u" || true; done
  ;;

bl-turn)
  # 시세 · 판매자 모사 서버(bricklink_turn_api)를 lefa와 같은 기계에 심고 lefa를 그쪽으로 돌린다.
  # 부품 사이트의 "판매 중" 조회(/items/PART/{no}/lots)는 공식 API에 없어 모사 서버가 필요하다.
  # 프록시는 127.0.0.1만 듣는다(겉에서 접근 안 된다). 갱신도 같은 명령 — git pull · pnpm install · 유닛 재등록까지 돈다.
  #   scripts/deploy.sh bl-turn         심기/갱신 + shared/.env에 BRICKLINK_BASE_URL을 넣고 lefa 재시작
  #   scripts/deploy.sh bl-turn off     BRICKLINK_BASE_URL을 빼 공식 API로 회귀
  # 서버에 필요: git · node · Chrome(google-chrome-stable 등) — 없으면 여기서 멈춘다. TURN_DIR · TURN_REF으로 바꿔 심을 수 있다
  TURN_DIR="${TURN_DIR:-/srv/bricklink_turn_api}"
  TURN_REPO="${TURN_REPO:-https://github.com/officeshinyujun/bricklink_turn_api.git}"
  TURN_REF="${TURN_REF:-origin/HEAD}"
  case "${ARG1:-}" in
    off)
      if grep -qE '^BRICKLINK_BASE_URL=' "$DIR/shared/.env"; then
        say "시세를 공식 API로 되돌려요 — shared/.env에서 BRICKLINK_BASE_URL 제거"
        sed -i.bak '/^BRICKLINK_BASE_URL=/d' "$DIR/shared/.env" && rm -f "$DIR/shared/.env.bak"
        svc restart $SERVICES || { logs; die "재시작이 안 됐어요."; }
        healthy || { logs; die "재시작 뒤 응답이 없어요."; }
        say "완료 — lefa의 시세는 다시 공식 API로 간다."
      else
        say "BRICKLINK_BASE_URL이 이미 없어요 — 공식 API 상태를 그대로 둬요."
      fi
      ;;
    *)
      command -v git >/dev/null 2>&1 || die "서버에 git이 없어요."
      command -v node >/dev/null 2>&1 || die "서버에 node가 없어요 (23.6+면 tsx 없이, 그 전이면 프록시의 tsx로 돌아요)."
      say "node $(node -p 'process.versions.node')"
      CHROME=""; for b in google-chrome-stable google-chrome chromium chromium-browser; do command -v "$b" >/dev/null 2>&1 && { CHROME="$b"; break; }; done
      [ -n "$CHROME" ] || die "서버에 Chrome이 없어요 (sudo apt install google-chrome-stable) — 프록시가 BrickLink 페이지를 여는 데 필요해요."
      say "Chrome: $CHROME"
      if [ -d "$TURN_DIR/.git" ]; then
        say "프록시 갱신: $TURN_DIR"
        git -C "$TURN_DIR" fetch --prune origin || die "프록시 저장소 fetch 실패"
        git -C "$TURN_DIR" reset --hard "$TURN_REF" || die "TURN_REF을 못 찾았어요: $TURN_REF"
      elif [ -f "$TURN_DIR/package.json" ]; then
        say "프록시 파일이 이미 준비돼 있어요 (Deploy 러너가 올린 것) — 갱신도 같은 경로로"
      else
        say "프록시 내려받기: $TURN_REPO → $TURN_DIR"
        git clone --depth 1 "$TURN_REPO" "$TURN_DIR" || die "프록시 저장소를 못 받았어요 (비공개라면 Deploy(mode=bl-turn)로 올려요)."
      fi
      say "프록시 의존성 설치"
      (cd "$TURN_DIR" && $PNPM install) || die "프록시 pnpm install 실패"
      [ -f "$TURN_DIR/.env" ] || cp "$TURN_DIR/.env.example" "$TURN_DIR/.env"
      # 공개 주소용 문: 러너가 넘긴 BL_TURN_KEY(비어 있으면 건드리지 않는다 — 서버 안망 그대로)를 프록시 .env에 반영한다
      KEY_HDR=()
      if [ -n "${BL_TURN_KEY:-}" ]; then
        sed -i.bak '/^BL_TURN_KEY=/d' "$TURN_DIR/.env" && printf 'BL_TURN_KEY=%s\n' "$BL_TURN_KEY" >> "$TURN_DIR/.env" && rm -f "$TURN_DIR/.env.bak"
        KEY_HDR=(-H "x-bl-turn-key: $BL_TURN_KEY")
        say "BL_TURN_KEY를 프록시 .env에 넣었다 — x-bl-turn-key 머리 검사 켜짐"
      fi
      # 터널의 경로 규칙(lefa.pics/bl-turn/…)용 접두 — 접두 없는 주소도 그대로 받으니 서버 안 lefa는 그대로 돈다
      if ! grep -qE '^BASEPREFIX=bl-turn$' "$TURN_DIR/.env"; then
        printf 'BASEPREFIX=bl-turn\n' >> "$TURN_DIR/.env"
        say "BASEPREFIX=bl-turn을 프록시 .env에 넣었다 — lefa.pics/bl-turn/… 경로를 받는다"
      fi
      say "bl-turn 유닛 등록 · 시작 (안에서 sudo를 쓴다)"
      # 재시작 직후 크롬이 늦게 꺼지면 프로필 잠금으로 시작이 곧 실패한다 — 유닛을 멈추고 크롬이 빠질 때까지 짧게 기다린다
      $SUDO systemctl stop bl-turn 2>/dev/null || true
      for _i in $(seq 1 30); do pgrep -f -- '--user-data-dir' >/dev/null 2>&1 || break; sleep 0.5; done
      (cd "$TURN_DIR" && bash scripts/install-service.sh) || { $SUDO journalctl -u bl-turn -n 40 --no-pager 2>/dev/null | tail -30 || true; die "bl-turn 등록 실패 — 배포 사용자의 sudo 허용 범위를 봐요."; }
      TP="$(envget PORT "$TURN_DIR/.env" || true)"; TP="${TP:-4150}"
      say "프록시가 부품 하나를 진짜로 묶어본다 (3024/88 — 페이지를 여는라 처음엔 1분까지 걸릴 수 있어요)"
      read_test() { curl -fsS -m 120 "${KEY_HDR[@]}" "http://127.0.0.1:$TP/api/store/v1/items/PART/3024/price?color_id=88&guide_type=stock&new_or_used=N&currency_code=USD" -o /tmp/bl-turn-price.json; }
      if ! read_test; then
        say "첫 실검이 실패했다 — 30초 뒤 한 번 더 (차가운 브라우저 · WAF 통과는 처음에 오래 걸린다)"
        sleep 30
        read_test || {
          $SUDO journalctl -u bl-turn -n 40 --no-pager 2>/dev/null | tail -30 || true
          say "! 프록시가 시세를 못 냈어요 (WAF · 할당량 — 위 journal). shared/.env는 그대로 뒀어요."
          exit 1
        }
      fi
      say "  답: $(head -c 300 /tmp/bl-turn-price.json)"
      grep -q '"meta":{"code":200' /tmp/bl-turn-price.json || { say "! 답이 200이 아니에요 — shared/.env는 그대로 뒀어요."; exit 1; }
      if grep -qE '^BRICKLINK_BASE_URL=' "$DIR/shared/.env"; then
        sed -i.bak "s|^BRICKLINK_BASE_URL=.*|BRICKLINK_BASE_URL=http://127.0.0.1:$TP/api/store/v1|" "$DIR/shared/.env" && rm -f "$DIR/shared/.env.bak"
      else
        printf 'BRICKLINK_BASE_URL=http://127.0.0.1:%s/api/store/v1\n' "$TP" >> "$DIR/shared/.env"
      fi
      # 서버 안 lefa도 키 머리를 보내게 — 프록시에 BL_TURN_KEY가 걸려 있으니 (lefa는 같은 값을 BL_TURN_SECRET으로 읽는다)
      if [ -n "${BL_TURN_KEY:-}" ]; then
        if grep -qE '^BL_TURN_SECRET=' "$DIR/shared/.env"; then
          sed -i.bak "s|^BL_TURN_SECRET=.*|BL_TURN_SECRET=$BL_TURN_KEY|" "$DIR/shared/.env" && rm -f "$DIR/shared/.env.bak"
        else
          printf 'BL_TURN_SECRET=%s\n' "$BL_TURN_KEY" >> "$DIR/shared/.env"
        fi
        say "BL_TURN_SECRET을 shared/.env에 넣었다 — 서버 lefa도 프록시에 키 머리를 보낸다"
      fi
      if grep -qE '^MARKET_PROVIDER=(fake|none)' "$DIR/shared/.env"; then
        sed -i.bak 's/^MARKET_PROVIDER=.*/MARKET_PROVIDER=bricklink/' "$DIR/shared/.env" && rm -f "$DIR/shared/.env.bak"
        say "설정: MARKET_PROVIDER=bricklink (프록시를 쓰려면)"
      fi
      # 시세 · 색은 공식 API(하루 5,000회, WAF 없음 — 토큰에 서버 IP가 등록된 뒤), 판매자 목록(/lots)만 프록시.
      # 공식이 401이면 lefa(lib/bricklink)가 프록시로 되물어 답을 잃지 않는다
      if grep -qE '^BRICKLINK_OFFICIAL_BASE=' "$DIR/shared/.env"; then
        sed -i.bak 's|^BRICKLINK_OFFICIAL_BASE=.*|BRICKLINK_OFFICIAL_BASE=https://api.bricklink.com/api/store/v1|' "$DIR/shared/.env" && rm -f "$DIR/shared/.env.bak"
      else
        printf 'BRICKLINK_OFFICIAL_BASE=https://api.bricklink.com/api/store/v1\n' >> "$DIR/shared/.env"
      fi
      grep -qE '^BRICKLINK_CONSUMER_KEY=' "$DIR/shared/.env" || echo "! BrickLink 키 4개가 shared/.env에 없어요 — 이러면 시세 읽기가 안 켜져요(bricklinkConfigured). 키를 넣든 MARKET_PROVIDER를 결정하든 해야 해요."
      say "lefa 재시작 (시세 설정이 바뀌어서)"
      svc restart $SERVICES || { logs; die "재시작이 안 됐어요."; }
      healthy || { logs; die "재시작 뒤 응답이 없어요."; }
      say "완료 — lefa의 시세 · 판매자 조회는 이제 127.0.0.1:$TP (bl-turn)로 간다."
      ;;
  esac
  ;;
    db-dump)
      [ -n "${DUMP_CERT:-}" ] || die "덤프를 암호화할 인증서가 없어요."
      DURL="$(envget DATABASE_URL "$DIR/shared/.env")"
      [ -n "$DURL" ] || die "shared/.env에 DATABASE_URL이 없어요."
      say "서버에서 pg_dump → 바로 암호화 (public + drizzle 스키마, Fc). 평문은 디스크에 남기지 않는다"
      CERT="$(mktemp)"
      printf '%s' "$DUMP_CERT" | base64 -d > "$CERT"
      rm -f /tmp/lefa-db.dump.cms
      (umask 077; pg_dump "$DURL" --no-owner --no-privileges --schema=public --schema=drizzle -Fc | openssl cms -encrypt -binary -aes-256-cbc -outform DER -out /tmp/lefa-db.dump.cms "$CERT") \
        || { rm -f /tmp/lefa-db.dump.cms "$CERT"; die "pg_dump · 암호화 실패 — 서버에 pg_dump · openssl과 공간이 있는지 봐요."; }
      rm -f "$CERT"
      say "암호화본 $(wc -c < /tmp/lefa-db.dump.cms | tr -d ' ')B"
      du -sh "$DIR/shared/storage" || true
      ;;
    storage-dump)
      SDIR="$DIR/shared/storage"
      [ -d "$SDIR" ] || die "저장소 폴더가 없어요: $SDIR"
      # 읽기만 한다. 로그가 공개라 파일 이름은 찍지 않는다 (개수 · 크기 · 해시만). 올리는 중이던 임시 파일은 뺀다
      say "파일 수: $(find "$SDIR" -type f ! -path "$SDIR/.multipart/*" ! -name '*.part-????????????' 2>/dev/null | wc -l | tr -d ' ')"
      rm -f /tmp/lefa-storage.tar.gz
      (umask 077; tar -czf /tmp/lefa-storage.tar.gz -C "$SDIR" --exclude=./.multipart --exclude='*.part-????????????' . 2>/dev/null) || { rm -f /tmp/lefa-storage.tar.gz; die "tar 실패 (공간 · 권한을 보거나 다시 돌려요)"; }
      say "압축본 $(wc -c < /tmp/lefa-storage.tar.gz | tr -d ' ')B sha256=$( (sha256sum /tmp/lefa-storage.tar.gz 2>/dev/null || shasum -a 256 /tmp/lefa-storage.tar.gz) | cut -d' ' -f1)"
      ;;
esac
EOS

# ── 내 컴퓨터에서 도는 부분 ───────────────────────────────────────────
cmd="${1:-deploy}"; case "$cmd" in -h|--help) ;; -*) cmd=deploy ;; *) [ $# -gt 0 ] && shift ;; esac
case "$cmd" in
  setup) run_remote setup ;;
  status) run_remote status ;;
  rollback) run_remote rollback "${1:-}" ;;
  bl-turn) run_remote bl-turn "${1:-}" ;;
  db-dump)
    # storage-dump와 같은 규칙: 저장소가 공개라 인증서 없이는 만들지 않는다. 암호화는 서버에서 해서 평문이 러너에 오지 않는다.
    # DEPLOY_DUMP_CERT = base64(PEM 인증서). 복원은 docs/cloudflare-api-workers.md의 "서버 DB · 파일 덤프"
    [ -n "${DEPLOY_DUMP_CERT:-}" ] || die "DEPLOY_DUMP_CERT(base64 PEM 인증서)가 없어요."
    printf '%s' "$DEPLOY_DUMP_CERT" | base64 -d | openssl x509 -noout || die "DEPLOY_DUMP_CERT가 인증서가 아니에요."
    run_remote db-dump > "$ROOT/.db-dump.log" 2>&1 || { cat "$ROOT/.db-dump.log"; die "서버 덤프 실패 — 위 로그를 봐요."; }
    tail -4 "$ROOT/.db-dump.log"
    rc=0
    remote "cat /tmp/lefa-db.dump.cms" > lefa-db.dump.cms || rc=$?
    remote "rm -f /tmp/lefa-db.dump.cms"
    [ "$rc" = 0 ] && [ -s lefa-db.dump.cms ] || die "덤프 전송 실패."
    say "암호화한 덤프 도착 ($(wc -c < lefa-db.dump.cms | tr -d ' ')B) → lefa-db.dump.cms"
    ;;
  storage-dump)
    # 공개 저장소의 아티팩트는 로그인한 누구나 받을 수 있다 — 받는 사람의 인증서로 암호화하지 않고는 만들지 않는다.
    # DEPLOY_DUMP_CERT = base64(PEM 인증서). 풀기: openssl cms -decrypt -binary -inform DER -inkey key.pem -in lefa-storage.tar.gz.cms
    [ -n "${DEPLOY_DUMP_CERT:-}" ] || die "DEPLOY_DUMP_CERT(base64 PEM 인증서)가 없어요."
    CERT="$(mktemp)"
    printf '%s' "$DEPLOY_DUMP_CERT" | base64 -d > "$CERT" && openssl x509 -in "$CERT" -noout || die "DEPLOY_DUMP_CERT가 인증서가 아니에요."
    run_remote storage-dump > "$ROOT/.storage-dump.log" 2>&1 || { cat "$ROOT/.storage-dump.log"; die "서버 덤프 실패 — 위 로그를 봐요."; }
    cat "$ROOT/.storage-dump.log"
    rc=0
    remote "cat /tmp/lefa-storage.tar.gz" | openssl cms -encrypt -binary -aes-256-cbc -outform DER -out lefa-storage.tar.gz.cms "$CERT" || rc=$?
    remote "rm -f /tmp/lefa-storage.tar.gz"
    rm -f "$CERT"
    [ "$rc" = 0 ] && [ -s lefa-storage.tar.gz.cms ] || die "덤프 전송 · 암호화 실패."
    say "암호화한 덤프 → lefa-storage.tar.gz.cms"
    ;;
  deploy)
    while [ $# -gt 0 ]; do case "$1" in --ref) REF="${2:?--ref 값이 없어요}"; shift 2 ;; *) die "모르는 옵션: $1" ;; esac; done
    cd "$ROOT"
    git fetch -q origin
    SHA="$(git rev-parse --verify -q "$REF^{commit}")" || die "없는 ref: $REF"
    # 올라가지 않은 커밋은 서버가 받을 수 없고, 나중에 어떤 코드가 돌았는지 알 수 없게 된다
    git branch -r --contains "$SHA" 2>/dev/null | grep -q . || die "$REF($SHA)가 origin에 없어요. 먼저 push 하세요."
    REL="$(date -u +%Y%m%d-%H%M%S)-$(git rev-parse --short "$SHA")"
    say "배포: $REF ($(git log -1 --format='%h %s' "$SHA")) → ${HOST:-이 컴퓨터}:$DIR 의 $REL"
    # Ultima는 이 저장소 밖(../ultima)에 있다. 빌드된 dist만 서버의 $DIR/ultima로 보낸다 (릴리스마다 file:로 설치된다)
    [ -f "$ULTIMA/dist/index.js" ] || die "Ultima 빌드가 없어요: (cd $ULTIMA && npm run build)"
    [ -z "$(git -C "$ULTIMA" status --porcelain 2>/dev/null)" ] || echo "! Ultima에 커밋하지 않은 변경이 있어요 — 그 상태의 dist가 올라가요."
    say "Ultima $(git -C "$ULTIMA" log -1 --format='%h %s' 2>/dev/null || echo '(git 아님)')"
    remote "mkdir -p '$DIR/ultima' '$DIR/releases/$REL'"
    # shellcheck disable=SC2086
    rsync -az --delete ${HOST:+-e "ssh $SSH_OPTS"} -- "$ULTIMA/package.json" "$ULTIMA/dist" "$ULTIMA/README.md" "$ULTIMA/LICENSE" "${HOST:+$HOST:}$DIR/ultima/"
    git archive --format=tar "$SHA" | remote "tar -x -C '$DIR/releases/$REL'"
    # 스위치 허용 목록 — 값이 정해진 것만 서버 .env에 쓴다 (비어 있으면 서버의 지금 값을 그대로 둔다). 끄려면 0
    DEPLOY_FLAGS=""
    for f in MEDIA_LAB MEDIA_LAB_V2 MEDIA_TEMPLATES_V3 MEDIA_ASSEMBLY_V1 PHOTO_MODE PART_IMAGE_PROVIDER; do v="$(printenv "DEPLOY_FLAG_$f" || true)"; [ -z "$v" ] || DEPLOY_FLAGS="$DEPLOY_FLAGS $f=$v"; done
    export DEPLOY_FLAGS
    run_remote deploy "$REL"
    ;;
  -h|--help|help) sed -n '2,16p' "$0" ;;
  *) die "모르는 명령: $cmd (setup · deploy · rollback · bl-turn · status)" ;;
esac
