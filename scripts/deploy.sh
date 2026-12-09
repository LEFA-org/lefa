#!/usr/bin/env bash
# LEFA 단일 서버 배포 (SSH). 내 컴퓨터에서 실행하면 서버에 새 릴리스를 올리고 바꾼다.
#
#   scripts/deploy.sh setup              서버 처음 한 번: 폴더 · systemd 유닛(lefa-api · lefa-web · lefa-worker) 만들기
#   scripts/deploy.sh [deploy] [--ref X] 배포 (기본 origin/main). 서버에서 설치 · 빌드 · DB 백업 · 마이그레이션 · 재시작 · 확인
#   scripts/deploy.sh rollback [릴리스]   바로 앞 릴리스(또는 지정한 것)로 되돌린다. DB 마이그레이션은 되돌리지 않는다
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
esac
EOS

# ── 내 컴퓨터에서 도는 부분 ───────────────────────────────────────────
cmd="${1:-deploy}"; case "$cmd" in -h|--help) ;; -*) cmd=deploy ;; *) [ $# -gt 0 ] && shift ;; esac
case "$cmd" in
  setup) run_remote setup ;;
  status) run_remote status ;;
  rollback) run_remote rollback "${1:-}" ;;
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
    for f in MEDIA_LAB MEDIA_LAB_V2 PART_IMAGE_PROVIDER; do v="$(printenv "DEPLOY_FLAG_$f" || true)"; [ -z "$v" ] || DEPLOY_FLAGS="$DEPLOY_FLAGS $f=$v"; done
    export DEPLOY_FLAGS
    run_remote deploy "$REL"
    ;;
  -h|--help|help) sed -n '2,15p' "$0" ;;
  *) die "모르는 명령: $cmd (setup · deploy · rollback · status)" ;;
esac
