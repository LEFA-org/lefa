# 작업 워커를 Cloudflare Containers에서 돌리는 방법

지금의 작업 워커(`apps/worker`)를 컨테이너 하나로 옮겨요. Node 방식(`pnpm dev`, 테스트, E2E, `scripts/deploy.sh`)은 그대로고, 컨테이너는 **두 번째 실행 방법**이에요.

## 구성
| 조각 | 위치 | 하는 일 |
|---|---|---|
| 이미지 | `apps/worker/container/Dockerfile` | 워커 + API 코드 + `litor-pack`(리눅스 빌드) + LDraw 라이브러리. **linux/amd64** (Cloudflare Containers는 amd64만) |
| 진입점 | `apps/worker/src/container.ts` | HTTP로 깨우고 상태를 알린다. 표(`jobs`)가 빌 때까지 처리. `main.ts`(LISTEN · 타이머)는 그대로 |
| 러너 Worker | `apps/jobs-runner` (`lefa-jobs-runner`) | 컨테이너(Durable Object `JobsContainer`)를 소유. Queue `lefa-jobs` 소비자 + Cron |
| 확인 도구 | `scripts/worker-image-context.sh`, `scripts/worker-container-check.sh` | 빌드 컨텍스트 모으기, 로컬 Postgres(TLS) · S3 흉내로 변환까지 확인 |

컨테이너 HTTP (포트 8080, 러너 안에서만 닿아요):
- `GET /health` → `{ busy, draining, tasks, current, processed, … }`
- `POST /wake` → 처리 시작(이미 돌면 그대로). Queue 소비자가 부른다
- `POST /tick` `{ "tasks": ["mail","sweep","catalog"], "drain": true }` → 주기 작업(`notify-mail.ts` · `sweep.ts`) + 훑기. Cron이 부른다
- `WORKER_EXIT_WHEN_EMPTY=1` → HTTP 없이 표를 비우고 프로세스를 끝낸다(한 번 돌리기 · 시험)

## 깨우기와 잠들기
- Queue 메시지(`{jobId}`)는 "일이 생겼다"는 신호예요. 소비자는 메시지가 몇 개든 컨테이너를 **한 번** 깨우고 바로 ack해요. 깨우지 못하면 10초 뒤 다시(최대 5번).
- 컨테이너는 `claim`이 빌 때까지 처리하고, 재시도 대기 · 잠금 기한이 90초 안에 오는 작업이 있으면 기다렸다 이어서 해요. 더 먼 것은 Cron이 깨워요.
- 재우기: 러너의 `sleepAfter`(기본 2분, `JOBS_RUNNER_SLEEP_AFTER`)가 지나면 `onActivityExpired`가 `/health`를 보고, **처리 중이면 그냥 둬요**(그래서 `sleepAfter`는 가장 긴 작업보다 길 필요가 없어요). 아니면 SIGTERM — 컨테이너는 도는 작업을 끝내고 나가요.
- Cron은 한 시간에 한 번(`17 * * * *`): 청소 + 메일 + 훑기. **더 자주 부르면 컨테이너가 못 자요** — 깨어 있는 컨테이너에 요청을 보낼 때마다 `sleepAfter`가 다시 시작해요. 새 작업은 Queue가 바로 깨우고, 알림 메일 · 놓친 깨우기 · 먼 재시도는 최대 1시간 늦어요(TBD).
- 죽거나 잠든 도중: `jobs.claim`이 `running`인 채 10분 넘게 갱신되지 않은 작업을 다시 가져가요(처리 중에는 1분마다 갱신). 즉 **죽은 컨테이너의 작업은 최대 10분 + Cron 간격(최대 1시간) 뒤에 다시 잡혀요**. 변환(`convertRevision`)은 `converting`에서 이어서 다시 돌아요.

## 환경 변수
러너 Worker의 문자열 vars · secrets가 **전부** 컨테이너 환경으로 넘어가요(`JOBS_RUNNER_*`만 빼고). `wrangler secret put <이름>` 또는 `wrangler.jsonc`의 `vars`.

| 이름 | 비고 |
|---|---|
| `DATABASE_URL` | 직접 접속(Hyperdrive 못 씀). 공개 TLS: `?sslmode=require`. DB 제공처가 고정 IP 허용 목록 없이 받아야 해요 |
| `STORAGE_DRIVER=s3`, `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_REGION`(기본 auto) | R2의 S3 호환 API. **컨테이너 전용 키**(버킷 읽기·쓰기만) |
| `LEFA_ENV=production`, `NODE_ENV=production`, `APP_URL`(https), `API_ORIGIN` | `assertEnv('worker')`가 빠지면 못 뜨게 해요 |
| `MAIL_PROVIDER=http`, `MAIL_HTTP_KEY`, `MAIL_FROM`(, `MAIL_HTTP_URL`) | 알림 메일 (Node SMTP는 컨테이너에서 쓰지 않아요) |
| 기능 스위치 · 외부 키 | `MEDIA_*`, `PHOTO_MODE`, `COMMERCE_ENABLED`, `AI_PROVIDER`+`GEMINI_API_KEY`, `BRICKLINK_*`, `MARKET_PROVIDER`, `REBRICKABLE_API_KEY` … 워커가 돌리는 작업이 읽는 것은 API와 같아요 (`.env.example`) |
| `JOBS_RUNNER_SLEEP_AFTER` | 러너 자신의 설정 (예: `10m`). 컨테이너로는 안 넘어가요 |
| `JOBS_RUNNER_CRON_TASKS` | 러너 자신의 설정. Cron이 시킬 주기 작업(기본 `sweep,mail`). lefa.pics 전환 전까지 `mail`: DB가 옛 서버의 복사본이라 청소가 R2에 옮긴 새 파일을 "안 쓰는 파일"로 보고 지울 수 있어요. 전환 때 DB를 먼저 맞추고 파일을 옮긴 뒤 지우세요 |
| 이미지에 이미 있어요 | `LDRAW_DIR=/opt/ldraw`, `LITOR_PACK_BIN=/usr/local/bin/litor-pack`, `PORT=8080` |

## 이미지 만들기
```bash
scripts/worker-image-context.sh            # build-cf/worker-image 에 lefa 일부 + litor 소스 (litor는 읽기만)
docker build --platform linux/amd64 -t lefa-worker:local build-cf/worker-image
```
- litor 위치는 `LITOR_DIR`(기본: 저장소 루트의 `litor` 링크). `target/`과 LDraw는 복사하지 않아요.
- LDraw는 `scripts/deploy.sh`와 같은 곳(`library.ldraw.org/.../complete.zip`)에서 이미지를 빌드할 때 받아 `parts` · `p` · `LDConfig.ldr`만 남겨요(`LDRAW_URL`로 바꿔요).
- 웹 · Ultima는 이미지에 들어가지 않아요(워커는 `apps/api/src`의 코드만 쓴다).
- **부품 카탈로그**(`catalog/ldraw.json`)는 저장소(R2)에 있어야 부품 화면이 떠요. 컨테이너가 시작하면서, 카탈로그가 없거나 지금 이미지의 LDraw와 다른 라이브러리로 만든 것이면(`catalog/ldraw.stamp`로 비교) 다시 만들어 올려요.
- **새 부품 반영:** 작업 워커를 다시 배포하면 돼요. 빌드할 때 LDraw 공식판이 바뀌었으면 다시 받고, 컨테이너가 깨어나면서 카탈로그도 새로 만들어요. 한 달에 한 번쯤이면 충분해요. `.io` 파일의 Studio 전용 새 부품은 파일에 든 모양으로 바로 보여요.

## 로컬에서 확인
```bash
colima start --cpu 4 --memory 8 --disk 60 --vm-type vz --vz-rosetta   # amd64 이미지를 Rosetta로
scripts/worker-container-check.sh up                                    # Postgres(TLS, DB lefa_test_cfbox) + RustFS(S3) + 마이그레이션
scripts/worker-container-check.sh run [샘플.mpd] [개수]                 # 변환 작업을 넣고 깨워 ready까지, 시간 · 메모리
scripts/worker-container-check.sh down
```
러너까지 로컬 컨테이너로 (docker 필요):
```bash
cd apps/jobs-runner
# .dev.vars (git에 안 올라가요): DATABASE_URL=…host.docker.internal… S3_*… JOBS_RUNNER_DEV_ROUTES=1 JOBS_RUNNER_SLEEP_AFTER=20s
WRANGLER_DOCKER_HOST=unix://$HOME/.colima/default/docker.sock pnpm exec wrangler dev --port 8799
curl -XPOST 'localhost:8799/__dev/enqueue?jobId=x'          # Queue → 소비자 → 컨테이너 깨우기
curl 'localhost:8799/cdn-cgi/handler/scheduled?cron=17+*+*+*+*'   # Cron
curl localhost:8799/__dev/health
```
`/__dev/*`는 `JOBS_RUNNER_DEV_ROUTES=1`일 때만 열려요(운영 설정에는 없어요). 시험이 끝나면 `colima stop`.

## 아직 안 한 것 (6단계)
계정 연결, 이미지 푸시(`wrangler deploy`), 비밀 값 넣기, API Worker의 Queue 생산자(`lefa-jobs`) 연결, 컨테이너 인스턴스 크기 확정, 배포 파이프라인.
