# lefa-bl-turn — 시세 · 판매자 조회 모사 서버의 Cloudflare Workers판

`apps/bl-turn` (Worker 이름 `lefa-bl-turn`). 주인의 모사 서버(`bricklink_turn_api`: playwright-core + 로컬 Chrome)를 **Cloudflare Browser Run 바인딩**으로 옮긴 것이에요.
lefa 코드는 `BRICKLINK_BASE_URL`만 이 Worker로 바꾸면 돼요 (요청 · 응답 모양은 모사 서버와 같아요). **이 브랜치에서는 BrickLink도 Cloudflare도 부르지 않았어요** — 아래 "확인하는 법"은 주인이 직접 실행해요.

## 옮긴 경로 (lefa가 실제로 부르는 것 전부)

| 경로 | 읽는 곳 | 브라우저 | 캐시(TTL) |
|---|---|---|---|
| `GET /items/PART/{부품}/price?color_id&guide_type&new_or_used&currency_code` | `catalogPG.asp?P=…&colorID=…` (요약 표 4개) | 탭 1번 | 30분 · 없음 24시간 |
| `GET /items/PART/{부품}/colors` | `v2/catalog/catalogitem.page?P=…` 의 Color Info | 탭 1번 | 7일 |
| `GET /items/PART/{부품}/lots?color_id&new_or_used&ship_to&currency_code&limit` | `/ajax/clone/catalogifs.ajax` — **페이지 안 fetch** | 탭 1번 (idItem을 모를 때만 카탈로그 페이지 +1) | 30분 |
| `GET /sellers/{판매자}/shipping?ship_to&currency_code` | `store.bricklink.com` 의 `policy.ajax` + 매장 HTML — **페이지 안 fetch** | 탭 1번 | 24시간 |
| `GET /items/PART/{부품}/images/{색}` | `img.bricklink.com` HEAD | 없음 | 7일 |
| `GET /health` · `GET /usage` | — | 없음 | — |

앞에 `/api/store/v1` · `/store/v1` · 접두 없음 모두 받아요. 응답은 `{ meta: { code, message, description }, data }`. 품번 매핑(Rebrickable, `REBRICKABLE_API_KEY`가 있을 때)과 `x-bl-turn-source`(`upstream`/`cache`/`cache-stale`) · `x-bl-turn-cached-at` 머리도 그대로예요.

**못 옮긴 것**: `/rebrickable/moc/{…}` (MOC 가져오기) — lefa가 부르지 않고 사람이 통과한 Cloudflare 자격(`RB_CF_CLEARANCE`)이 필요해서 뺐어요. 그 밖에 빠진 경로는 없어요.
**바뀐 점**: 색 목록을 `catalogItem.asp` 대신 `catalogitem.page`(주인이 Browser Run으로 렌더링을 확인한 페이지)의 Color Info 탭에서 읽어요 — 숫자(그 색의 판매 중 lot 수)와 순서는 같아요. 같은 문서에 `_var_item.idItem`이 있어요.

## 왜 Playwright 바인딩인가 (Quick Actions · Puppeteer 대신)

- **Quick Actions(`/content` 등)로는 못 해요**: lots와 배송 정책은 *WAF를 통과한 같은 출처 탭 안에서 `fetch()`* 를 불러야 해요 (`catalogifs.ajax`, `policy.ajax` — JSON이고 토큰 쿠키가 따라가야 해요). Quick Actions는 문서 하나를 읽고 끝이에요. 바인딩이어야 세션을 이어 쓸 수도 있어요.
- **`@cloudflare/playwright` 1.5.0** (Cloudflare가 Workers용으로 고친 Playwright) 를 골랐어요 — 모사 서버가 이미 playwright-core라서 코드 모양이 그대로 옮겨지고(`goto` · `waitForFunction` · `evaluate` · `route`), `acquire()` + `connect(sessionId)` 로 세션 재사용, `keep_alive`(10초~10분), 동시 연결을 문서가 지원해요(v1.3.0+). Puppeteer 포크도 같은 일을 하지만 요청 막기 API(`setRequestInterception`)와 `waitForFunction` 모양이 달라 옮길 이유가 없었어요.
- 호환 날짜 `2025-09-15` 이상 + `nodejs_compat` 필수 (`wrangler.jsonc`는 `2026-12-01`). 타입은 `@cloudflare/workers-types` 5.20260917 이상이 필요해서 5.x를 써요 (jobs-runner는 4.x 그대로).
- 페이지 안에서 도는 코드는 **글자(식)** 로 넘겨요. wrangler(esbuild)가 함수에 끼우는 `__name` 때문에 `page.evaluate(함수)`가 깨지는 일을 피하려는 거예요.
- 읽기는 `page.content()` 의 **HTML 글자**를 Worker에서 해석해요 (모사 서버는 페이지 안 DOM `innerText`). 그래서 CSS를 막아도 결과가 같고, 해석기(`src/parse.ts`)가 브라우저 없이 시험돼요. 주인이 받아 둔 Quick Action 결과(`result` 필드)와 `page.content()`가 같은 직렬화라는 것은 **아직 못 확인**했어요 (아래 "확인하는 법" 1단계).

### 구조
`Worker`(문 앞: 비밀값 → 경로 해석 → 잘못된 요청은 400) → **Durable Object `BlTurn` 하나("main")**: SQLite에 캐시 · 429 회로 차단 상태 · 브라우저 세션 번호 · 사용량. 하나인 까닭은 TTL · 익명 할당량(IP 단위) · 브라우저 세션이 전 세계에서 한 번만 세어지게 하려는 거예요. 캐시 적중은 DO 안에서 바로 답하고, 읽기는 탭 `CONCURRENCY`(2)개, 시작 간격 `UPSTREAM_INTERVAL_MS`(750ms).

## 접근 제어
공개 주소(`workers_dev: true` → `lefa-bl-turn.<계정>.workers.dev`; 원하면 사용자 도메인 라우트)로 열려요. **`x-bl-turn-key` 머리가 `BL_TURN_SECRET`과 같아야만** 답하고, 아니면 401, 비밀값이 서버에 설정되지 않았으면 전부 503(열어 두지 않아요). `/health` · `/usage`도 같아요. 잘못된 요청(400)은 문 앞에서 걸러 DO를 깨우지 않아요.
lefa 쪽: **`BL_TURN_SECRET`이 설정돼 있고 부탁이 모사 서버(BASE)로 갈 때만** 그 머리를 보내요 (`apps/api/src/lib/bricklink.ts`) — 로컬 Node 모사 서버 · 공식 API에는 안 보내요(시험으로 확인). lefa가 늘 보내는 `Authorization: OAuth …`는 이 Worker가 무시해요.
`BRICKLINK_TIMEOUT_MS`(기본 10000, 그대로)도 새로 생겼어요 — 첫 조회가 WAF 챌린지로 10초를 넘기므로 Workers판에서는 `30000`으로 올려요.

## 사용량 아끼기
- **캐시**: 모사 서버와 같은 TTL(위 표, `PRICE_TTL_MIN` 등 이름 그대로 `vars`로). 상위가 막히면(429 · 챌린지 실패) **오래된 캐시라도** `cache-stale`로 내요 (90일 보관, `STALE_KEEP_DAYS`). 같은 키를 동시에 물으면 한 번만 읽어요.
- **429 회로 차단**: 429를 보면 즉시 잠그고(탭을 열지 않고 503 + `retry-after`), 성공할 때까지 30초 → 60초 → … 최대 15분으로 넓혀요. 상태는 DO 저장소에 있어 다시 떠도 이어져요.
- **세션 재사용**: `acquire(keep_alive)` → `connect(sessionId)`. 세션 번호를 저장해 DO가 다시 떠도 같은 세션에 붙어요 — AWS WAF 토큰 쿠키가 세션 기본 컨텍스트에 남아 이어지는 조회는 챌린지를 다시 풀지 않아요. 탭은 재사용(최대 2개).
- **리소스 차단**: 이미지 · 미디어 · 글꼴 · 스타일시트와 광고 · 분석 호스트는 막아요 (`src/block.ts`). 문서 · 스크립트 · XHR은 안 막아요 — WAF 챌린지가 그 위에서 돌아요. lots의 idItem을 읽으려고 카탈로그 페이지를 열 때는 그 페이지가 스스로 거는 `catalogifs.ajax`도 막아요.
- **조회 한 번의 한도**: `GOTO_TIMEOUT_MS`(45초) 안에 문서가 자리 잡지 않으면 던져요 (로그 · 503, **캐시하지 않아요**). "덜 온 문서"를 없는 부품(404, 24시간 캐시)으로 굳히지 않는 것이 이 서버의 핵심 안전장치예요 (`parse.ts`의 `waiting`).

## 브라우저 시간(= 요금) 재는 법
유료 플랜: 월 **10시간 포함**, 넘으면 **시간당 $0.09**. 요금은 *세션이 열려 있던 시간*(탭 수와 무관, 일 단위 합산 후 월 합계를 정시로 반올림)이에요 — 조회 하나의 시간이 아니에요. 세 가지로 봐요:
1. **조회마다**: 응답 머리 `x-bl-turn-ms`(읽는 데 걸린 시간, 슬롯 대기 포함)와 로그 `[upstream] PG P=… -> ok 3120ms`(탭 사용 시간).
2. **`GET /usage`**: 오늘 · 이번 달의 `lookups` · `busyMs`(탭 사용 합) · `sessions` · `approxSessionHours`(세션이 열려 있던 어림 시간 = 마지막 사용 + `keep_alive` − 연 때). **조회 1건 비용 ≈ `approxSessionHours / lookups` × $0.09.**
3. **정확한 값**: 대시보드 Workers & Pages › Browser Run 페이지, 또는 `playwright.history()`(세션별 시작 · 끝). 위 2번은 어림이에요.

어림 (주인이 확인한 Quick Action 대기 8~12초를 근거로 한 **가정**이에요, 실측 아님):
- 맨 처음 조회(세션 새로 + WAF 챌린지) ≈ 10초, 이어지는 조회 ≈ 2~4초. 조회가 드물면(30초 이상 간격) 매번 ≈ 10초 + `keep_alive` 30초 ≈ 40초 ≈ $0.001 → 월 10시간 포함분이 **약 900건**.
- 구매 계획처럼 몰려서 부르면(탭 2개, 건당 세션 시간 ≈ 1.5~2초) 포함분 10시간이 **약 2만 건** 이상.
- `BROWSER_KEEP_ALIVE_MS`(30초, 10초~10분)는 드문 조회의 꼬리(과금)와 WAF 재통과(약 8초) 사이의 균형이에요. 드문 조회가 많으면 10~15초로 줄이세요.

## 배포 전에 필요한 것 (주인이)
| | |
|---|---|
| Cloudflare 계정 | **Workers Paid** (Browser Run 월 10시간 · Durable Object SQLite 포함). Free는 하루 10분 · 새 브라우저 20초에 1개 |
| 비밀값 `BL_TURN_SECRET` | `cd apps/bl-turn && pnpm wrangler secret put BL_TURN_SECRET` (긴 무작위 값). **없으면 Worker가 전부 503** |
| 선택 `REBRICKABLE_API_KEY` | `wrangler secret put REBRICKABLE_API_KEY` — 3069b → 3069 같은 품번 매핑 |
| 배포 | `pnpm --filter @lefa/bl-turn check`(--dry-run)는 이 브랜치에서 통과해요. 올리기는 `pnpm wrangler deploy` (주인) |
| lefa-api · jobs-runner(컨테이너 워커) | 같은 값을 **둘 다** 설정: `wrangler secret put BL_TURN_SECRET` · vars `BRICKLINK_BASE_URL=https://lefa-bl-turn.<계정>.workers.dev/api/store/v1` · `BRICKLINK_TIMEOUT_MS=30000` (`BRICKLINK_PACE_MS`는 Worker가 스스로 간격을 두므로 `0`으로 낮춰도 돼요). 컨테이너는 vars · secrets를 그대로 받아요 |
| `MARKET_PROVIDER=bricklink` | 지금과 같아요 (OAuth 키 4개가 있어야 켜지는 규칙 그대로 — 프록시는 서명을 무시해요) |

## 확인하는 법 (주인이 실행 — 이 브랜치에서는 안 했어요)
```bash
cd apps/bl-turn
# 0) 부르지 않고 확인: 단위 시험 70개 + 타입 + 번들
pnpm test && pnpm typecheck && pnpm check

# 1) 진짜 Browser Run으로 로컬 Worker 실행 (Cloudflare 로그인 필요 — 로그인 없이 `wrangler dev`만 하면 *내 컴퓨터의 Chrome*으로 도니 WAF·통화가 달라요)
echo 'BL_TURN_SECRET=local-test' > .dev.vars        # .dev.vars는 .gitignore
pnpm dev                                              # wrangler dev --remote → http://127.0.0.1:8787
H='x-bl-turn-key: local-test'; B=http://127.0.0.1:8787/api/store/v1

curl -si "$B/items/PART/3001/price?color_id=5"                      | head -1   # 401 (머리 없음)
curl -s  -H "$H" http://127.0.0.1:8787/health
# 시세 — 처음은 5~15초(세션 + WAF), 머리 x-bl-turn-source: upstream · x-bl-turn-ms
curl -si -H "$H" "$B/items/PART/3001/price?color_id=5&guide_type=stock&new_or_used=N&currency_code=KRW"
curl -si -H "$H" "$B/items/PART/3001/price?color_id=5&guide_type=stock&new_or_used=N&currency_code=KRW" | grep -i x-bl-turn   # cache, 즉시
curl -si -H "$H" "$B/items/PART/3001/price?color_id=99999"          | head -1   # 404 (없는 색) — 200이 나오면 바로 알려 주세요
curl -si -H "$H" "$B/items/PART/zzzz9999/price?color_id=5"          | head -1   # 404 (없는 부품)
curl -s  -H "$H" "$B/items/PART/3001/colors"
curl -s  -H "$H" "$B/items/PART/3024/lots?color_id=88&new_or_used=N&ship_to=KR&currency_code=KRW&limit=3"
curl -s  -H "$H" "$B/sellers/<실제 판매자>/shipping?ship_to=KR&currency_code=KRW"
curl -s  -H "$H" http://127.0.0.1:8787/usage                         # 이번 조회들의 브라우저 시간

# 2) 같은 확인을 배포한 뒤에: B=https://lefa-bl-turn.<계정>.workers.dev/api/store/v1 로 바꿔서
# 3) lefa에서: BRICKLINK_BASE_URL=$B  BL_TURN_SECRET=<같은 값>  BRICKLINK_TIMEOUT_MS=30000  로 시세·판매자 화면을 열어 본다
```
**꼭 눈으로 볼 것 (아래 "알려진 위험")**: ① `/price` 값이 모사 서버(로컬 `:4150`)와 비슷한지 (같은 부품 · 색 · 통화), ② 응답 머리 `x-bl-turn-ms`와 `/usage`의 `approxSessionHours`, ③ 429가 나는지 (`/health`의 `quotaLockout`).

## 알려진 위험 · 아직 못 본 것
1. **가격 정밀도(가장 중요)**: 화면 통화는 BrickLink가 *접속 IP 지역*으로 정해요. 모사 서버는 한국 IP → `KRW`(정수), Browser Run의 출구는 미국으로 보이고 (받아 둔 응답의 `display_currency_sign`이 `US $`) 표가 **소수 둘째 자리**("US $0.01", Min "US $0.00")로 와요. 1×1 같은 싼 부품은 평균 · 최저가가 ±수십 % 거칠 수 있어요. Worker는 요청 통화(KRW)로 환산해 내지만 *잃은 정밀도는 못 되찾아요*. lots(`/lots`)는 판매자 통화의 4자리 값(`mInvSalePrice`)이라 영향이 없어요. → 1단계에서 같은 부품을 모사 서버와 견줘 보고, 거칠면 다음을 검토해야 해요: 화면 통화를 KRW로 바꾸는 방법(쿠키 · 설정 — 이 브랜치에서는 BrickLink를 못 불러 못 찾았어요), 또는 시세를 lots 기반으로 계산.
2. **WAF 통과의 안정성**: Browser Run은 항상 봇으로 식별돼요(문서). 주인이 Quick Action으로 통과를 확인했지만 *바인딩 세션*(재사용 · 탭 여러 개 · `route` 차단)에서도 되는지, 데이터센터 IP의 익명 할당량(429)이 모사 서버보다 빡센지는 못 봤어요. 429 회로 차단 · stale 캐시가 그 완충이에요.
3. **`page.content()`가 받아 둔 Quick Action 결과와 같은 직렬화인지**, `page.route`가 `@cloudflare/playwright`에서 의도대로 막는지 — 시험은 가짜 탭 + 받아 둔 응답을 줄인 자료로만 했어요.
4. **DO 하나의 처리량**: 캐시 적중은 빠르지만 브라우저 읽기는 탭 2개로 직렬에 가까워요 (모사 서버와 같은 한계). `CONCURRENCY`를 올리기 전에 429를 보세요.
5. 시험 자료 `apps/bl-turn/test/fixtures/`는 받아 둔 BrickLink 응답에서 요약 표만 남기고 줄인 것(시세는 공개 숫자)이고, lots JSON · 판매자는 **지어낸 값**이에요 (판매자 이름 · 국가 · lot 번호). `catalogifs.ajax`의 실제 응답은 받아 둔 자료에 없어서(렌더링된 페이지뿐) 모사 서버 코드가 읽는 필드 이름(`n4Qty` · `mInvSalePrice` …)을 그대로 따랐어요.

## 2026-12-26 실측 — AWS WAF가 캡차로 바뀌어 지금은 못 넘는다

배포후 실제 Browser Run으로 읽기를 해봤는데, 로그인·시세 페이지(`catalogPG.asp` · `catalogitem.page` · `main.asp`)가 모두 AWS WAF **캡차**("Let's confirm you are human", `captcha.awswaf.com/captcha.js`)로 막혔다. 캡차는 사람이 풀어야 해서 자동 세션은 통과하지 못한다(45초 대기 → `page did not settle` → 503). 문서 앞에서 쓴 "WAF 통과 8~12초"는 이제 사실이 아니다. `robots.txt`는 캡차 없이 온다. `POST /{base path}/health`의 `page did not settle (WAF challenge or slow load)` 경고가 보이면 이 문제다.

그래서 Cloudflare판만으로는 시세·색·판매자를 읽지 못하는 상태다. 대응:

- **lefa-api는 공식 API(`api.bricklink.com`, OAuth 키 4개)를 먼저 걸어서** 시세 · 색 · 부품 무게를 읽는다 — 2026-12-26 기준 Workers 출구 IP에서도 통한다(토큰의 고정 IP 잠금이 아직 안 걸렸다). 시세 응답에 `price_detail`(lot별)이 온다 → 구매 계획의 싼 매물 목록도 공식 응답으로 채워진다. 공식이 401로 돌아서면(`bricklink.ts`의 폴백) 이 Worker로 되묻기 때문에, 캡차가 풀리기 전까지는 판매자 조회(/lots · /sellers)만 여전히 막혀 있다
- 이 Worker를 살리려면: (1) BrickLink에 API 사용 허락·캡차 제외 문의(사람), (2) VPS 모사 서버를 열어 Workers가 거기로 갈 `BRICKLINK_BASE_URL` — 서버 쪽 결정이 필요하다

## 2026-12-26 저녁 — 서버 프록시 쪽으로 갈아탔다

Workers 브라우저가 WAF 캡차를 못 넘기므로, 서버(EC2)의 모사 서버(bricklink_turn_api)를 공개 주소로 열어 lefa-api가 거기로 묻게 했다: `BRICKLINK_BASE_URL=https://lefa.pics/bl-turn/api/store/v1`(lefa 터널 ingress의 경로 규칙 → 127.0.0.1:4150, `x-bl-turn-key` 문). 공식 API(시세·색·무게)는 그대로 Workers에서 직접 걷고, 이 Worker(`lefa-bl-turn`)는 지금은 기다리는 두 번째 선택지다(캡차가 풀리거나 옮가고 싶을 때). 사용 안 하면 비용도 나오지 않는다.
