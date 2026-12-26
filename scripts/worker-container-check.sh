#!/usr/bin/env bash
# 작업 워커 컨테이너를 로컬에서 확인한다 (docs/cloudflare-worker-container.md): 임시 Postgres(TLS) + RustFS(S3 흉내) + 이미지
#   scripts/worker-container-check.sh up                   네트워크 · Postgres(DB lefa_test_cfbox, TLS) · RustFS(버킷 lefa-cfbox) 띄우고 마이그레이션
#   scripts/worker-container-check.sh run [파일] [개수]     변환 작업을 넣고 컨테이너를 띄워 깨운 뒤 끝날 때까지 시간 · 최대 메모리를 잰다 (기본: 진저브레드 샘플 1개)
#   scripts/worker-container-check.sh down                 전부 지운다 (컨테이너 · 네트워크 · DB). 주인의 DB(lefa · lefa_test · lefa_e2e)는 건드리지 않는다
# 이미지: docker build --platform linux/amd64 -t lefa-worker:local build-cf/worker-image  (scripts/worker-image-context.sh 다음에)
# 쓰는 포트: 54339(Postgres) · 9400(RustFS) — 호스트 127.0.0.1만
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
export PATH="/opt/homebrew/bin:$PATH"
NET=lefa-cfbox; PG=lefa-cfbox-pg; S3=lefa-cfbox-s3; IMAGE="${IMAGE:-lefa-worker:local}"
PGPORT=54339; S3PORT=9400; DB=lefa_test_cfbox
PGPASS=cfbox-pw; S3KEY=cfbox-key; S3SECRET=cfbox-secret-key; BUCKET=lefa-cfbox
HOST_DB="postgres://lefa_owner:$PGPASS@127.0.0.1:$PGPORT/$DB?sslmode=require"
NET_DB="postgres://lefa_owner:$PGPASS@$PG:5432/$DB?sslmode=require"

now() { python3 -c 'import time; print(time.time())'; }
host_env() { # 호스트에서 도는 마이그레이션 · 시드용
  export DATABASE_URL="$HOST_DB" DATABASE_URL_TEST="$HOST_DB" STORAGE_DRIVER=s3 S3_ENDPOINT="http://127.0.0.1:$S3PORT" S3_BUCKET=$BUCKET S3_ACCESS_KEY_ID=$S3KEY S3_SECRET_ACCESS_KEY=$S3SECRET S3_REGION=us-east-1 LEFA_ENV=development NODE_ENV=development
}
container_env() { # 컨테이너 안에서 (운영 모양: LEFA_ENV=production → 빠진 설정이 있으면 못 뜬다)
  echo -e "DATABASE_URL=$NET_DB\nAPP_URL=https://lefa.example\nAPI_ORIGIN=http://127.0.0.1:3100\nS3_ENDPOINT=http://$S3:9000\nS3_BUCKET=$BUCKET\nS3_ACCESS_KEY_ID=$S3KEY\nS3_SECRET_ACCESS_KEY=$S3SECRET\nS3_REGION=us-east-1"
}

up() {
  docker network inspect $NET >/dev/null 2>&1 || docker network create $NET >/dev/null
  if ! docker inspect $PG >/dev/null 2>&1; then
    # 자체 서명 인증서로 TLS를 켠 Postgres (운영 DB는 공개 TLS 접속이라 같은 모양으로 확인한다)
    docker run -d --name $PG --network $NET -p 127.0.0.1:$PGPORT:5432 -e POSTGRES_USER=lefa_owner -e POSTGRES_PASSWORD=$PGPASS -e POSTGRES_DB=postgres --entrypoint sh postgres:17 -c '
      openssl req -new -x509 -days 2 -nodes -subj /CN=cfbox -keyout /var/lib/postgresql/server.key -out /var/lib/postgresql/server.crt 2>/dev/null
      chown postgres /var/lib/postgresql/server.* && chmod 600 /var/lib/postgresql/server.key
      exec docker-entrypoint.sh postgres -c ssl=on -c ssl_cert_file=/var/lib/postgresql/server.crt -c ssl_key_file=/var/lib/postgresql/server.key' >/dev/null
  fi
  # S3 흉내: RustFS (MinIO는 더는 이미지를 내지 않는다). 요청 서명(SigV4)을 실제로 확인한다
  docker inspect $S3 >/dev/null 2>&1 || docker run -d --name $S3 --network $NET -p 127.0.0.1:$S3PORT:9000 -e RUSTFS_ACCESS_KEY=$S3KEY -e RUSTFS_SECRET_KEY=$S3SECRET -e RUSTFS_VOLUMES=/data --tmpfs /data:uid=10001,gid=10001 rustfs/rustfs >/dev/null
  for _ in $(seq 1 60); do docker exec $PG pg_isready -U lefa_owner -d postgres >/dev/null 2>&1 && break; sleep 1; done
  docker exec -e PGPASSWORD=$PGPASS $PG psql -U lefa_owner -d postgres -tAc "select 1 from pg_database where datname='$DB'" | grep -q 1 || docker exec -e PGPASSWORD=$PGPASS $PG createdb -U lefa_owner $DB
  for _ in $(seq 1 60); do curl -s -o /dev/null "http://127.0.0.1:$S3PORT/" && break; sleep 1; done
  curl -s -o /dev/null -w 'bucket create: %{http_code}\n' -X PUT --aws-sigv4 "aws:amz:us-east-1:s3" --user "$S3KEY:$S3SECRET" "http://127.0.0.1:$S3PORT/$BUCKET"
  (cd "$ROOT" && host_env && pnpm -s db:migrate)
}

run() {
  local file="${1:-$ROOT/apps/worker/seed/samples/gingerbread-house-10267.mpd}" count="${2:-1}"
  docker rm -f lefa-cfbox-worker >/dev/null 2>&1 || true
  docker run -d --name lefa-cfbox-worker --network $NET -p 127.0.0.1:18080:8080 --platform linux/amd64 ${MEM:+--memory "$MEM"} $(container_env | sed 's/^/-e /' | tr '\n' ' ') "$IMAGE" >/dev/null
  for _ in $(seq 1 60); do curl -fs http://127.0.0.1:18080/health >/dev/null && break; sleep 0.5; done
  sleep 4 # 시작 직후의 훑기 · 카탈로그 확인이 가라앉게 (그 사이 일이 없으니 곧 idle)
  echo "idle: $(curl -s http://127.0.0.1:18080/health)"
  echo "idle memory: anon $(stat_mib anon) MiB, current $(( $(docker exec lefa-cfbox-worker cat /sys/fs/cgroup/memory.current) / 1048576 )) MiB (page cache 포함)"
  # 일을 넣고(Queue 메시지가 하는 일은 "깨우기"뿐이다) 깨운다
  (cd "$ROOT" && host_env && pnpm --filter @lefa/worker exec tsx src/container-seed.ts "$file" "$count" | tail -1)
  local w0 left anonpeak=0 a; w0=$(now); echo "wake: $(curl -s -XPOST http://127.0.0.1:18080/wake)"
  while :; do
    left=$(docker exec -e PGPASSWORD=$PGPASS $PG psql -U lefa_owner -d $DB -tAc "select count(*) from jobs where status in ('queued','running')")
    a=$(stat_mib anon); [ "$a" -gt "$anonpeak" ] && anonpeak=$a
    [ "$left" = 0 ] && break; sleep 0.3
  done
  echo "jobs done in $(python3 -c "print(round($(now) - $w0, 1))")s — anon peak(sampled) ${anonpeak} MiB, cgroup memory.peak $(( $(docker exec lefa-cfbox-worker cat /sys/fs/cgroup/memory.peak) / 1048576 )) MiB (page cache 포함, 컨테이너 시작부터)"
  echo "after: $(curl -s http://127.0.0.1:18080/health)"
  docker exec -e PGPASSWORD=$PGPASS $PG psql -U lefa_owner -d $DB -c "select number, status, part_count, package_key is not null as has_package, failure from revisions order by created_at desc limit $count"
  docker logs lefa-cfbox-worker 2>&1 | tail -$(( count + 3 ))
}
stat_mib() { echo $(( $(docker exec lefa-cfbox-worker sh -c "grep '^$1 ' /sys/fs/cgroup/memory.stat | cut -d' ' -f2") / 1048576 )); }

down() {
  docker rm -f lefa-cfbox-worker $PG $S3 >/dev/null 2>&1 || true
  docker network rm $NET >/dev/null 2>&1 || true
  echo "removed (container · Postgres · RustFS · network — DB $DB went with the Postgres container)"
}

case "${1:-}" in up) up ;; run) shift; run "$@" ;; down) down ;; *) sed -n '2,8p' "$0"; exit 1 ;; esac
