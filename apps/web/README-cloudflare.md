# 웹(SSR)을 Cloudflare Workers에서 돌리기 (두 번째 실행 대상)

설계: `~/Downloads/LEFA-cloudflare-이전-설계.md` 1단계. 이 대상은 `LEFA_TARGET=cloudflare`일 때만 켜져요.
`pnpm dev` · `pnpm build` · `server.mjs` · 배포 · E2E는 그대로예요(Node 대상).

## 로컬에서 돌려 보기 (Cloudflare 계정 · 로그인 필요 없음)

```sh
# 1) API를 평소처럼 띄워요 (예: 3120)
DATABASE_URL=… API_PORT=3120 pnpm --filter @lefa/api exec tsx src/server.ts
# (API Worker를 쓰려면 docs/cloudflare-api-workers.md — 웹 Worker는 서비스 바인딩 API(lefa-api)가 있으면 그것으로 부르고, 위처럼 Node API로만 돌려 볼 때는 아래 --var API_ORIGIN_ONLY:1을 더해요)
# 2) Workers 빌드 → build-cf/ (Node 빌드의 build/와 섞이지 않아요)
cd apps/web && pnpm build:cloudflare
# 3) 로컬 workerd로 실행 (웹 3940). API 주소는 --var로 넘겨요 (기본값은 wrangler.jsonc의 http://127.0.0.1:3100)
WRANGLER_SEND_METRICS=false pnpm dev:cloudflare --port 3940 --var API_ORIGIN:http://127.0.0.1:3120 --var API_ORIGIN_ONLY:1
# 번들 크기 (올리지 않아요)
pnpm size:cloudflare
```

코드를 고치면 2)를 다시 해요 (`vite dev`의 HMR 경로는 쓰지 않아요).

## 파일

| 파일 | 하는 일 |
|---|---|
| `workers/app.ts` | Worker 진입점. server.mjs와 같은 일: API 넘기기, 클라이언트 IP, 보안 헤더 |
| `workers/client-ip.ts` | IP 정하기. `cf-connecting-ip` 하나만 믿고 `x-forwarded-for` 등은 읽지 않아요 |
| `workers/security-headers.ts` | `security-headers.mjs`(원본)의 값을 응답에 붙여요 |
| `wrangler.jsonc` | 이름 · 호환 날짜 · `nodejs_compat`(`process.env.API_ORIGIN`을 읽어요) · `API_ORIGIN` 기본값 |
| `vite.config.ts` | `LEFA_TARGET=cloudflare`일 때만 `@cloudflare/vite-plugin`과 `_headers` 생성 플러그인을 올려요 |
| `react-router.config.ts` | 같은 조건에서 출력 폴더를 `build-cf/`로, 서버 진입점을 `renderToReadableStream`으로 |

## Node 대상과 같은 점 · 다른 점

- **보안 헤더**: 화면(SSR)과 API 넘기기 응답은 Worker가, 정적 파일은 빌드가 만든 `build-cf/client/_headers`가 붙여요. 값은 둘 다 `security-headers.mjs` 하나에서 와요(Workers의 `_headers`는 Worker가 만든 응답에는 적용되지 않아서 둘로 나뉘어요).
- **오래 캐시**: `/assets/*`는 `public, max-age=31536000, immutable` (`_headers`).
- **클라이언트 IP** (API로 넘길 때): `cf-connecting-ip`에서 정한 값 하나를 `x-forwarded-for`와 `cf-connecting-ip` 두 머리에 넣고 요청에 적혀 온 IP 머리는 모두 버려요 (API Worker는 `cf-connecting-ip`만 믿어요). Node는 "루프백일 때만 `cf-connecting-ip`, 아니면 소켓 주소"예요. Workers에는 소켓과 앞단 프록시가 없고 Cloudflare 엣지가 `cf-connecting-ip`를 항상 덮어써요. 그래서 이 값만 믿고(없거나 IP가 아니면 `unknown`) 요청에 적혀 온 `x-forwarded-for` · `x-real-ip` · `forwarded` · `true-client-ip`는 버려요. 로컬 `wrangler dev`에는 엣지가 없어서 클라이언트가 보낸 `cf-connecting-ip`가 그대로 통해요(로컬에서만).
- **API 부르기**: `wrangler.jsonc`의 서비스 바인딩 `API`(→ Worker `lefa-api`, `apps/api/wrangler.jsonc`)가 있으면 화면(SSR) 로더와 아래 넘기기가 모두 그 바인딩으로 가요(API Worker는 공개 주소가 없어요). `API_ORIGIN_ONLY=1`이면 바인딩을 쓰지 않고 `API_ORIGIN`으로만 fetch해요 (Node API로 돌려 볼 때). 점검: `node scripts/cf-local-check.mjs`
- **/api · /files · /robots.txt · /sitemap.xml · /out · /og · /i**: Worker가 API로 넘겨요 (바인딩이 없으면 `API_ORIGIN`으로 fetch)(server.mjs와 같은 메서드 규칙). **운영(6단계)**에서는 이 경로를 Worker가 받지 않고 엣지 라우팅(도메인 경로 규칙 · API Worker)으로 API에 바로 보낼 계획이에요. Worker의 넘기기는 라우팅이 정해지기 전의 대체 경로예요.
- **정적 파일**: `build-cf/client`를 Workers assets가 Worker보다 먼저 답해요. `public/`의 파일도 거기 들어가요.

## 알아 둘 것

- `@cloudflare/vite-plugin`은 **1.72.x에 묶었어요.** 현재 `latest`인 2.x는 `wrangler.jsonc`를 읽지 않고 `cloudflare.config.ts`와 `cf` CLI(`cf dev` · `cf deploy`)를 쓰며 wrangler로는 배포할 수 없어요(공식 문서는 v2를 베타로 안내해요). 2.x로 옮기는 일은 6단계(배포 파이프라인) 전에 따로 정해요.
- Worker 번들은 gzip 약 2.5MB예요(무료 플랜 3MB · 유료 10MB 한도 안). 크기를 더 줄이려면 SSR이 `@api/lib/*`로 끌어오는 코드를 나눠야 해요.
- 개발 서버(`vite dev`)와 `react-router dev`는 이 대상으로 쓰지 않아요.
