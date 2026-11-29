#!/usr/bin/env bash
# Project-local PostgreSQL cluster (no Docker / brew services needed).
# Data lives in .data/pg, listens on 127.0.0.1:54329, superuser `lefa_owner` (trust auth, local only).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PGDATA="$ROOT/.data/pg"
PORT="${LEFA_PG_PORT:-54329}"
LOG="$ROOT/.data/pg.log"

init() {
  if [ ! -f "$PGDATA/PG_VERSION" ]; then
    mkdir -p "$ROOT/.data"
    initdb -D "$PGDATA" -U lefa_owner --auth=trust --encoding=UTF8 --locale=C >/dev/null
  fi
}
start() {
  init
  if pg_ctl -D "$PGDATA" status >/dev/null 2>&1; then echo "postgres already running on :$PORT"; else
    pg_ctl -D "$PGDATA" -l "$LOG" -o "-p $PORT -k /tmp -c listen_addresses=127.0.0.1" -w start >/dev/null
    echo "postgres started on :$PORT"
  fi
  for db in lefa lefa_test lefa_e2e; do
    psql -h 127.0.0.1 -p "$PORT" -U lefa_owner -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='$db'" | grep -q 1 \
      || createdb -h 127.0.0.1 -p "$PORT" -U lefa_owner "$db"
  done
}
stop() { pg_ctl -D "$PGDATA" -m fast stop || true; }
case "${1:-start}" in
  start) start ;;
  stop) stop ;;
  reset) stop; rm -rf "$PGDATA"; start ;;
  *) echo "usage: db.sh start|stop|reset"; exit 1 ;;
esac
