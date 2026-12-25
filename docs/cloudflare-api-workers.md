# API를 Cloudflare Workers에서 돌리는 이음새

Node 방식(`pnpm dev`, 테스트, E2E, 지금 운영)은 그대로 돌고, Workers(workerd, `nodejs_compat`)는 두 번째 실행 대상이에요. 플랫폼 차이는 아래 이음새 안에만 있고, 라우트 · 액션 · 로더는 어디서 도는지 몰라요.

## 진입점
| 파일 | 역할 |
|---|---|
| `apps/api/src/app.ts` | Hono 앱 (두 플랫폼 공통). 화면 데이터 읽기는 `loaders-map.ts`의 정적 목록 |
| `apps/api/src/server.ts` | Node 진입점 (`serve`, 직접 실행 확인). 테스트도 이 파일의 default를 써요 |
| `apps/api/src/worker.ts` | Workers 진입점. `JOBS_QUEUE` 바인딩이 있으면 작업 깨우기를 Queue로 꽂아요 |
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
