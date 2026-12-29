# 분석 이벤트 (S0 기반)

창작자 성장 계획(S0)의 이벤트 바닥이다. S1에서 연결한 것은 아래 "연결 현황"에 있다 — 나머지는 아직 아무 데서도 부르지 않는다.
기존 `page_views`(창작자 Stats의 조회수)는 그대로 두고 따로 돈다. 같은 봇 정규식 · 소금 · 일 단위 해시를 쓰므로 두 곳의 방문 기준이 어긋나지 않는다 (`apps/api/src/lib/analytics-normalize.ts`).

코드: `lib/analytics-events.ts`(`recordEvent`), `lib/analytics-normalize.ts`(순수 규칙), `routes/events.ts`(`POST /api/events`), 표는 `packages/db`의 `analytics_events` (마이그레이션 `0042_analytics_events`).

## 원칙

- **자체 수집만.** 제3자 분석 도구 · 광고 쿠키 없음. 새 쿠키도 없다 (방문자 구분은 쿠키가 아니라 아래의 일 단위 해시).
- **IP · 브라우저 정보를 저장하지 않는다.** `visitor`는 `sha256(그날의 소금 | 사용자 id 또는 IP+브라우저)`의 앞 22자. 소금은 `STATS_SALT + 날짜`라 다음 날 같은 사람이 다른 값이 된다 — 날을 넘어 이어 볼 수 없다. 해시 밖으로 IP · 브라우저 정보는 나가지 않는다.
- **봇과 창작자 본인은 세지 않는다.** 봇 정규식은 `page_views`와 같다 (`bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse`). 브라우저 정보가 없는 방문도 봇으로 본다 (서버 안에서 남기는 창작자 활동 이벤트는 예외).
- **세지 못해도 화면은 그대로.** `recordEvent`는 어떤 경우에도 던지지 않고, 남겼으면 `true` · 거르거나 실패하면 `false`를 돌려준다.
- **주소의 경로 · 검색어는 저장하지 않는다.** 유입처는 호스트만, 외부 링크는 도착지 호스트만 남긴다.

## 이벤트 목록

| kind | 누가 · 언제 | 방문자 이벤트 | 브라우저가 보낼 수 있나 | target | 보충(`detail`) |
| --- | --- | --- | --- | --- | --- |
| `landing_view` | 랜딩을 연 방문자 (하루 한 사람 한 번) | 예 | 예 | 없음 | — |
| `signup_completed` | 가입을 마친 사람 | 아니오 | 아니오 (서버) | — | 가입 방법 (`email` · `google`) |
| `import_completed` | 가져오기를 끝낸 창작자 (작업 하나에 한 번) | 아니오 | 아니오 (서버) | project (새로 만든 첫 프로젝트, 없으면 없음) | 가져온 곳 (`instagram` · `files` …) |
| `work_published` | 작품을 공개한 창작자 | 아니오 | 아니오 (서버) | project | — |
| `media_rendered` | (0059 전의 이름) Media Lab에서 이미지 · 영상을 만든 창작자 — 0059부터는 서버가 `render_succeeded`를 남기고, 브라우저는 보낼 수 없다 (400). 지난 행은 그대로 | 아니오 | 아니오 | project (본인 것) | 형식 (`png` · `mp4` …) |
| `media_downloaded` | Media Lab 결과를 내려받은 창작자 | 아니오 | 예 (로그인 필요) | project (본인 것) | 형식 |
| `share_clicked` | 공유 버튼을 누른 사람 | 예 | 예 | project · post · profile | 방법 (`copy-link` · `native` · `card` — 공유 카드 내려받기) |
| `external_link_clicked` | 창작자가 건 외부 링크(판매처 · SNS)를 누른 사람 | 예 | 예 | project · post · profile | 도착지 호스트 |
| `parts_exported` | 작품의 부품 목록을 내보낸 사람 | 예 | 예 | project | 형식 (`csv` · `xml` …) |
| `work_view` | 작품 페이지를 연 방문자 (하루 한 사람 한 번) | 예 | 아니오 (서버가 화면 데이터를 읽을 때) | project | — |
| `profile_view` | 프로필을 연 방문자 (하루 한 사람 한 번) | 예 | 아니오 (서버) | profile | — |
| `post_view` | 게시물을 연 방문자 (하루 한 사람 한 번, S3) | 예 | 아니오 (서버) | post | — |
| `parts_viewed` | 작품의 Parts 탭을 연 방문자 (하루 한 사람 · 작품 하나에 한 번, S3) | 예 | 아니오 (서버) | project | — |
| `invite_opened` | 창작자의 초대 링크(`/i/:code`)를 연 방문자 (하루 한 사람 · 링크 하나에 한 번, S3 · FND-06) | 예 | 아니오 (서버 — `routes/invite.ts`) | profile · project (링크가 여는 곳) | — (`link_id` = `invite_links.id`) |
| Media Lab 퍼널 11가지 | 아래 "Media Lab 퍼널 (0059)" | 아니오 | 넷만 | media_project · project | 종류마다 |
| 제작 흐름 7가지 (0074) | 아래 "Media Lab 제작 흐름 (0074)" — 익명 | 아니오 | 넷 | 없음 | 실패 코드만 |

## 연결 현황 (S1)

| kind | 어디서 | 유입처 · 나라 |
| --- | --- | --- |
| `landing_view` | 창작자 랜딩(`/for-creators`, `routes/for-creators.tsx` — 2026-12 `/`에서 옮김, `/`는 누구든 Explore로)을 그린 뒤 브라우저가 한 번 보낸다 (`lib/events.ts`의 `sendEvent`). 로그인한 사람도 보낸다. 같은 사람 · 같은 날은 DB가 한 번만 남긴다 | 지금 주소의 `utm_*`, `document.referrer` |
| `signup_completed` | 메일 가입: `actions/auth.ts`의 `signup`이 세션을 만든 뒤. Google 가입: `lib/google.ts`의 `googleUser`가 **새 계정을 만들 때만** (기존 계정에 잇거나 로그인하는 것은 세지 않는다) | 메일 가입은 가입 화면 주소의 `utm_*`(랜딩의 "Share your first build"가 넘겨준다 — `withUtm`), Google 가입은 없음(`direct`) |
| `import_completed` | 워커의 `lib/import/run.ts` `processImport`가 작업을 처음 `complete` · `partial`로 끝냈을 때 (다시 시도해서 끝난 것 · 실패는 세지 않는다) | 요청 밖이라 없음 (`direct`, 나라 null) |
| `work_published` | S0 그대로: `actions/studio.ts`가 공개로 바뀐 순간 한 번 (여기서 더 부르지 않는다) | — |
| `share_clicked` | 작품 화면의 공유 메뉴(`ShareMenu`: 링크 복사 · 카드 내려받기 · 기기의 공유. 카드 미리보기는 세지 않는다)와 ⋯ 메뉴의 Copy link, 게시물의 Share 버튼, 프로필의 공유 · 링크 복사 | 지금 주소의 `utm_*`, `document.referrer` |
| `external_link_clicked` | 아래 (B에서 연결) | |

- **나라(`CF-IPCountry`)**: 브라우저가 보내는 요청(`POST /api/events` · 액션 · Google 로그인)은 웹 서버(`server.mjs` · Vite)가 헤더를 모두 API로 넘기므로 Cloudflare가 붙인 값이 그대로 온다. 워커의 이벤트는 요청이 없어 null이다. 서버가 그리는 화면(SSR `apiFetch`)은 `cf-ipcountry`를 넘기지 않는다 — `work_view` · `profile_view`를 연결할 때 `FORWARD`에 더해야 한다. 운영 서버까지 이 헤더가 오는지는 **아직 확인하지 않았다** (오지 않으면 `country`가 비어 있을 뿐 수집은 그대로).
- **방문자 키의 IP**: `eventContext`는 `x-forwarded-for`의 첫 값을 쓴다. Cloudflare Tunnel · nginx 뒤에서 이 값이 실제 방문자 IP인지(127.0.0.1이 아닌지) 운영에서 확인해야 한다 — 127.0.0.1이면 같은 브라우저 종류의 방문자가 하루 한 사람으로 합쳐진다.

- `external_link_clicked` 연결 (S1): 작품의 판매 · 받기 링크는 서버의 `GET /out/:id`(`apps/api/src/routes/out.ts`)가 넘기기 전에 남기고, 남겼으면 그 링크의 `external_links.clicks`도 하나 올린다 (같은 곳에서 1분 120번을 넘으면 넘기기만 하고 세지 않는다). 프로필 링크는 브라우저가 `POST /api/events`(target profile)로 보낸다.
- **방문자 이벤트**는 창작자 본인(`viewerId == ownerId`)의 것은 세지 않고, 브라우저 정보가 없거나 봇이면 버린다. 나머지는 창작자가 한 일이라 본인의 것도 센다.
- `landing_view` · `work_view` · `profile_view` · `post_view` · `parts_viewed` · `invite_opened`는 DB의 부분 유일 인덱스(`analytics_events_daily_once_idx`, 0051부터 `link_id`까지 — 초대 링크는 링크마다)로 한 사람이 같은 대상을 하루에 한 번만 남는다. 클릭류(`share_clicked` 등)는 누를 때마다 센다.
- 브라우저가 "공개했다 · 가입했다"고 말하게 두지 않는다 — `work_published` · `signup_completed` · `import_completed` · `work_view` · `profile_view`는 서버가 일이 끝난 자리에서 직접 `recordEvent`를 부른다.

## 연결 현황 (S3 · Studio › Analytics)

| kind | 어디서 | 유입처 · 나라 |
| --- | --- | --- |
| `work_view` | `loaders/project.ts` — 공개(`published`)한 작품을 열 때 (`recordPageView`, 기다리지 않는다). 초안은 주인만 봐서 세지 않는다 | 화면을 부른 요청의 `referer`(SSR `apiFetch`가 넘긴다) · 주소의 `utm_*` · `cf-ipcountry` |
| `post_view` | `loaders/post.ts` | 같음 |
| `profile_view` | `loaders/profile.ts` (탭 · 정렬을 바꿔 다시 읽어도 하루 한 번) | 같음 |
| `parts_viewed` | `loaders/project.ts` — `?tab=parts`이고 볼 버전이 있을 때 (= Parts 탭이 있을 때) | 같음 |
| `external_link_clicked` | `/out/:id`가 이제 `link_id`(마이그레이션 0049)도 남긴다 — 링크별 · 기간별 클릭. `external_links.clicks`는 누적 그대로 | — |
| `parts_exported` | **아직 아무 데서도 보내지 않는다.** 공개 Parts 탭의 내보내기(S3 Parts)가 `detail`을 `xml` · `csv`로 보내면 Analytics › Parts가 센다 | |

- SSR `FORWARD`(`apps/web/src/lib/api.server.ts`)에 `cf-ipcountry` · `referer`를 더했다. IP는 그대로 `client-ip.mjs`가 정한 값 하나만 간다.
- 사이트 안에서 옮겨 다닌 조회의 referer는 우리 주소라 `lefa`("From Lefa")로 센다 — Direct와 섞지 않는다. 이름이 있는 칸과 같이 5 미만이면 묶인다.
- **Views**(Analytics) = `work_view` + `post_view` + `profile_view`. 예전 `page_views`는 그대로 두고, 이 기간의 두 수(작품 · 게시물만)가 10 이상 · 20% 이상 다르면 Overview에 짧은 메모만 보인다.

### Studio › Analytics 집계 (`apps/api/src/lib/analytics.ts`, 로더 `studio-stats`)

- 기간: 오늘(UTC)까지 7 · 30 · 90일, 견줌은 바로 앞 같은 길이만. 날은 `day`(UTC) 그대로.
- 주인만: `requireViewer`로 그 사람의 `owner_id`만 읽고, 작품 하나(`?work=`)는 주인 것이 아니면 404.
- **소량 집계 보호(서버)**: 이름이 있는 칸(나라 · 사이트/utm_source · 캠페인)은 5 미만이면 API 응답에 없다. 모은 한 줄(`grouped: {n, count}`)로만 오고, 그 줄도 5 미만이면 줄 · 합계에서 빠지고 `hidden: true`만 온다(몇인지는 주지 않는다). 앞 기간 값도 5 미만이면 `null`("New"). Direct · 미확인 유입 · 나라 모름은 장소 · 사이트를 가리키지 않아 그대로 준다.
- 같은 곳의 여러 이름은 셀 때 하나로 합친다 (`instagram.com` · `l.instagram.com` · `utm_source=instagram` → `instagram` 등 — Tag a link의 이름). 저장한 값은 그대로.

### 알려진 한계 (Known limits)

- **미리 읽기도 조회로 센다.** 링크 위에 마우스를 올리면 React Router가 다음 화면 데이터를 미리 읽고(`prefetch="intent"`), 그때 로더가 돌아 조회가 남는다 — 누르지 않아도. 예전 `page_views`와 같은 한계이고, 미리 읽은 응답을 브라우저가 클릭 때 다시 쓰므로 미리 읽기를 빼면 데스크톱의 실제 방문 대부분을 놓친다.
- **빼 보기로 작은 수를 짐작할 수 있다.** 소량 집계 보호는 목록(기간 · 작품 · 나라 · 유입처)마다 따로 하므로, 기간이나 작품을 바꿔 가며 빼 보면 5 미만인 칸의 수를 짐작할 수 있다 (나라는 작품별 목록이 없어 범위가 좁다). 완전히 막으려면 잡음(noise)을 더해야 한다 — 지금은 받아들인다.

## Ops › Funnel (GLB-10 · P0, 사이트 전체 — staff만)

코드: `apps/api/src/lib/funnel.ts`(집계), 로더 `loaders/ops-funnel.ts`(`requireStaff` — 아니면 404), 화면 `apps/web/src/routes/ops-funnel.tsx`(`/ops/funnel`, Ops 탭 "Funnel"). Studio › Analytics에는 넣지 않는다 — 거기는 창작자 한 사람의 숫자만.

- **기간**: `?days=7|30|90`(기본 30), 오늘(UTC)까지 N일과 바로 앞 N일 — Studio › Analytics의 `periodOf` 그대로. 화면에 날짜와 "days in UTC"를 적는다.
- **단계** (기간마다 따로 센다):
  1. **Landing views** — `landing_view` 줄 수. 하루 한 사람 한 번 인덱스로 한 줄 = (날, 그날의 익명 키) 하나, 곧 "하루 한 브라우저". 로그인한 사람(`/`에서 Explore로 간다) · 봇은 없다.
  2. **Sign-ups** — 기간 안 `signup_completed`의 서로 다른 `owner_id`(메일 · Google 새 계정).
  3. **First work published** — 기간 안의 `work_published` 중 **그 계정에 그보다 앞선 날의 `work_published`가 없는 것**의 서로 다른 `owner_id`. "기간 안에서 처음"이 아니라 "기록상 처음"이다 — 오래된 창작자가 다시 공개한 것을 새 활성으로 세지 않으려고.
  4. **Work shared** — 기간 안 `share_clicked`이고 `target_kind = 'project'`인 것의 서로 다른 `owner_id`. `owner_id`는 서버가 찾은 **남에게 열린 작품의 주인**이고, 주인 본인의 클릭은 처음부터 남지 않는다(방문자 이벤트 규칙) — 곧 "다른 사람이 작품 페이지에서 공유한 작품의 주인 계정". 공유를 누른 사람은 이벤트에 계정이 없어 "공유한 계정"으로는 셀 수 없다. 게시물 · 프로필 공유는 세지 않는다.
- **비율**: 단계마다 앞 단계 수에 대한 % (소수 한 자리), 앞 기간 비율도 같이. 앞 단계가 0이면 `null`(화면 "—") — NaN · Infinity 없음.
- **이어지지 않는다**: `landing_view`에는 그날만 쓰는 익명 키뿐(IP · 계정 없음)이라 랜딩 → 가입은 한 사람의 경로가 아니라 **같은 기간 수의 비율**이다. 가입 → 첫 작품 → 공유도 이 화면에서는 같은 기간 수의 비율이다(지난달 가입하고 이번 달 처음 공개한 사람은 이번 달 3단계에만 있다) — 그래서 뒤 단계가 앞 단계보다 클 수 있다. 화면 문구: "Counts per day, not a path of one person."
- **유입처별**: 랜딩 방문 · 가입만 (첫 공개 · 공유는 서버가 남겨 유입처가 없다). 같은 곳의 여러 이름은 Studio와 같이 합친다(`SOURCE_KEY`). Direct · 미확인(null)은 늘 따로, 이름이 있는 칸은 랜딩 · 가입이 **둘 다 5 미만**이거나 11번째부터면 "Other sites · n"로 묶어 이름을 내보내지 않는다. Google 가입과 태그 없는 메일 가입은 `direct`다.
- **개인정보**: 응답에는 합계만 — 계정 id · 메일 · 방문자 키 · 줄이 없다. 읽기만 하므로 감사 로그에 남기지 않는다(다른 Ops 목록 화면과 같다).
- **인덱스**: 단계 · 유입처 쿼리는 `(kind, day)`(`analytics_events_kind_day_idx`)로 두 기간 · 네 종류만 읽고, 첫 공개의 "앞선 공개가 있나"는 `(owner_id, day, kind)` 또는 `(kind, day)`로 찾는다. 새 마이그레이션 없음.
- **한계**: 이벤트는 S0(0042)부터만 있다 — 그 전에 공개한 창작자는 그 뒤의 첫 공개가 "첫 작품"으로 센다. 계정을 지우면 그 이벤트도 지워지므로(`ON DELETE CASCADE`) 지난 기간의 가입 · 공개 · 공유 수가 조금 줄 수 있다(랜딩 방문은 계정이 없어 그대로).

## 필드 (`analytics_events`)

| 열 | 뜻 |
| --- | --- |
| `id` | 증가 번호 |
| `kind` | 0066까지 33가지(0059 Media Lab 11 · 0066 Photo Mode 8 포함) + 0067의 2가지 + 0074 제작 흐름 7가지. DB `CHECK` 제약이 막는다 (목록은 `schema.ts`의 `ANALYTICS_EVENT_KINDS` 한 곳) |
| `target_kind` · `target_id` | 대상 (`project` · `post` · `profile` · 0059의 `media_project`), 없을 수 있다. 지워진 대상의 숫자가 남도록 FK는 없다 (종류도 DB 제약 없이 `ANALYTICS_TARGET_KINDS`) |
| `owner_id` | 이 이벤트가 누구의 것에 관한 것인지(창작자). 계정을 지우면 함께 지운다 (`ON DELETE CASCADE`) |
| `day` | UTC `YYYY-MM-DD` |
| `visitor` | 그날의 익명 해시. 브라우저 정보도 로그인도 없는 서버 이벤트는 null |
| `source` | 정리한 유입처 (아래). **null은 "미확인"**, `'direct'`와 따로 센다 |
| `medium` · `campaign` | `utm_medium` · `utm_campaign` 정리한 것, 없으면 null |
| `country` | `CF-IPCountry` 헤더의 ISO-2 (`XX` · `T1` · 모르는 값은 null) |
| `detail` | 짧은 보충 (위 표) |
| `link_id` | 작품 외부 링크를 누른 것이면 그 `external_links.id` (S3), `invite_opened`면 그 `invite_links.id`, 렌더 이벤트(`render_*`)면 그 작업 `media_jobs.id` (0059 — 걸린 시간). 지워도 숫자가 남도록 FK 없음 |
| `client` | 렌더 · 미리보기 이벤트만: 기기 · 브라우저 묶음 18가지(`desktop-chrome` · `phone-safari` …, `ANALYTICS_CLIENTS`, DB `CHECK`). 버전 · 운영체제 · 원문은 없다. 그 밖은 null (0059) |
| `material` · `format` · `elapsed_ms` | 제작 흐름 이벤트(0074)만: 자료 종류(`work`·`upload`·`photos`·`sample`) · 형식(`video`·`photo`·`card-news`·`web-tour`) · 걸린 시간(ms). DB `CHECK`. 그 밖의 줄은 null |
| `created_at` | 시각 |

인덱스: `(owner_id, day, kind)` — 창작자별 · 날별 집계, `(kind, day)` — 전체 퍼널, `(target_kind, target_id, day)` — 작품별.

## 유입처 정리 (`attribution`)

1. `utm_source`가 있으면 그것 (소문자 · 공백은 `-` · 글자 숫자 `. _ -` 만 · 64자까지).
2. 없으면 `referrer`의 **호스트만** (소문자 · `www.` · 포트 · 경로 · 검색어 · 계정 정보를 버림 · 100자까지).
3. referrer가 비었으면 `'direct'`. 우리 사이트(`APP_URL`의 호스트와 그 하위)에서 온 것이면 `'lefa'` — Analytics의 "From Lefa" (S3부터. 그 전 행은 `'direct'`로 남아 있다).
4. referrer가 있는데 읽을 수 없으면(`javascript:` · 깨진 값) `source = null` — **미확인 유입**. direct와 섞지 않는다.

`medium` · `campaign`은 같은 방식으로 정리한 `utm_medium` · `utm_campaign`.

## 소량 집계 보호 (`suppressSmall(rows, k = 5)`)

나라별 같은 통계에서 사람 수가 k명 미만인 줄은 보여 주지 않는다. 가려진 줄은 합쳐 `other`로 돌려주되 합이 k 미만이면 `null`(합계에서 빼 한 줄을 알아내지 못하게). 국가 통계를 만드는 S3에서 이 함수를 거쳐 화면에 낸다.

## `POST /api/events`

- 본문(JSON, `Content-Type: application/json`, 2KB까지): `{ kind, target?: { kind, id }, detail?, referrer?, utm_source?, utm_medium?, utm_campaign? }`.
- 0074부터 `elapsed`(ms, 정수)도 받는다 — `preview_ready` · 카드뉴스의 `export_finished` · `export_failed`.
- 받는 kind: `assets_selected` · `preview_ready` · `export_finished` · `export_failed` (아래 "Media Lab 제작 흐름") · `landing_view` · `share_clicked` · `external_link_clicked` · `parts_exported` · `media_downloaded` · Media Lab의 `media_opened` · `media_entry_clicked` · `preview_played` · `project_reopened`. 그 밖은 400 (0059부터 `media_rendered`도).
- 본문이 깨졌거나 대상 형식이 틀리면 400, JSON이 아니면 415, 너무 크면 413, 너무 잦으면 429 (IP당 1분 120번, `LIMITS.eventsPerIp`). 횟수 기록의 키에는 IP 원문이 아니라 그날의 소금으로 만든 해시를 쓰고, 기존 횟수 기록과 같이 하루 뒤 정리된다.
- **받든 버리든 답은 같다(204).** 비공개 · 숨김 · 없는 대상, 봇, 본인 클릭도 204 — 어떤 것이 세어지는지 더듬어 볼 수 없게.
- 브라우저가 말한 주인은 믿지 않는다: 공유 · 외부 링크 · 부품 내보내기는 서버가 대상을 찾아 **남에게 공개된 것**(`lib/visibility`의 `projectPublic` · `postPublic`)일 때만 그 주인을 `owner_id`로 쓴다. Media Lab 이벤트는 로그인한 창작자만, 주인은 본인, 대상은 본인 프로젝트일 때만 붙는다.
- 국가 · 유입처는 요청 헤더와 본문에서 서버가 정리한다 (`CF-IPCountry`, 본문의 referrer · utm).

## 개인정보 — 수집을 켜기 전에 바꿔야 할 것

S1에서 개인정보 안내(`apps/web/src/routes/privacy.tsx` 초안 v0.3, S2/S3에서 v0.4 · ko/ja `legal.ts` · `docs/policies/privacy.md` 표)에 "Counting visits, sign-ups and shares" 절을 넣었다 — 아래 1 · 2 · 4 · 6은 반영, 3 · 5 · 7은 "Still to decide"에 남겼다. **법무 검토 전이다** (출시 게이트).

1. 모으는 것 목록: 공개 페이지 방문(작품 · 게시물 · 프로필 · 작품의 Parts 탭 — S3의 `work_view` · `post_view` · `profile_view` · `parts_viewed`) · 가입 · 가져오기 · 공개 · 공유 · 외부 링크 · 부품 내보내기 · 미디어 생성 같은 **이용 이벤트**, **유입처**(어느 사이트 · 캠페인에서 왔는지 — 주소의 경로 · 검색어는 저장하지 않음), **나라**(IP로 짐작한 ISO 국가 코드만, IP는 저장하지 않음).
2. 목적: 창작자에게 "누가 어디서 와서 무엇을 눌렀는지" 집계를 보여 주고 서비스를 개선. 광고 · 판매 · 제3자 제공 없음.
3. 보존 기간을 정한다 (이 기반에는 정리 작업이 없다 — 기간이 정해지면 워커의 정리 작업으로 지운다. 지금은 계정 삭제 시 `owner_id`로 함께 지워지는 것만 있다).
4. 소량 집계 보호: 사람 수가 적은 나라 · 유입처는 창작자에게도 보이지 않는다.
5. 거부(옵트아웃) 방법을 둘지 정한다 (예: Do Not Track · `Sec-GPC` 존중, 또는 Settings의 끄기). 방문자 이벤트에서 `DNT: 1` · `Sec-GPC: 1`을 존중하려면 `recordEvent`에서 거르면 된다 — 정책 결정 후에 넣는다.
6. 처리방침 표(`docs/policies/privacy.md`)에 "이벤트" 줄을 추가: 목적 · 항목 · 보존 · "IP · 브라우저 정보 저장 안 함".
7. `CF-IPCountry`는 운영 서버까지 도착하는지 확인 후 국가 항목을 켠다 (S0 `CF-IPCountry` 확인 작업). 도착하지 않으면 `country`는 계속 null이고 이벤트 수집에는 영향이 없다.
8. **S3 · Studio › Analytics의 Views = 작품 + 게시물 + 프로필 방문** (`work_view` + `post_view` + `profile_view`). `post_view`는 S3에서 더했다 — 같은 규칙(하루 한 사람 한 번 · 익명 키 · IP 미저장 · 본인 · 봇 제외). 개인정보 안내 **v0.4**(S2/S3를 합칠 때)에서 게시물 방문 · Parts 탭 열기 · 부품 목록 내보내기(XML · CSV) · Media Lab 완성 · 내려받기(형식만)를 목록에 낱낱이 적었다 — 여전히 법무 검토 전이다.
9. 창작자에게 보이는 집계는 서버가 소량 집계 보호를 마친 것만 나간다 (위 "Studio › Analytics 집계"). 5 미만 묶음의 크기는 창작자에게도 주지 않는다.

## 초대 링크 (S3 · FND-06 · Figma AN07)

코드: `apps/api/src/lib/invites.ts`(규칙 · 집계), `routes/invite.ts`(`GET /i/:code`), `actions/invites.ts`(주인의 만들기 · 이름 · 멈춤 · 다시 켜기 · 지우기), 표는 `invite_links` · `invite_signups` (마이그레이션 `0051_invites`). 화면은 Analytics › Invites (`?tab=invites`, 기간 없이 전체).

- **코드**: 영문 대소문자 · 숫자 10자, `crypto.randomInt`로 고른다 (62^10). 지운 링크의 코드도 다시 쓰지 않는다 (유일 인덱스).
- **열기** `GET /i/:code` → 늘 302. 켜 둔 링크(또는 가입 수가 다 찬 링크)면 `invite_opened`를 남기고(방문자 이벤트 규칙 그대로 — 본인 · 봇 · 브라우저 정보 없음은 세지 않고, 같은 사람 · 같은 링크는 하루 한 번), 여는 곳(프로필 또는 고른 작품)에 `?utm_source=invite&utm_medium=invite-link`를 붙여 보낸다 — 그 뒤의 조회는 Sources에서 "Invite links"로 센다. 로그인하지 않은 브라우저에는 **초대 쿠키** `lefa_invite`(코드만, HttpOnly · SameSite=Lax · `INVITES.cookieDays`일)를 둔다. 멈춤 · 끝남 · Lefa가 멈춤은 세지도 쿠키를 두지도 않고 태그 없이 여는 곳으로, 지움 · 없음 · 형식이 틀린 코드 · 정지된 주인은 첫 화면(`/`)으로 보낸다 — 보통 방문. 같은 곳에서 1분 120번(`LIMITS.eventsPerIp`)을 넘으면 보내기만 한다.
- **가입 귀속** (`claimInvite`): 메일 가입(`actions/auth.ts`)과 Google 새 계정(`lib/google.ts`)이 끝난 자리에서. 쿠키를 읽고 늘 지운다. 링크가 켜져 있고 · 끝나지 않았고 · 가입이 `INVITES.signupsPerLink` 미만이고 · 주인 본인이 아니면 `invite_signups`에 (계정, 링크, 날, 그날의 브라우저 해시)를 넣는다. **같은 브라우저 · 같은 날**(IP+브라우저의 그날 해시, 원문은 남지 않는다)은 한 번만 — 되풀이는 세지 않고 `repeats`를 올리며, `INVITES.reviewAfterRepeats`번이면 링크를 `review`(Lefa가 멈춤)로 둔다. 주인은 `review`를 다시 켤 수 없다 (지우고 새로 만든다 — Ops 확인 화면은 아직 없다). 던지지 않는다 (세지 못해도 가입은 그대로).
- **한도**: 한 번에 켜 둘 수 있는 수는 `entitlements.getLimits(userId, 'invite_links')` — 무료 값은 `founding-config`의 `FREE_LIMITS.invite_links`(TBD 5), Ops가 `invite_links` 혜택을 주면 그 한도가 대신한다. "쓴 양"은 기간이 아니라 지금 켜 둔 링크 수(멈추지 않았고 · 끝나지 않았고 · 지우지 않은 것). 만들기 · 다시 켜기는 계정마다 잠그고 센다. 나머지 숫자(`signupsPerLink` 50 · `expiresDays` 90 · `reviewAfterRepeats` 3 · `cookieDays` 7)는 `INVITES` — 모두 디자인의 임시값(TBD).
- **창작자에게 보이는 것** (`invitesTab`): 링크마다 연 수(`invite_opened`) · 가입 수 · 그중 작품을 하나라도 공개한 사람 수, 전체 기간. **누가 가입했는지는 없다.** 소량 보호는 Analytics와 같은 5: 링크마다 1 ~ 4는 숫자를 빼고(`null`, 화면은 "<5"), 뺀 칸의 합이 5 이상일 때만 합계에 넣는다(아니면 `hidden`). 0은 그대로. 지운 링크는 목록 · 합계 어디에도 없다.
- **주인만**: 모든 쿼리가 `owner_id = 로그인한 사람`으로 좁힌다 — 남의 링크 id는 "없는 링크"와 같은 답이다. 로더는 `requireViewer`.

## 보고서 내보내기 (S3 · ANL-08)

`GET /api/analytics/export?tab=&days=&compare=&work=` (웹의 Export report가 지금 주소의 검색어를 그대로 넘긴다). 코드: `routes/analytics-export.ts` · `lib/analytics-export.ts`.

- 화면과 **같은 로더**(`loaders/studio-stats`)를 같은 검색어로 부르고 그 결과만 CSV로 옮긴다 — 서버가 이미 5 미만을 묶고 뺀 숫자라 화면이 숨기는 숫자는 파일에도 없다. 숨긴 칸은 "Fewer than 5 — not shown"(초대 링크) · 묶음 줄 · `Note` 줄로만 나온다. 방문자 키 · IP · 계정 id는 로더 결과에도 파일에도 없다.
- 주인만: 로그인하지 않았으면 401, 남의 · 없는 작품(`?work=`)은 404.
- 모양: `section,item,detail,value[,previous_period]` 한 표 (견줌을 끄면 마지막 열이 없다). 첫 줄들은 `Report`(탭 · 기간(UTC) · 견준 기간 · 만든 날). 날은 UTC `YYYY-MM-DD`.
- UTF-8 BOM과 CRLF — Excel이 한국어 · 일본어 제목을 깨뜨리지 않게. `= + - @`로 시작하는 글(작품 제목 등)은 앞에 `'`를 붙여 수식으로 읽히지 않게 한다.
- 파일 이름: `lefa-analytics-<탭>-<from>_<to>.csv` (작품 하나는 `work`, 초대 링크는 `lefa-analytics-invites-all-time-<오늘>.csv`).

운영 설정: 운영 `.env`의 `STATS_SALT`는 비밀 값이어야 한다 (기본값 `lefa-stats`이면 소금을 아는 사람이 해시를 되짚을 수 있다).

## Media Lab 퍼널 (0059 · E-01 ~ 08 · E-15 · E-18 · N-13)

코드: `lib/media-events.ts`(브라우저 본문 검사 · `recordMedia` · 실패 코드), `lib/media-funnel.ts`(Ops 집계), 웹 `lib/events.ts`의 `sendMediaEvent` · `useMediaOpened`, 화면 `components/media/OpsMediaFunnel.tsx`.
모두 **창작자 본인의 일**이라 `owner_id` = 본인, 방문자 이벤트 규칙(본인 제외)은 쓰지 않는다. 봇 · 헤드리스 브라우저는 다른 이벤트처럼 세지 않는다. 남기지 못해도 액션은 그대로다 (`recordEvent`는 던지지 않는다 — 시험: `media-events.int.test.ts`).

| kind | 누가 · 어디서 | 브라우저 | target | `detail` | 하루 한 번 |
| --- | --- | --- | --- | --- | --- |
| `media_opened` | Media Lab 화면(내 Media · 새 프로젝트 · 개요 · Quick · 편집기)을 열었다 (`useMediaOpened`) | 예 | 없음 | — | 계정마다 |
| `media_entry_clicked` | "Make a video"를 누른 곳: 작품 페이지 ⋯ 메뉴(`work_page`) · Work editor(`work_editor`) · 내 Media의 New project(`hub`) | 예 | 없음 | 그 셋 중 하나 (그 밖은 400) | 아니오 |
| `media_project_created` | `createProject`가 프로젝트를 만든 뒤 | 아니오 | media_project | 출발점 (`work` · `sample` · `upload` · `photos`) | 아니오 |
| `template_applied` | 만들 때 고른 템플릿 (Blank는 아님), 저장(`saveProjectSnapshot`)에서 템플릿이 바뀌었을 때 | 아니오 | media_project | 템플릿 slug | 아니오 |
| `asset_imported` | 만들 때 담긴 파일 종류마다 (작품 · 샘플에서 가져온 모델 · 사진도), 개요 · 편집기에서 더한 파일 종류마다(`addProjectAssets`), 모델 더하기(`addModel`). 안 된 파일은 세지 않는다 | 아니오 | media_project | `model` · `image` · `video` · `audio` · `logo` | 아니오 |
| `preview_played` | 템플릿 · 세부 편집에서 재생을 눌렀다 | 예 | media_project (본인 것만) | — (+ `client`) | 프로젝트마다 |
| `project_reopened` | 만든 날(UTC)보다 뒤의 날에 그 프로젝트를 열었다 — 서버가 만든 날을 본다 | 예 | media_project (본인 것만) | — | 프로젝트마다 |
| `media_project_archived` | 보관했다 (되돌리기는 세지 않는다) | 아니오 | media_project | — | 아니오 |
| `render_requested` | 내보내기 자리를 잡았다 (`reserveJob` — 다시 하기도 새 요청). 예전 회전 영상도 | 아니오 | media_project, 없으면 작품 | 형식 | 아니오 |
| `render_succeeded` | 작업이 ready가 됐다 (`finishJob`, 0059 전 `media_rendered`) | 아니오 | 같음 | 형식 | 아니오 |
| `render_failed` | 작업이 failed가 됐다 (`failJob`). 사유 원문이 아니라 묶은 코드만 (`errorCodeOf` → 소문자, 아니면 `other`) | 아니오 | 같음 | 오류 코드 | 아니오 |

- 렌더 세 가지는 `link_id` = 작업 id, `client` = 기기 · 브라우저 묶음. 끊김(interrupted) · 취소는 성공도 실패도 아니다.
- 브라우저가 보내는 넷은 로그인한 사람만, 프로젝트는 본인 것만(아니면 받은 척 204). 같은 탭에서는 하루 한 번만 보낸다(`sendMediaEvent`), DB도 하루 한 번 인덱스로 거른다. 요청 한도는 다른 이벤트와 같은 `LIMITS.eventsPerIp`.
- **내 데이터 내보내기**: `mediaLabActivity`(종류 · 날 · 보충 · 기기 묶음 — `MEDIA_LAB_EVENT_KINDS`, `media_rendered` · `media_downloaded` 포함). **계정 지우기**: 계정은 지운 표시만 남아 FK cascade가 돌지 않으므로 `account-delete`가 이 종류들을 직접 지운다.

### Ops › Funnel · Media Lab

- **단계** (기간마다): 열기 → 프로젝트 → 파일 → 미리보기 → 내보내기 시작 → 내보내기 완료. 수는 그 기간에 그 일을 한 **계정 수**. Media Lab 이벤트는 모두 계정이 있어 **앞 단계와 이어 볼 수 있다**: 비율 = 앞 단계 계정 중 이 단계도 한 계정(같은 기간) ÷ 앞 단계 계정, 빠진 수 = 앞 단계 계정 − 이어 간 계정 (늘 0 이상). 순서는 보지 않는다 (같은 기간에 둘 다 했는지만).
- **날 · 주별 표**: `?by=day|week` (기본 7일은 날, 30 · 90일은 주 — 월요일 시작, UTC). 칸마다 계정 하나는 한 번.
- **내보내기**(이벤트 수): 시작 · 완료(`render_succeeded` + 예전 `media_rendered`) · 실패, 완료 비율 = 완료 ÷ (완료 + 실패), 보통 걸린 시간 = 작업의 시작(`created_at`)부터 끝(`finished_at`)까지의 가운데 값(초, `render_succeeded`의 `link_id`로 읽는다 — 예전 이름의 행은 빠진다).
- **실패 코드 · 기기/브라우저**: 이름이 있는 칸이 5 미만이면 이름 없이 한 줄로 묶는다 (몇 칸인지 · 합). 기기/브라우저 줄의 "가장 잦은 오류"는 그 줄의 실패가 5 이상일 때만.
- **그 밖**: "Make a video"를 누른 곳(클릭 수), 다시 온 계정, 보관한 프로젝트.
- **한계**: 0059 전에는 Media Lab 이벤트가 없다 (예전 `media_rendered`만). 미리보기를 누르지 않고 내보낸 사람은 "미리보기 → 내보내기 시작"에서 이어 간 것으로 세지 않는다 — 단계 수 자체는 그대로. 헤드리스 · 봇 브라우저의 일은 세지 않는다.

## Photo Mode (0066 · PRD 6)

코드: `lib/photo-events.ts`(브라우저 본문 검사 · 보충 한 줄), `lib/photo-results.ts`(저장 · 작품에 쓰기에서 서버가 남김). 종류는 `schema.ts`의 `PHOTO_EVENT_KINDS` (DB `CHECK`는 0066에서 33가지로, 0067에서 35가지로 바꿨다).
모두 **창작자 본인의 일**: `owner_id` = 본인, target = 본인 작품(`project`) 하나. 방문자 이벤트 규칙(본인 제외)은 쓰지 않고, 봇 · 헤드리스는 세지 않는다. `PHOTO_MODE`가 꺼져 있으면 브라우저가 보내는 여섯 가지는 400이다. `photo_to_medialab` · `photo_reshoot_from_editor`는 서버만 남기고(브라우저가 보내면 400), `PHOTO_MODE`와 `MEDIA_LAB_V2`가 모두 켜져야 생긴다. target은 본인 작품 하나이고 프로젝트 id · 사진 · 제목은 남기지 않는다. **원본 파일 · 이미지 내용 · 작품명 · 촬영 설정은 남기지 않는다.**

| kind | 누가 · 어디서 | 브라우저 | `detail` |
| --- | --- | --- | --- |
| `photo_opened` | 촬영 모드를 열었다 | 예 | 선택(아래) |
| `composition_selected` | 추천 구도를 골랐다 | 예 | 선택 |
| `capture_requested` | 촬영 단추를 눌렀다 | 예 | 선택 |
| `render_finished` | PNG 만들기가 끝났다 (걸린 시간 · 기기 등급 · 부품 수 구간) — `client` 기기 · 브라우저 묶음도 남긴다 | 예 | 선택 |
| `result_saved` | 계정에 비공개로 저장했다 (`savePhotoResult`, 같은 요청 id를 다시 보낸 것은 세지 않는다) | 아니오 | 출력 크기 `2048x1152` |
| `photo_applied` | 작품에 썼다 (`applyPhotoResults`, 이미 적용된 두 번째 요청은 세지 않는다) | 아니오 | `cover` · `gallery` |
| `photo_to_medialab` | 촬영한 사진으로 Media Lab 이미지 프로젝트를 만들었다 (`createImageProject`, 같은 요청 id를 다시 보낸 것은 세지 않는다) — D30 | 아니오 | `rebuild` · `backdrop.model_changed` · `backdrop.unavailable` · `backdrop.not_reproducible` |
| `photo_reshoot_from_editor` | 이미지 편집기의 "다시 촬영"으로 사진을 바꿨다 (`replaceProjectPhoto`, 같은 사진이면 세지 않는다) — D30 | 아니오 | 위와 같다 |
| `photo_downloaded` | 파일로 내려받았다 | 예 | 선택 |
| `photo_failed` | 실패했다 — `client` 기록 | 예 | 선택 (단계 + 오류 코드) |

- 보충(`detail`)은 정해 둔 낱말만 점으로 이어 한 줄로 만든다: `단계.ms걸린시간.기기등급.부품수구간.오류코드` — 단계 `open|composition|render|save|apply|download`, 걸린 시간은 100ms로 반올림(`ms2400`), 기기 등급 `low|mid|high`, 부품 수 `lt100|100-999|1000-4999|5000plus`, 오류 코드는 `[a-z0-9_]{1,24}`. 그 밖의 필드 · 값은 400.
- 브라우저가 보내는 여섯은 로그인한 사람, 작품은 본인 것일 때만 (아니면 받은 척 204). 요청 한도는 `LIMITS.eventsPerIp`.
- **내 데이터 내려받기**: `photoResults`(촬영 설정 · 모델 버전 · 크기 · 파일) · `photoActivity`(종류 · 날 · 보충 · 기기 묶음). **계정 지우기**: `photo_results`와 이 종류들을 직접 지운다 (촬영 → 이미지 프로젝트 연결 정보 `photo_result_id` · `photo_mode` · `photo_reason`은 `media_projects` 줄과 함께 내려받기 `mediaProjects`에 들어 있고 프로젝트와 함께 지워진다) (계정은 지운 표시만 남아 FK cascade가 돌지 않는다).

## Media Lab 제작 흐름 (0074 · Media Lab v3.1 PRD 6)

코드: `lib/media-events.ts`(`recordFlow` · `flowOfProject` · 브라우저 본문 검사), 웹 `lib/events.ts`의 `sendAssetsSelected` · `sendPreviewReady` · `sendCardExport`. 종류는 `schema.ts`의 `MEDIA_FLOW_EVENT_KINDS`.

**익명이다.** `owner_id` · `target_id`를 남기지 않는다. 사람을 가리키는 것은 다른 이벤트와 같은 일 단위 익명 키 `visitor`(PRD의 "익명 세션")뿐이고 날이 바뀌면 이어지지 않는다. 그래서 내 데이터 내려받기 · 계정 지우기에 더할 것이 없다(누구의 것인지 모른다). 파일 이름 · 작업 제목 · 포인트 제목 · 설명 · 실패 사유 원문은 남기지 않는다. 봇 · 헤드리스 브라우저는 세지 않는다. 날을 넘는 경로는 이을 수 없다.

| kind | 언제 | 누가 남기나 | material | format | elapsed_ms | detail |
| --- | --- | --- | --- | --- | --- | --- |
| `assets_selected` | 자료를 고르고 만들기 설정에 왔다 (고른 자료마다 한 번) | 브라우저 | 고른 것 | — | — | — |
| `preview_ready` | 그 뒤 편집기의 첫 미리보기가 준비됐다 (같은 탭에서 한 번) | 브라우저 (본인 작업만) | 작업의 것 | 작업의 것 | `assets_selected`부터 (업로드 대기 포함, 1시간에서 자름 — TBD `PREVIEW_ELAPSED_MAX_MS`) | — |
| `point_added` | 저장에 새 관람 포인트가 생겼다 (포인트마다. 다른 작업에서 가져온 것은 제외) | 서버 | ○ | ○ | — | — |
| `format_copied` | "다른 형식 만들기"로 새 작업을 만들었다 / 작업을 작품의 웹 투어에 연결했다 (처음만) | 서버 | ○ | 새 형식 | — | — |
| `export_finished` | 내보내기 작업이 끝났다 · 카드뉴스 ZIP을 만들었다 | 서버 (ZIP만 브라우저) | ○ | ○ (영상 작업의 정지 화면은 `photo`) | 작업 시작부터 끝까지 | — |
| `export_failed` | 작업이 failed가 됐다 · ZIP 만들기 실패 | 같음 | ○ | ○ | 같음 | 묶은 오류 코드 (ZIP은 `zip`) |
| `publish_confirmed` | 웹 투어를 게시 · 다시 게시했다 | 서버 | ○ | `web-tour` | — | — |

- "첫 미리보기까지 걸린 시간"은 `preview_ready`의 `elapsed_ms`, "출력 성공률"은 `export_finished ÷ (export_finished + export_failed)`. 집계 화면은 아직 없다.
