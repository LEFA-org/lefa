# 분석 이벤트 (S0 기반)

창작자 성장 계획(S0)의 이벤트 바닥이다. **지금은 어느 화면도 이 이벤트를 부르지 않는다** — S1부터 하나씩 연결한다.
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
| `signup_completed` | 가입을 마친 사람 | 아니오 | 아니오 (서버) | — | — |
| `import_completed` | 가져오기를 끝낸 창작자 | 아니오 | 아니오 (서버) | project | — |
| `work_published` | 작품을 공개한 창작자 | 아니오 | 아니오 (서버) | project | — |
| `media_rendered` | Media Lab에서 이미지 · 영상을 만든 창작자 | 아니오 | 예 (로그인 필요) | project (본인 것) | 형식 (`png` · `mp4` …) |
| `media_downloaded` | Media Lab 결과를 내려받은 창작자 | 아니오 | 예 (로그인 필요) | project (본인 것) | 형식 |
| `share_clicked` | 공유 버튼을 누른 사람 | 예 | 예 | project · post · profile | 방법 (`copy-link` · `x` …) |
| `external_link_clicked` | 창작자가 건 외부 링크(판매처 · SNS)를 누른 사람 | 예 | 예 | project · post · profile | 도착지 호스트 |
| `parts_exported` | 작품의 부품 목록을 내보낸 사람 | 예 | 예 | project | 형식 (`csv` · `xml` …) |
| `work_view` | 작품 페이지를 연 방문자 (하루 한 사람 한 번) | 예 | 아니오 (서버가 화면 데이터를 읽을 때) | project | — |
| `profile_view` | 프로필을 연 방문자 (하루 한 사람 한 번) | 예 | 아니오 (서버) | profile | — |

- `external_link_clicked` 연결 (S1): 작품의 판매 · 받기 링크는 서버의 `GET /out/:id`(`apps/api/src/routes/out.ts`)가 넘기기 전에 남기고, 남겼으면 그 링크의 `external_links.clicks`도 하나 올린다 (같은 곳에서 1분 120번을 넘으면 넘기기만 하고 세지 않는다). 프로필 링크는 브라우저가 `POST /api/events`(target profile)로 보낸다.
- **방문자 이벤트**는 창작자 본인(`viewerId == ownerId`)의 것은 세지 않고, 브라우저 정보가 없거나 봇이면 버린다. 나머지는 창작자가 한 일이라 본인의 것도 센다.
- `landing_view` · `work_view` · `profile_view`는 DB의 부분 유일 인덱스(`analytics_events_daily_once_idx`)로 한 사람이 같은 대상을 하루에 한 번만 남는다. 클릭류(`share_clicked` 등)는 누를 때마다 센다.
- 브라우저가 "공개했다 · 가입했다"고 말하게 두지 않는다 — `work_published` · `signup_completed` · `import_completed` · `work_view` · `profile_view`는 서버가 일이 끝난 자리에서 직접 `recordEvent`를 부른다.

## 필드 (`analytics_events`)

| 열 | 뜻 |
| --- | --- |
| `id` | 증가 번호 |
| `kind` | 위 목록의 11가지. DB `CHECK` 제약이 막는다 (목록은 `schema.ts`의 `ANALYTICS_EVENT_KINDS` 한 곳) |
| `target_kind` · `target_id` | 대상 (`project` · `post` · `profile`), 없을 수 있다. 지워진 대상의 숫자가 남도록 FK는 없다 |
| `owner_id` | 이 이벤트가 누구의 것에 관한 것인지(창작자). 계정을 지우면 함께 지운다 (`ON DELETE CASCADE`) |
| `day` | UTC `YYYY-MM-DD` |
| `visitor` | 그날의 익명 해시. 브라우저 정보도 로그인도 없는 서버 이벤트는 null |
| `source` | 정리한 유입처 (아래). **null은 "미확인"**, `'direct'`와 따로 센다 |
| `medium` · `campaign` | `utm_medium` · `utm_campaign` 정리한 것, 없으면 null |
| `country` | `CF-IPCountry` 헤더의 ISO-2 (`XX` · `T1` · 모르는 값은 null) |
| `detail` | 짧은 보충 (위 표) |
| `created_at` | 시각 |

인덱스: `(owner_id, day, kind)` — 창작자별 · 날별 집계, `(kind, day)` — 전체 퍼널, `(target_kind, target_id, day)` — 작품별.

## 유입처 정리 (`attribution`)

1. `utm_source`가 있으면 그것 (소문자 · 공백은 `-` · 글자 숫자 `. _ -` 만 · 64자까지).
2. 없으면 `referrer`의 **호스트만** (소문자 · `www.` · 포트 · 경로 · 검색어 · 계정 정보를 버림 · 100자까지).
3. referrer가 비었거나 우리 사이트(`APP_URL`의 호스트와 그 하위)에서 온 것이면 `'direct'`.
4. referrer가 있는데 읽을 수 없으면(`javascript:` · 깨진 값) `source = null` — **미확인 유입**. direct와 섞지 않는다.

`medium` · `campaign`은 같은 방식으로 정리한 `utm_medium` · `utm_campaign`.

## 소량 집계 보호 (`suppressSmall(rows, k = 5)`)

나라별 같은 통계에서 사람 수가 k명 미만인 줄은 보여 주지 않는다. 가려진 줄은 합쳐 `other`로 돌려주되 합이 k 미만이면 `null`(합계에서 빼 한 줄을 알아내지 못하게). 국가 통계를 만드는 S3에서 이 함수를 거쳐 화면에 낸다.

## `POST /api/events`

- 본문(JSON, `Content-Type: application/json`, 2KB까지): `{ kind, target?: { kind, id }, detail?, referrer?, utm_source?, utm_medium?, utm_campaign? }`.
- 받는 kind: `landing_view` · `share_clicked` · `external_link_clicked` · `parts_exported` · `media_rendered` · `media_downloaded`. 그 밖은 400.
- 본문이 깨졌거나 대상 형식이 틀리면 400, JSON이 아니면 415, 너무 크면 413, 너무 잦으면 429 (IP당 1분 120번, `LIMITS.eventsPerIp`). 횟수 기록의 키에는 IP 원문이 아니라 그날의 소금으로 만든 해시를 쓰고, 기존 횟수 기록과 같이 하루 뒤 정리된다.
- **받든 버리든 답은 같다(204).** 비공개 · 숨김 · 없는 대상, 봇, 본인 클릭도 204 — 어떤 것이 세어지는지 더듬어 볼 수 없게.
- 브라우저가 말한 주인은 믿지 않는다: 공유 · 외부 링크 · 부품 내보내기는 서버가 대상을 찾아 **남에게 공개된 것**(`lib/visibility`의 `projectPublic` · `postPublic`)일 때만 그 주인을 `owner_id`로 쓴다. Media Lab 이벤트는 로그인한 창작자만, 주인은 본인, 대상은 본인 프로젝트일 때만 붙는다.
- 국가 · 유입처는 요청 헤더와 본문에서 서버가 정리한다 (`CF-IPCountry`, 본문의 referrer · utm).

## 개인정보 — 수집을 켜기 전에 바꿔야 할 것

지금 개인정보 안내(`apps/web/src/routes/privacy.tsx` · ko/ja `legal.ts` · `docs/policies/privacy.md` 표)는 "광고 쿠키 · 제3자 분석 없음, 조회는 하루 한 번 해시, IP 저장 안 함"이다. 이 문장 자체는 계속 맞다(자체 수집, IP 미저장, 새 쿠키 없음). 그러나 **방문 횟수 외의 것**을 모으므로 수집을 켜는 슬라이스(S1 출시 게이트, 법무 검토)에서 다음을 넣는다.

1. 모으는 것 목록: 가입 · 가져오기 · 공개 · 공유 · 외부 링크 · 부품 내보내기 · 미디어 생성 같은 **이용 이벤트**, **유입처**(어느 사이트 · 캠페인에서 왔는지 — 주소의 경로 · 검색어는 저장하지 않음), **나라**(IP로 짐작한 ISO 국가 코드만, IP는 저장하지 않음).
2. 목적: 창작자에게 "누가 어디서 와서 무엇을 눌렀는지" 집계를 보여 주고 서비스를 개선. 광고 · 판매 · 제3자 제공 없음.
3. 보존 기간을 정한다 (이 기반에는 정리 작업이 없다 — 기간이 정해지면 워커의 정리 작업으로 지운다. 지금은 계정 삭제 시 `owner_id`로 함께 지워지는 것만 있다).
4. 소량 집계 보호: 사람 수가 적은 나라 · 유입처는 창작자에게도 보이지 않는다.
5. 거부(옵트아웃) 방법을 둘지 정한다 (예: Do Not Track · `Sec-GPC` 존중, 또는 Settings의 끄기). 방문자 이벤트에서 `DNT: 1` · `Sec-GPC: 1`을 존중하려면 `recordEvent`에서 거르면 된다 — 정책 결정 후에 넣는다.
6. 처리방침 표(`docs/policies/privacy.md`)에 "이벤트" 줄을 추가: 목적 · 항목 · 보존 · "IP · 브라우저 정보 저장 안 함".
7. `CF-IPCountry`는 운영 서버까지 도착하는지 확인 후 국가 항목을 켠다 (S0 `CF-IPCountry` 확인 작업). 도착하지 않으면 `country`는 계속 null이고 이벤트 수집에는 영향이 없다.

운영 설정: 운영 `.env`의 `STATS_SALT`는 비밀 값이어야 한다 (기본값 `lefa-stats`이면 소금을 아는 사람이 해시를 되짚을 수 있다).
