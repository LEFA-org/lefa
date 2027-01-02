# API를 Cloudflare Workers에서 돌리는 이음새

Node 방식(`pnpm dev`, 테스트, E2E, 지금 운영)은 그대로 돌고, Workers(workerd, `nodejs_compat`)는 두 번째 실행 대상이에요. 플랫폼 차이는 아래 이음새 안에만 있고, 라우트 · 액션 · 로더는 어디서 도는지 몰라요.

## 진입점
| 파일 | 역할 |
|---|---|
| `apps/api/src/app.ts` | Hono 앱 (두 플랫폼 공통). 화면 데이터 읽기는 `loaders-map.ts`의 정적 목록 |
| `apps/api/src/server.ts` | Node 진입점 (`serve`, 직접 실행 확인). 테스트도 이 파일의 default를 써요 |
| `apps/api/src/worker.ts` | Workers 진입점. `BUCKET`(R2)이 있으면 파일 저장소를 R2로, `JOBS_QUEUE`가 있으면 작업 깨우기를 Queue로 꽂아요. `scheduled`(Cron)는 끝나지 않은 업로드를 치워요 |
| `apps/api/wrangler.jsonc` | **API Worker `lefa-api`의 설정**: Hyperdrive `HYPERDRIVE`(로컬은 `localConnectionString`, id는 6단계에서 TBD) · R2 `BUCKET`(버킷 `lefa-files`) · Queue producer `JOBS_QUEUE`(`lefa-jobs`, 메시지 `{ jobId }`) · `workers_dev=false`, 라우트 없음 · Cron `17 * * * *` |
| `apps/api/wrangler.check.jsonc` | 번들 확인용 설정이에요(운영 설정이 아니에요). `pnpm --filter @lefa/api size:cloudflare` |

새 loader를 추가하면 `pnpm --filter @lefa/api loaders:map`을 돌려요. 안 돌리면 `test/loaders-map.test.ts`가 실패해요.

## `#platform/*` (package.json `imports`)
`workerd` 조건이면 `*.workers.ts`가, 아니면 Node 구현이 들어와요(wrangler · esbuild는 `workerd` 조건을 켜요). `test/platform-parity.test.ts`가 두 구현의 내보내기가 같은지 봐요.

| 이음새 | Node | Workers |
|---|---|---|
| `#platform/links-fetch` | 이름을 풀어 확인한 주소로만 접속(DNS 고정), `node:net` BlockList | `fetch` + DNS-over-HTTPS(A · AAAA 모두), 리다이렉트는 `manual`로 받아 `lib/links.ts`가 매번 다시 확인, 같은 표(`lib/ip-ranges.ts`) |
| `#platform/og-image` | `lib/og-image.ts` (sharp) | `OgUnavailable` → 라우트가 501. 나중에 서비스 바인딩으로 컨테이너가 그리고 R2에 캐시 |
| `#platform/mail-smtp` | nodemailer | 던져요(SMTP 소켓이 없어요). `MAIL_PROVIDER=http`를 써요 |
| `#platform/mail-log` | `outbox.log` | 아무것도 안 해요(서버 로그만) |
| `#platform/yauzl` | yauzl | 던져요(ZIP은 워커가 읽어요) |

## DB 연결 (`lib/db.ts`)
- Node: 프로세스에 연결 하나(전과 같아요).
- Workers: 요청마다 새 클라이언트(`max: 5`), 주소는 `env.HYPERDRIVE.connectionString`, 요청이 응답 뒤 일(`runInBackground`)까지 끝나면 닫아요. 호출하는 코드는 그대로 `db`를 써요.
- Hyperdrive 설정은 **쿼리 캐시를 꺼서** 만들어요(`wrangler hyperdrive create … --caching-disabled`). 쓰고 바로 읽는 화면이 오래된 답을 보면 안 돼요.
- `fetch_types`는 기본(켬)으로 뒀어요. 끄면 `text[]` · `uuid[]` 열이 raw SQL에서 문자열로 와요. 요청마다 한 번 더 왕복하는 비용은 지연을 재 보고 정해요.
- **배치:** `wrangler.jsonc`의 `placement.region`으로 API Worker를 DB 옆(`aws:ap-northeast-2`)에서 돌려요. 접속자에 가까운 거점에서 돌면 DB 왕복마다 태평양을 건널 수 있어요. 웹 Worker는 접속 거점에서 그대로 돌아요.

## 작업 깨우기 (`@lefa/pipeline/enqueue`)
`enqueue`는 항상 `jobs`에 행을 넣어요(원본). 깨우기는 트랜잭션이 **커밋된 뒤**에 보내요(롤백이면 안 보내요, savepoint 롤백은 그 몫만 버려요). 깨우는 방법은 주입해요: Node 기본은 `pg_notify('lefa_jobs')`, Workers는 `queueWaker(env.JOBS_QUEUE, runInBackground)`. 깨우기를 놓쳐도 일은 표에 있어요. `test/job-wake.int.test.ts`가 넣은 작업 수 == 보낸 깨우기 수와 롤백을 확인해요.

## 응답 뒤 일, 요청 사이에 나누면 안 되는 것
- 응답 뒤에 끝까지 해야 하는 일은 `runInBackground(promise)`(`request.ts`). Workers에서는 `waitUntil`, Node에서는 그냥 돌아요.
- Promise · 큐는 요청 사이에 나눌 수 없어요(workerd). 값만 캐시(`Map<키, 값>`)하고, 도는 중인 일은 `singleFlight` · `sharedState`(`lib/shared-state.ts`)로 Workers에서는 요청 안에서만 묶어요. Node는 전과 같이 프로세스에 하나예요.

## 메일 (`lib/outbox.ts`)
`MAIL_PROVIDER=log`(기본) · `smtp`(Node) · `http`. Cloudflare Email Service는 아직 **베타**(공개 베타, 2026-04-16 이후 GA 공지 없음, 2026-11-24 무료 플랜 확대)라 기본으로 삼지 않았어요. `http`는 `MAIL_HTTP_KEY`(Bearer) · `MAIL_FROM`이 필요하고 본문은 `{ from, to, subject, text }` JSON이에요. 기본 주소는 Resend(`https://api.resend.com/emails`)이고 `MAIL_HTTP_URL`로 바꿔요. 제공처는 주인이 정해요.

## 접속자 IP
Workers에서는 `cf-connecting-ip`만 믿어요(`lib/client-ip.ts`). Node는 웹 서버가 정한 `x-forwarded-for` 첫 값이에요.

## 번들 확인
- `pnpm --filter @lefa/api size:cloudflare` — `wrangler deploy --dry-run`으로 압축 크기를 봐요.
- `pnpm --filter @lefa/api workers:report` — 번들이 아직 `node:fs` · `node:stream`을 가져오는 파일(저장소 이음새가 끝나야 없어지는 것)을 나열해요.
- `test/workers-bundle.test.ts` — `child_process` · `os` · `net` · `dns` · `http(s)` · sharp · nodemailer · Ajv 컴파일러 · yauzl이 번들에 들어오면 실패해요.
- 실제 workerd에서 도는 것은 `wrangler dev --config wrangler.check.jsonc --local`(Hyperdrive `localConnectionString`)로 확인해요.

## 로컬에서 웹 + API를 같이 돌려 확인하기 (계정 필요 없음)
`node scripts/cf-local-check.mjs` — 임시 DB(`lefa_test_cfapi`, 주인 DB 이름은 거절)에 마이그레이션하고, `wrangler dev` 두 개(API 3950 · 웹 3150)를 띄워 가입 · 로그인 · 작품 · 사진 · 큰 업로드 · 내려받기 · 지우기 · 데이터 내려받기 요청(jobs 표 + Queue) · 정리 Cron · 접속자 IP를 HTTP로 확인하고 끝에 내려요.
웹 Worker의 `API_ORIGIN`을 막힌 포트로 두므로 통과하면 서비스 바인딩으로 돈 거예요. Queue 소비자는 점검 전용 probe(`scripts/cf-local/queue-probe`)가 받아 로그에 남겨요 — 운영 소비자는 워커 컨테이너(5단계)예요.
직접 띄우려면: API는 `cd apps/api && CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE=postgres://lefa_owner:local@127.0.0.1:54329/<임시 DB> pnpm exec wrangler dev --local --persist-to <폴더>`, 웹은 `apps/web/README-cloudflare.md`.

## 웹 Worker → API Worker (서비스 바인딩)
웹 Worker(`apps/web/wrangler.jsonc`)의 `services: [{ binding: "API", service: "lefa-api" }]`. `/api` · `/files` · `/robots.txt` 같은 넘기기와 화면(SSR) 로더가 모두 이 바인딩으로 API를 불러요(바인딩이 없으면 `API_ORIGIN`으로 fetch — Node API). API Worker는 공개 주소가 없어요.
- **접속자 IP**: 웹 진입점이 `cf-connecting-ip`에서 한 값을 정해 `x-forwarded-for`와 `cf-connecting-ip`에 같이 넣어 넘기고, 요청에 적혀 온 `x-forwarded-for` · `x-real-ip` · `forwarded` · `true-client-ip` · `cf-connecting-ip`는 버려요. API는 Workers에서 `cf-connecting-ip`만 믿으므로(`lib/client-ip.ts`) 그 머리를 쓸 수 있는 것은 웹 Worker뿐이어야 해요 — 그래서 API에 공개 주소를 만들면 안 돼요. (로컬 `wrangler dev`는 엣지가 없어 클라이언트가 보낸 `cf-connecting-ip`가 그대로 통해요 — 로컬만.)

## 큰 업로드 (조각) — 20MB를 넘을 수 있는 웹 업로드
Workers는 요청 본문(Pro 100MB)과 메모리(128MB) 한도가 있어서 한 요청으로 받지 않아요. 서명 URL은 쓰지 않아요 — 로그인한 API Worker가 R2 **바인딩** multipart로 조각을 받아요. 같은 코드가 Node에서는 로컬 디스크로 돌아요(`Storage.multipart`: local · s3 · r2 모두 구현, 같은 계약 시험).

| 단계 | 요청 (모두 로그인 + `x-lefa-rpc: 1`) | 서버가 하는 일 |
|---|---|---|
| 열기 | `POST /api/uploads { name, type, size, purpose?, importId? }` | 확장자로 종류를 정하고 크기 상한을 봐요. **키는 서버가** (`uploads/<사용자>/<id>/file`) 정하고 R2 multipart를 열어요. 상태는 `uploads/<사용자>/<id>/state.json` 한 객체 — **DB 마이그레이션 없음 · 서명 토큰 없음** (사용자 id가 경로에 있어 남의 업로드는 찾을 수도 없어요). 한 사람이 시간당 열 수 있는 횟수 제한 |
| 조각 | `PUT /api/uploads/:id/parts/:n` (본문 그대로, Content-Length 필수) | 길이가 서버가 정한 값과 정확히 같아야 해요 (마지막 빼고 `partBytes`, 마지막은 남는 만큼 — R2 규칙). 본문 스트림을 그대로 `uploadPart`에 넘겨 메모리를 쓰지 않아요 |
| 끝내기 | `POST /api/uploads/:id/complete { parts }` | 조각 목록 확인 → 이어 붙이기 → **크기가 처음 말한 값과 같은지, 앞 바이트가 확장자와 맞는지(ZIP·`.io` = `PK\x03\x04`, PDF, MP4/MOV, WebM)** 다시 봐요. 안 맞으면 객체를 남기지 않아요 |
| 쓰기 | 액션 요청의 FormData 값 `lefa-upload:<id>` | 서버가 **내 끝난 업로드**일 때만 `File`처럼 바꿔 끼워요(`StoredFile` — 읽을 때 저장소에서 가져와요). 액션 코드는 그대로예요. 액션이 끝나면 그 업로드는 지워요 |
| 가져오기 압축 | `purpose: "import-archive"` | 파일이 곧장 `imports/<작업>/archive-<8자>.zip`으로 가고(복사 없음) 끝낼 때 `import_jobs.stats.archives`에 올라가요 (`routes/import-archive.ts`의 한 요청 방식도 그대로 있어요) |

브라우저(`apps/web/src/lib/big-upload.ts`)는 액션을 부를 때(`lib/api` `call`, `lib/media/upload` `rpcUpload`) 파일 크기의 합이 `inlineTotalBytes`를 넘으면 큰 것부터 조각으로 올리고 요청에는 참조만 실어요. 가져오기 압축은 `Bits.tsx`의 `uploadArchive`가 같은 기준으로 골라요.
설정은 **`apps/api/src/lib/big-upload-config.ts`**(조각 크기 8MiB · 인라인 합계 20MB · 종류별 상한 · 정리 나이 등, 모두 TBD 표시) 한 곳이에요. 상한은 각 경로의 기존 한도(모델 64MB · 동영상 100MB · PDF 50MB · 음원 25MB · 사진 20MB · 압축 4GB)와 같아요(`test/big-upload.int.test.ts`가 맞춰 봐요).
- **끝나지 않은 업로드 정리**: `lib/big-upload.ts`의 `sweepUploads` — `staleMs`(24시간, `UPLOADS_STALE_MS`로 줄일 수 있어요)보다 오래된 `state.json`의 폴더(열려 있던 조각 올리기는 먼저 버려요)와 로컬 디스크의 임시 조각 폴더를 지워요. API Worker의 Cron(`scheduled`)과 Node 워커의 5분 정리(`apps/worker/src/sweep.ts`)가 불러요. R2는 끝내지 않은 조각 올리기를 7일 뒤 스스로 지우므로, 6단계에서 버킷 규칙 `uploads/` 1일 만료를 더하면 이중으로 안전해요(`wrangler r2 bucket lifecycle add lefa-files --name uploads-1d --prefix uploads/ --expire-days 1`).
- **한계 (TBD)**: 받은 파일을 메모리에 올려 검사하는 액션(사진 · 동영상 · 모델 · PDF)은 파일 하나 최대 100MB라 Workers 128MB 안에서 돌지 확인이 필요해요 — 로컬 workerd는 메모리 한도를 강제하지 않아 점검 스크립트로는 못 재요. Media Lab "계정에 보관"(`saveOutput`, 파일 200MB까지)은 100MB 위를 조각으로 열지 않아요.
- **Litor 업로드 3경로**(`/api/litor/v1`의 revisions · media · instructions)는 이번에 하지 않았어요(Litor 배포 때 따로).

## 서버 DB · 파일 덤프 (받기 · 복원)

서버 SSH는 Deploy 러너만 닿아요. 저장소가 공개라 아티팩트는 로그인한 누구나 받을 수 있으니, `db-dump` · `storage-dump`는 받는 사람의 인증서(`dump_cert`) 없이는 실패하고 암호화한 파일만 아티팩트(1일 보관)로 올려요.

```bash
# 1. 한 번 쓸 키를 만든다 (저장소 밖에)
D="$(mktemp -d)"
(umask 077; openssl req -x509 -newkey rsa:3072 -nodes -subj /CN=lefa-dump -days 2 -keyout "$D/key.pem" -out "$D/cert.pem")
# 2. 실행하고 받는다 (파일이면 mode=storage-dump)
gh workflow run deploy.yml --ref main -f mode=db-dump -f dump_cert="$(base64 < "$D/cert.pem" | tr -d '\n')"
gh run download <run-id> -D "$D"
# 3-a. DB 복원 — 평문 덤프를 파일로 만들지 않고 바로 넣는다 (TARGET_DATABASE_URL = 받는 DB)
openssl cms -decrypt -binary -inform DER -inkey "$D/key.pem" -in "$D"/lefa-db-dump-*/lefa-db.dump.cms \
  | pg_restore --no-owner --no-privileges --clean --if-exists --single-transaction -d "$TARGET_DATABASE_URL"
# 3-b. 파일 — 빈 폴더에 풀고, 상대 경로를 키 그대로 R2(lefa-files)에 올린다
openssl cms -decrypt -binary -inform DER -inkey "$D/key.pem" -in "$D"/lefa-storage-dump-*/lefa-storage.tar.gz.cms | tar -xz -C <빈 폴더>
# 4. 끝나면 키와 받은 파일을 지운다
rm -rf "$D"
```

`--clean`은 받는 DB의 같은 이름 테이블을 지우고 다시 만들어요. `--single-transaction`이라 중간에 실패하면 아무것도 바뀌지 않아요.

## BrickLink 시세 (2026-12-26 운영에 넣은 값)

| 어디에 | 값 |
|---|---|
| Worker 시크릿 (lefa-api) | `BRICKLINK_CONSUMER_KEY` · `BRICKLINK_CONSUMER_SECRET` · `BRICKLINK_TOKEN` · `BRICKLINK_TOKEN_SECRET` · `BRICKLINK_BASE_URL`(bl-turn Worker 주소) · `BRICKLINK_OFFICIAL_BASE`(official 주소) · `BL_TURN_SECRET`(bl-turn과 같은 값, `~/Downloads/LEFA_bl_turn_secret.txt` 600) · `BRICKLINK_TIMEOUT_MS=30000` · `BRICKLINK_PACE_MS=0` |
| lefa-api `wrangler.jsonc` vars | `MARKET_PROVIDER=bricklink` (원래 none이었다 — var라 시크릿으로 못 바꾸고 설정 파일에서 바꿔 배포했다) |
| bl-turn Worker 시크릿 | `BL_TURN_SECRET` · `REBRICKABLE_API_KEY` |

- 시세 · 색 · 부품 무게는 **공식 API를 먼저** 걷는다(`BRICKLINK_OFFICIAL_BASE`를 채워서). 2026-12-26 기준 Workers 출구 IP에서도 통한다. 공식이 401이 되묻기로 하는 상대는 bl-turn Worker인데, 지금은 AWS WAF 캡차 때문에 통하지 못한다 → `docs/cloudflare-bl-turn.md` 끝의 2026-12-26 실측 참고
- 운영 var(API_ORIGIN · APP_URL · MAIL_* · MEDIA_* · MARKET_PROVIDER)는 각 `wrangler.jsonc`의 `vars`에 적혀 있어요. 값을 바꾸면 설정 파일을 고쳐서 배포해요 (`--keep-vars` 없이 배포하면 파일에 없는 원격 var는 사라져요). 로컬 `wrangler dev`에서는 `--var`로 덮어요
- 운영자 알림 메일 주소 `OPERATOR_EMAIL`(신고 · 문의 접수, `lib/operator-mail`)은 개인 주소라 설정 파일에 적지 않고 `lefa-api`의 시크릿으로 넣어요 (`wrangler secret put OPERATOR_EMAIL`). 없으면 메일을 보내지 않아요.

## 운영 배포 (2026-12-28부터 `lefa.pics`)

`lefa.pics`는 Cloudflare Workers에서 돌아요. 서버(EC2)에는 시세 · 판매자 모사 서버만 남아 있고, `lefa.pics/bl-turn/*`은 웹 Worker가 터널로 그대로 넘겨요. `main`에 머지해도 자동으로 배포되지 않아요.

```bash
# 최신 main에서, Ultima(../ultima)가 빌드된 상태로
(cd apps/api && pnpm exec wrangler deploy)
(cd apps/web && pnpm build:cloudflare && pnpm exec wrangler deploy)
# 작업 워커(컨테이너): docker(colima)가 떠 있어야 해요
scripts/worker-image-context.sh && (cd apps/jobs-runner && pnpm exec wrangler deploy)
```

- 마이그레이션이 있으면 배포 전에 Supabase에 먼저 적용해요 (`DATABASE_URL`은 세션 풀러 주소). 새 표가 생기면 `anon` · `authenticated` 권한이 없는지 확인해요.
- `SERVICE_PHASE=CBT`를 한 번이라도 켠 뒤에는 `0080` 마이그레이션 이전 버전으로 롤백하지 않아요. 옛 코드는 공개 보류(`public_hold`)를 몰라서 보류한 작품이 누구에게나 보여요.
- 단계를 `CBT`에서 `OBT` · `RELEASE`로 바꾸고 몇 분 뒤에, 보류가 빠진 것이 없는지 아래 조회를 돌려요. 결과가 없어야 해요 (주인이 직접 해제한 것은 `audit_log`와 견줘 빼고 봐요).

  ```sql
  with c as (
    select e.id, e.observed_at, e.kept_ids, n.observed_at + interval '10 minutes' as until
    from service_phase_log e
    join lateral (select observed_at from service_phase_log where id > e.id order by id limit 1) n on true
    where e.to_phase = 'CBT' and n.observed_at - e.observed_at > interval '10 minutes'
    order by e.id desc limit 1
  ), recorded as (
    select pu.target_kind, pu.target_id from publications pu, c
    where pu.submitted_at < c.until and greatest(pu.submitted_at, pu.reviewed_at, pu.withdrawn_at) >= c.observed_at
  )
  select 'work' as kind, pr.id from projects pr, c
  where not pr.public_hold and (
    (pr.status = 'published' and pr.id <> all(c.kept_ids) and pr.published_at < c.until)
    or exists (select 1 from recorded r where r.target_kind = 'work' and r.target_id = pr.id))
  union all
  select 'creator', pf.user_id from profiles pf
  where not pf.public_hold and exists (select 1 from recorded r where r.target_kind = 'creator' and r.target_id = pf.user_id);
  ```

- DB 백업은 자동이 아니에요. Supabase 요금제의 백업을 확인하거나 `pg_dump`를 정해 둔 곳에 보관해요.
- 모사 서버: `gh workflow run deploy.yml --ref main -f mode=status`(상태) · `-f mode=bl-turn`(갱신).

## CBT 열기 (`beta.lefa.pics`)

`beta.lefa.pics`와 `BETA_URL`은 세 `wrangler.jsonc`에 들어 있어요. `SERVICE_PHASE=RELEASE`인 동안에는 `beta.lefa.pics`로 들어와도 `lefa.pics`로 옮겨 가요. CBT를 열면 `lefa.pics`에는 랜딩과 승인된 작품만 남고, 작업 화면은 `beta.lefa.pics`에서 승인한 테스터만 써요.

1. Google Cloud Console의 OAuth 클라이언트에 승인된 리디렉션 URI `https://beta.lefa.pics/api/auth/google/callback`을 더해요. 기존 주소는 그대로 둬요.
2. Resend에서 `lefa.pics` 발신 도메인이 확인(verified) 상태인지 봐요. 메일로 가입한 테스터는 확인 메일을 받아야 들어올 수 있어요.
3. `apps/api/src/lib/cbt-config.ts`의 `retentionDays` · `contact` · `consentVersion`을 채워요. `retentionDays`와 `contact`가 비어 있으면 대기 신청이 닫혀요. 개인정보 처리방침에도 대기 신청과 참여 회수 기록을 적어요.
4. 운영 DB에서 운영자 계정의 `users.role`이 `staff`인지 확인해요. 테스터는 운영자만 승인할 수 있어요.
5. 세 `wrangler.jsonc`의 `SERVICE_PHASE`를 모두 `CBT`로 바꿔 머지해요.
6. 마이그레이션을 Supabase에 먼저 적용한 뒤, 위 "운영 배포" 순서(api → web → jobs-runner)로 배포해요.
7. `https://beta.lefa.pics/ops/access`에서 테스터의 메일을 승인해요. 초대 메일은 자동으로 나가지 않으니 주소를 직접 알려 줘요.

CBT를 한 번 켠 뒤에는 게시한 작품에 공개 보류가 걸리고, `0080` 이전 버전으로 롤백할 수 없어요.
