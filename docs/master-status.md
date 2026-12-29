# Master Checklist 구현 상태

`LEFA_MASTER_IMPLEMENTATION.md`(v2.0)의 항목을 실제 코드와 대조한 결과다. 기준은 lefa `2372423`, litor `a2197c9`(2026-11-29)이다. 코드를 읽고 판단했고, 단계가 끝날 때마다 갱신한다.

- **Done:** 코드가 있고 완료 기준까지 맞는다.
- **Partial:** 코드는 있지만 기준에 빠진 것이 있다.
- **Missing:** 코드가 없다.
- **Human:** 사람의 결정이나 외부 계정 · 심사가 먼저 필요하다.

체크리스트에 [x]로 표시돼 있어도 기준에 못 미치면 Partial로 내렸다(01-02 · 04-03 · 04-04 · 04-05 · 05-01 · 09-02 · 10-02 등).

## 요약

아래 표의 숫자는 이 문서의 행에서 센 것이다(12 · 15는 묶음 항목).

| 영역 | Done | Partial | Missing | Human |
| --- | ---: | ---: | ---: | ---: |
| 01 기반 | 7 | 3 | 0 | 0 |
| 02 계정 | 8 | 0 | 0 | 1 |
| 03 커뮤니티 | 10 | 0 | 0 | 0 |
| 04 프로젝트 · Studio | 10 | 0 | 0 | 0 |
| 05 3D | 11 | 1 | 0 | 0 |
| 06 Import | 18 | 2 | 3 | 1 |
| 07 Litor | 19 | 0 | 0 | 0 |
| 08 보안 | 12 | 0 | 0 | 0 |
| 09 Build Ready | 10 | 1 | 0 | 0 |
| 10 Build Mode | 8 | 0 | 0 | 0 |
| 11 Easy Buy | 11 | 3 | 1 | 6 |
| 12 디지털 마켓 | 0 | 0 | 11 | 0 |
| 13 운영 | 8 | 0 | 2 | 1 |
| 14 출시 | 0 | 1 | 3 | 5 |
| 15 확장 (매거진 제외) | 0 | 0 | 0 | 5 |

## 지금 고쳐야 하는 결함 (1단계 맨 앞)

모두 코드에서 직접 확인했다.

1. ~~**댓글 권한 (08-11):**~~ **고침 (1단계 A)** — `lib/feedback.ts` `postComment`는 글자 수만 본다. 비공개 · 초안 프로젝트와 게시물, 댓글을 끈 프로젝트에도, 차단한 계정도 ID만 알면 댓글을 쓸 수 있다. 속도 제한도 없다.
2. ~~**비공개 리비전 노출 (08-01 · 08-02):**~~ **고침 (1단계 B)** — `revisionAccess`가 프로젝트 공개 여부만 본다(`visible = owner || project_status === 'published'`). 공개 프로젝트에 Sync한 비공개 버전도 변환이 끝나면 `?v=N` · `/api/revisions/:id/*` · BOM CSV로 열린다. Litor 업로드에서 `current`를 빼면 그 버전이 바로 공개된다.
3. ~~**늦게 끝난 옛 버전이 공개됨 (08-06):**~~ **고침 (1단계 B)** — 변환이 끝나면 번호를 비교하지 않고 current로 바꾼다. 웹의 "다시 시도"는 늘 current로 만든다.
4. ~~**동시 업로드 (08-03):**~~ **고침 (1단계 B)** — 번호를 `max + 1`로 정하고 원본 키가 `sources/{id}/{number}/{name}`이다. 같은 이름으로 동시에 올리면 원본이 덮이고 500이 난다.
5. ~~**비공개 파일이 URL로 열림 (08-12 · 01-09):**~~ **고침 (1단계 C)** — `/files/media/*`가 권한 확인 없이 `public, immutable`로 나간다. 초안 사진 · 설명서 PDF · Import 임시 사진(EXIF 위치 정보 포함)이 여기에 해당한다.
6. ~~**계정 선점 (02-02):**~~ **고침 (1단계 D)** — 이메일 인증이 없다. 그래서 남의 이메일로 먼저 가입해 두면, 그 사람이 나중에 Google로 로그인할 때 그 계정에 연결되고, 먼저 가입한 사람의 비밀번호도 계속 통한다.
7. ~~**커버 지정 (04-05):**~~ **고침 (1단계 A)** — `setCover`가 media가 이 프로젝트 것인지 확인하지 않는다.
8. ~~**재설정 토큰이 로그에 (01-07 · 02-09):**~~ **고침 (1단계 D)** — `sendMail`이 메일 본문을 콘솔에 찍는다. `seed()`는 환경 확인 없이 사용자를 비우고, 공개된 비밀번호로 staff 계정을 만든다.
9. ~~**부품 중복 가져오기 (09-02):**~~ **고침 (1단계 E)** — 같은 파일을 두 번 가져오면 수량이 두 배가 된다.
10. ~~**사진 프로젝트에 댓글 없음 (04-02):**~~ **고침 (1단계 A)** — 댓글 입력이 3D 탭 안에만 있다.

## 01 기반 아키텍처 · 디자인 시스템

| ID | 상태 | 빠진 것 / 메모 |
| --- | --- | --- |
| 01-01 | Done | 공개 SSR · 인증 화면 · 프록시. `apps/web/.next/`는 옛 빌드 찌꺼기(무시됨) |
| 01-02 | Done | `packages/db/test/migrate.int.test.ts`: 빈 DB에 처음부터 끝까지 두 번(두 번째는 할 것 없음), 앞 절반만 있던 예전 DB에 나머지를 이어서 — 있던 사용자 · 프로필 · 프로젝트가 남고 새 열은 기본값. `runMigrations()`로 꺼내 테스트와 `pnpm db:migrate`가 같은 코드를 쓴다 |
| 01-03 | Done | 패키지 7개, 변환기는 `packages/pipeline/src/convert.ts` 하나 |
| 01-04 | Done | E2E `29-mobile-a11y`: 주요 화면 12곳을 라이트 · 다크에서 axe(WCAG 2 A · AA)로 검사, serious · critical 0. 걸린 것 고침: Library · Notifications 탭이 없는 패널을 가리키던 것(`TabPanel`로 감쌈), 제작 기록 썸네일 링크 이름 |
| 01-05 | Done | E2E `29-mobile-a11y`: 390×844 터치 화면에서 같은 화면들이 가로로 넘치지 않고, 아래 탭으로 Search · Library · Explore를 오간다 |
| 01-06 | Done | 코드 안 링크는 모두 있는 라우트를 가리킨다. 휴대폰 Profile 탭이 `/@handle`에서 현재로 표시되고, 내 프로필 ⋯ 메뉴에서 Studio · 주문 · (staff) Ops · 설정 · 로그아웃으로 간다(휴대폰엔 머리 계정 메뉴가 없다). E2E `17-navigation`: 머리 · Studio · 설정 메뉴가 열리고 현재로 표시, 휴대폰 경로 |
| 01-07 | Done | `lib/env.ts`: `LEFA_ENV`(development · test · staging · production). 배포 환경은 https `APP_URL` · `DATABASE_URL` · `API_ORIGIN` · `STORAGE_DIR` · `NODE_ENV=production`이 없거나 테스트 DB면 API · 워커가 뜨지 않고 seed를 거절한다. 실제 결제는 production에서만. 오류 · 작업 로그는 비밀(주소 비밀번호 · 토큰 · code)을 가린다. 쓰지 않던 `SESSION_SECRET` 제거(`env.test.ts`) |
| 01-08 | Partial | **2026-12-28부터 `lefa.pics`는 Cloudflare Workers예요 (`docs/cloudflare-api-workers.md`의 "운영 배포"). 서버 배포 스크립트는 모사 서버만 다뤄요. 아래는 그 전의 기록이에요.** `scripts/deploy.sh`(setup · deploy · rollback · status): 서버에 릴리스 폴더와 `current` 링크, 설치 · 빌드 · `pg_dump` 백업 · 마이그레이션 · systemd 재시작 · 응답 확인(`/api/search`와 웹 `/`), 응답이 없으면 직전 릴리스로 되돌린다. `.github/workflows/deploy.yml`: main의 CI가 통과하면 SSH로 자동 배포(배포 전용 키는 저장소 Secrets, 더 새 커밋이 있으면 건너뜀). EC2 한 대(Ubuntu 26.04 · 2GiB · `lefa.pics` — Cloudflare Tunnel → nginx → web)에 2026-12-02 첫 배포와 자동 배포를 확인했다. 시험하지 못한 것: 응답 없는 새 릴리스의 자동 복구(롤백은 DB 마이그레이션을 되돌리지 않는다). 남은 것: 전용 헬스 엔드포인트, 스테이징, 메모리(2GiB에서 전환 뒤 응답 확인이 약 90초), SSH 22번이 모든 IP에 열려 있음, 서버 `.env`의 비밀(Google 로그인 · 메일) 채우기, 모니터링 · 알림 |
| 01-09 | Partial | 비공개 미디어 접근은 막았다. 남은 것: S3 호환 저장소 · 백업 — 계획상 7단계(운영 인프라, 01-08 배포와 함께). 저장소 업체를 먼저 정해야 한다(사람). 배포 때마다 마이그레이션 전에 `pg_dump`를 서버 디스크에 남기지만(최근 10개) 오프사이트 백업은 아니다 |
| 01-10 | Partial | `MAIL_PROVIDER=smtp`로 실제 발송(`lib/outbox.ts`, nodemailer — Gmail은 앱 비밀번호). 가입 확인 · 비밀번호 재설정 · 데이터 준비 · 알림 메일이 같은 길을 쓰고, 보내기가 실패해도 가입 · 재설정 · 내보내기는 막지 않으며 실패한 알림은 "보냈다"고 적지 않아 다시 시도한다(`mail.test.ts`). 테스트 메일이 Gmail 받은편지함에 도착(2026-12-02). 기본은 `log`이고 테스트 · E2E는 늘 `log`다. 남은 것: 앱의 실제 가입 · 재설정 흐름으로 도착 확인, 도메인 발신 주소 + SPF · DKIM, 운영용 서비스(개인 Gmail은 하루 약 500통), 주문 · 견적 메일(직접 판매를 켤 때) |

## 02 계정 · 프로필 · 개인정보

| ID | 상태 | 빠진 것 / 메모 |
| --- | --- | --- |
| 02-01 | Done | 가입하면 확인 메일(3일, 한 번), 설정에서 다시 보내기, 메일 주소마다 15분에 5번 실패 제한(`auth-email.int.test.ts`, E2E `14-verify-email`). E2E `30-auth-session`: 로그아웃 → 재설정 메일 → 새 비밀번호(다른 기기 세션은 끊김, 한 번 쓴 링크는 다시 안 됨, 예전 비밀번호는 안 됨) → 기한 지난 세션은 로그인으로 |
| 02-02 | Done | 확인된 계정에만 그대로 잇고, 확인 안 된 같은 메일 계정은 비밀번호 · 세션을 끊고 잇는다(`google.test.ts`). 기존 계정은 마이그레이션 0015에서 확인된 것으로 둔다 |
| 02-03 | Human | 운영 도메인 OAuth 설정 |
| 02-04 | Done | 공개 화면 반영 테스트 없음 |
| 02-05 | Done | 테스트 없음 |
| 02-06 | Done | 쓰기(댓글 · 좋아요 · 저장 · 팔로우 · 댓글 좋아요)와 읽기 모두: 피드 · 검색 · 갤러리 · 창작자 목록 · 댓글에 더해 프로젝트 상세(`projectVisible`) · 컬렉션 · 프로필. 나를 차단한 사람의 프로필은 404, 내가 차단한 사람은 머리와 Unblock만(작품 · 글 · 컬렉션 숨김). `community.int.test.ts`, E2E `27-community` |
| 02-07 | Done | Settings › Account & privacy (Figma A01 · Account & privacy / Data download ready / Delete account / order open, A02). 탈퇴(`lib/account-delete.ts`): 비밀번호(Google 전용은 DELETE) · 확인 체크, 결제 끝난 진행 중 주문이 있으면 막는다. 로그인 · 세션 · 토큰 · 프로필 · 작품 · 게시물 · 사진 · 관계 · 목록은 바로 지우고, 남의 글에 단 댓글은 내용만 지운다(답글 유지), 주문은 받는 사람 · 연락처 · 주소를 가려 5년 보관, 결제 전 주문은 취소. users 행은 빈 껍데기(`deleted_at`)로 남고 메일은 다시 쓸 수 있다. 내보내기(`lib/data-export.ts`): 워커가 JSON + 원본 zip, 메일 알림, 7일 뒤 정리. `account-delete.int.test.ts` · `data-export.int.test.ts` · E2E `18-delete-account` |
| 02-08 | Done | 체크아웃이 지난 주문 주소로 칸을 채우지 않는다. 지난 주문이 있으면 "Send it to the address from my last order"(받는 사람 · 주소 · 어느 주문인지)와 "Send it somewhere else"(빈 칸) 중 고르고, 고른 주소는 서버가 그 주문에서 다시 읽어 이 주문에만 복사한다. 주소록 · 프로필 주소는 없다(Figma DC05 · last order’s address / somewhere else, DCM03). `shipping.int.test.ts`, E2E 08 |
| 02-09 | Done | 로그인 실패 제한(계정 · IP), 비밀번호를 바꾸면 다른 세션 종료, 로그에 토큰 없음. `isolation.int.test.ts`: 남의 토큰은 안 보이고 못 지운다, 남의 Wanted · 부품 사기 · 초안 · 주문 · 운영 화면은 404, Litor 토큰은 자기 계정만. 세션 목록 화면은 아직 없다(다른 세션 모두 로그아웃만) |

## 03 커뮤니티 · 탐색

| ID | 상태 | 빠진 것 / 메모 |
| --- | --- | --- |
| 03-01 | Done | Show more(`?page=N`, 20개씩 최대 10쪽, 앞쪽 목록은 그대로 두고 이어 붙인다, 탭 · 거르기를 바꾸면 1쪽부터). For you · Trending 순위와 콜드 스타트는 03-09(`docs/discovery.md`). 차단 · 숨김 · 비공개는 `postVisible` 하나로 (`community.int.test.ts`) |
| 03-02 | Done | 갤러리도 Show more(30개씩, 최대 10쪽). 차단한 사람의 프로젝트는 보이지 않는다 |
| 03-03 | Done | 결과가 하나도 없으면 공개 작품의 제목 · 분류 · 태그와 핸들에서 가장 비슷한 낱말로 고쳐 찾는다(pg_trgm similarity ≥ 0.3, "Nothing matched … Search for … instead", `?exact=1`이면 그대로). 차단한 사람의 작품 · 글 · 사람은 검색에 없다. 빈 결과는 Try 낱말 · 인기 프로젝트. 키보드: ⌘K 검색창, 결과 탭은 링크 (`community.int.test.ts`, E2E 27) |
| 03-04 | Done | — |
| 03-05 | Done | 테스트 없음 |
| 03-06 | Done | 좋아요 · 저장 · 팔로우가 켜고 끄기로 돌아오고, 로그인 · 볼 수 있는 대상 · 차단을 본다, 자기 팔로우는 아무것도 하지 않는다(`community.int.test.ts`). 다시 좋아요해도 알림은 한 번(03-08) |
| 03-07 | Done | 대상이 지워진 경우의 테스트 없음 |
| 03-08 | Done | 댓글 좋아요 알림(`comment_like`, 좋아요 설정을 따른다). 게시물 · 댓글 모두: 한 사람의 좋아요는 한 번만 알리고, 읽기 전에 취소하면 거둬들이고, 다시 눌러도 또 알리지 않는다. 자기 것 · 차단한 사이는 알리지 않는다 (`moderation.int.test.ts`) |
| 03-09 | Done | `docs/discovery.md`: For you(반응 ÷ 시간, 팔로우 ×2, 한 사람 두 개까지) · Trending · Following, 콜드 스타트(7일), 추천에서 검토 대기 신고 3건 이상 · 내가 신고한 것 제외. 숨김 · 정지 · 비공개 · 차단은 어디서나 |
| 03-10 | Done | 저장한 프로젝트의 이름 있는 컬렉션(COL01–03). 기본 비공개, 공개면 프로필 · /collections/:id에 — 보는 사람이 볼 수 있는 프로젝트만. 담으면 저장, 저장을 풀면 모든 컬렉션에서 빠짐, 컬렉션을 지워도 저장은 남음. 100개 · 500개 한도 (`collections-support.int.test.ts`, E2E 24) |

## 04 프로젝트 · Studio

| ID | 상태 | 빠진 것 / 메모 |
| --- | --- | --- |
| 04-01 | Done | 데이터가 없을 때 탭을 숨기는지 테스트 없음 |
| 04-02 | Done | 3D 없는 프로젝트는 Overview에서 댓글을 쓴다. E2E `13-photo-project` |
| 04-03 | Done | 남에게 Buildable로 보이는 조건: 주인이 Buildable을 골랐고, 현재 버전이 부품 목록 있는 3D 모델이고(`part_count > 0`), 공개된 설명서 PDF나 모델 안 조립 단계(`capabilities.steps`)가 있다(`buildableReady`). 아니면 태그 · 갤러리 · Buildable 필터에서 Showcase. Studio는 Buildable을 고르면 무엇이 빠졌는지 체크리스트. 예전 변환본의 steps는 워커 정리가 manifest에서 채운다 (`studio-basics.int.test.ts`, E2E 28) |
| 04-04 | Done | 프로젝트 · 게시물 편집기: 저장 안 한 변경이 있으면 창 닫기 · 새로고침은 브라우저가, 앱 안 다른 화면으로 가면 "Leave without saving?"(Keep editing / Leave)이 묻는다. 같은 화면 안 탭 이동 · 저장 뒤 이동은 묻지 않는다(`UnsavedGuard`, E2E 28) |
| 04-05 | Done | 표지는 갤러리 사진만. 갤러리 순서: 끌어 놓기와 ← → 버튼(키보드 · 터치), 지금 갤러리 전부를 새 순서로만 받는다. 공개된 프로젝트는 Publish changes 전까지 남에게 예전 순서("New photo order") (`studio-basics.int.test.ts`) |
| 04-06 | Done | 실패해도 current가 그대로인지 단언하는 테스트 없음 |
| 04-07 | Done | — |
| 04-08 | Done | Studio › Model versions › Compare versions(S05 compare + pins): 안정 부품 ID로 두 버전을 견줘 더해짐 · 빠짐 · 바뀜(색 · 움직임 · 다른 부품)을 부품 · 색마다 묶고, 두 3D 칸에 색을 입혀 줄을 누르면 둘 다 그 부품으로. 카메라 맞추기. 지금 버전의 핀이 새 버전으로 가면 어떻게 되는지(Publish와 같은 pinImpact) (`studio-tools.int.test.ts`, E2E 25) |
| 04-09 | Done | Feedback Manager에서 여러 핀을 골라 Mark resolved · Reopen(S04 bulk): 확인 대화상자, 핀마다 권한 확인, 안 된 것은 까닭과 함께 남겨 두고 된 것은 그대로(부분 실패, "Resolved 2 of 3"). 한 번에 100개 |
| 04-10 | Done | Studio › Stats(ST01): 7 · 30 · 90일의 조회 · 저장 · 좋아요 · 댓글 · 새 팔로워와 그 앞 기간 견줌, 날마다 조회, 작품마다. 조회는 하루 한 사람(또는 브라우저) 한 번 — 날마다 바뀌는 소금의 해시만 남기고 IP · 브라우저 정보는 저장하지 않음, 주인 · 봇 제외(`page_views`). 다른 사이트 숫자는 더하지 않고 주인만 본다 |

## 05 3D Viewer · 피드백

| ID | 상태 | 빠진 것 / 메모 |
| --- | --- | --- |
| 05-01 | Done | `packages/pipeline/test/formats.test.ts`(실제 litor-pack): .mpd(하위 모델) · .io(Studio 압축의 model.ldr) · .litor(단계 있는 v3) 성공, 모델 없는 .io · 깨진 압축 · 깨진 .litor · 부품 없는 .mpd는 이유와 함께 실패하고 패키지를 남기지 않는다. 성공 · 실패 모두 원본은 그대로. .ldr은 `convert.test.ts`. 참고: 로컬 litor-pack(11-29)은 v14 이상 .litor를 못 읽는다 — 배포 때 변환기를 Litor와 같은 버전으로 |
| 05-02 | Done | 선택 ID와 핀 ID가 같은지 보는 단위 테스트 없음 |
| 05-03 | Done | 포즈 뒤 핀 위치 테스트 없음 |
| 05-04 | Done | 핀 다시 붙이기는 Litor API로만 된다(웹 화면 없음) |
| 05-05 | Done | 분석이 없을 때 "미지원" 대신 숨긴다 |
| 05-06 | Done | 버전마다 기본 시점(`revisions.camera`): Studio 모델 미리보기의 Set as default view · Use automatic view. 프로젝트 3D 탭은 그 시점으로, 게시물은 게시물 프리셋 → 버전 기본 시점 순. 서버가 모양 · 범위를 확인하고(`cleanCamera`), 뷰어가 모델 크기에 맞는지 다시 확인해 맞지 않으면 자동 시점. Reset도 기본 시점으로 (`viewer-pins.int.test.ts`, E2E 26) |
| 05-07 | Done | litor-pack `manifest.unmatched`(그려지지 않은 인스턴스 ID · 아무도 모르는 부품의 이름과 수, Litor PR) → `revisions.unmatched`. Studio는 "N of M parts mapped · K unknown parts left out", 버전 화면은 빠진 부품 목록과 로그. 필드가 없는 예전 변환본은 "weren’t counted for this version" — 숫자를 만들지 않는다 |
| 05-08 | Done | 스레드의 답글 칸 Attach to 3D → 부품에 핀을 단 답글("Replying to #N · 이름", 맨 위 스레드에 달리고 그 사람에게 알림). 3D 화면의 핀 카드에 Replying to · edited, 쓴 사람만 Edit(서버도 확인). 답글 핀을 열면 그 스레드가 열린다 |
| 05-09 | Done | 웹의 Pose 버튼 · 관절 슬라이더를 뺐다. Litor에서 만든 포즈를 고르는 메뉴, 핀에 저장된 포즈, `?pose=`는 그대로 |
| 05-10 | Done | 웹 WASM 없음 |
| 05-11 | Partial | `pnpm perf:viewer`: 1만 부품(368만 삼각형) 모델을 litor-pack으로 만들어 실제 GPU(Apple M5)에서 로딩 · 프레임 평균/p95 · 그리기 · 고르기 · 메모리를 잰다(`docs/viewer-performance.md`). 데스크톱 · 모바일 흉내 모두 60fps. 남은 것: 휴대폰 실기기 측정(사람) |
| 05-12 | Done | GPU ID 버퍼(부품 번호 + 깊이): 고르기 · 핀 가림을 픽셀로. 핀 40개에서 데스크톱 50→16.7ms, 모바일 흉내 207→16.7ms. 가림은 움직이는 동안 100ms마다, 멈추면 바로. 레이캐스트와 일치 97~98%(다른 경우는 실루엣 경계 · 자기 부품 뒷면). LOD는 실기기 결과를 보고 litor-pack에서(검토 기록), 선택 제한은 필요 없음. 회귀: `pnpm perf:viewer --check` |
| 05-13 | Partial | 테두리 Edges (2026-12-09, 브랜치 `viewer-edges`): 끔 · 얇게(기본) · 또렷하게. 부품 형상마다 단단한 모서리(38°)를 한 번 뽑아 두꺼운 선 사각형으로 그리고, 부품 인스턴스 행렬 · 색을 같이 쓴다(`packages/viewer/src/edges.ts` · `edge-look.ts`). 작품 · 게시물 · 조립 단계 도구 줄 단추(휴대폰은 아래 시트), 이 기기에 기억(localStorage), 주인 기본값은 Studio Showcase › Edges for visitors(`projects.showcase.edges`, 마이그레이션 없음), Studio 게시물 미리보기 · 버전 비교(단추 하나로 둘 다). 삼각형 200만 넘는 모델은 처음에 끄고 "Turn on anyway"를 보여 주며, 켠 큰 모델은 움직이는 동안 선을 숨긴다. 뷰어 기본(Media Lab · 성능 측정)은 끔. 테스트: 뷰어 단위 · `showcase-settings.int.test.ts` · E2E 118. 남은 것: Media Lab 편집기 · 내보내기의 테두리(VE08 · VM04), 진짜 LDraw type-2 선(litor-pack이 glb에 선을 넣어야 하고 Litor 계약 확인 필요), 조립 단계에서 이번 단계 새 부품만 또렷하게(주인 결정), 휴대폰 실기기에서 선 굵기 · 색 확인(사람) |
| 05-14 | Partial | 실제 레고 2단계 (2026-12-09, 브랜치 `viewer-realistic`): 겉면 — parts.json의 LDraw 색 이름 · 번호와 부품 이름(타이어)으로 크롬 · 메탈릭 · 진주 · 고무 · 무광 · 투명 · 반짝이 · 얼룩을 정한다(변환기 · Litor 계약 변경 없음, `packages/viewer/src/realism.ts`). 크롬은 전용 환경 지도, 반짝이 · 얼룩은 셰이더 알갱이. 둥근 모서리(가짜 bevel) — 부품 상자 기준으로 모서리 근처 법선을 셰이더에서 휜다(형상 추가 없음). 품질 Standard · Realistic: 뷰어 기본은 Standard(Media Lab · 성능 측정), 작품 화면 · Studio 미리보기 · 버전 비교는 기기 · 모델로 자동(휴대폰 · 약한 기기 · 삼각형 200만 넘는 모델은 Standard), `?quality=` · `lefa:quality`가 먼저. 성능은 `docs/viewer-performance.md`(1만 부품 Realistic 그리기 9.3 → 12.8ms, 60fps 유지). 남은 것: 품질을 고르는 화면(주인 결정), AO(후처리라 이번엔 안 함), 휴대폰 실기기 · 움직일 때 반짝임 확인(사람), TBD 값을 실제 사진과 맞추기(사람) |
| 05-15 | Partial | 품질 고르기 (2026-12-09, 브랜치 `viewer-quality-ui`): 3D 도구 줄의 테두리 단추를 "View options"(보기 옵션)로 바꾸고, 같은 창에 Quality(품질) 칸 — Auto(기본, 기기 · 모델로) · Standard · Realistic. Auto를 고르면 지금 무엇인지("Now: Realistic") 보인다. Standard · Realistic만 이 기기에 저장(`lefa:quality`), Auto는 키를 지운다. 고르면 열린 뷰어에 바로(새로 고침 없이), 큰 모델에서 Realistic을 골라도 따른다. 순서는 `?quality=` → 저장값 → 자동(`realism.ts` `qualityState` · `writeQualityChoice`). 작품 · 게시물 · 조립 단계 · Studio 미리보기 · 버전 비교(둘 다 같이) 모두. 창은 무대가 전체 화면일 때만 무대 안, 아니면 문서에 띄워 작은 미리보기에서도 잘리지 않는다. 테스트: 뷰어 단위 · E2E 118(키보드 · 저장 · Auto · `?quality=` · 휴대폰 시트 44px · axe). 남은 것: 주인 기본 품질(Showcase, 이번엔 안 함), 느릴 때 자동으로 Standard로 내리기(안 함), 휴대폰 실기기 확인(사람) |

## 06 External Import

| ID | 상태 | 빠진 것 / 메모 |
| --- | --- | --- |
| 06-01 | Done | `docs/import-survey.md`: 세 가지 가져오기(Studio Import · 링크 하나 · 부품 목록)의 DB · API · 워커 · 화면 코드 경로, 출처별 지원 범위와 필요한 키, 테스트와 실행 결과(2026-12-01 import 테스트 33개 통과), 새로 만들기 전에 쓸 모듈, 코드에서 본 빈 곳 15개(06-03 · 05 · 08 · 09 · 10 · 11 · 13 · 15 · 19 · 20 · 21 · 22 · 24) |
| 06-02 | Done | Studio 메뉴 하나, 새 프로젝트 · 프로필 · 프로젝트에서 진입 |
| 06-03 | Done | `lib/import/providers.ts`: provider마다 압축을 같은 `Candidate`(externalId · caption · takenAt · folder · sourceUrl · files)로 읽고, 모으기는 provider를 모른다. 새 출처는 같은 모양으로 더한다(`import.test.ts` 계약 테스트) |
| 06-04 | Partial | Instagram 내보내기의 알려진 형식을 읽는다: 2024~ `your_instagram_activity/content/posts_N.json` · 릴스 `reels.json` · IGTV, 2021~ `content/posts_N.json`, ~2020 `media.json`, 배열 · `{ media }` 모양, 같은 게시물이 두 파일에 있으면 하나. HTML이면 JSON으로 다시 받으라고 안내. 남은 것: 실제 계정 내보내기 파일로 확인(사람) |
| 06-05 | Done | 저장하는 모든 사진에서 EXIF · XMP · 글 조각을 뺀다(JPEG은 회전만, `strip-meta.test.ts`). 갤러리는 프로젝트당 100장(Studio · Litor 모두 넘으면 거절), 한 번에 20장 |
| 06-06 | Done | 압축 파일 수 20만 · 위험한 이름(../ · 절대 경로)이면 압축째 거절, 10MB 넘게 200배 넘게 풀리는 항목은 폭탄으로 건너뜀, 게시물당 사진 20장, 작업당 꺼내는 양 10GB(넘으면 거기까지 모으고 알림), 가짜 확장자 · 깨진 파일은 실패 항목. 꺼낸 것은 무작위 이름이라 압축 안 경로로 쓰지 않는다(`import-safety.int.test.ts`) |
| 06-07 | Human | Meta 앱 심사 |
| 06-08 | Missing | 외부 계정 테이블 · 연결 관리 |
| 06-09 | Done | 모으기: 다시 돌면 이미 모은 항목을 건너뛴다. 만들기: 프로젝트를 만들자마자 묶음에 적어 이어 쓰고, 항목마다 사진 기록 · 갤러리 · 가져옴 표시를 한 트랜잭션에, 게시물도 만든 것과 표시를 함께. 멈췄다 다시 돌려도 프로젝트 · 사진 · 게시물 · 출처가 하나 |
| 06-10 | Done | 검색 · LEGO만 · 사진/영상 · 기간(From/To, 연도 바로가기) · 정렬 · 전체/개별 선택 · 이미 가져온 항목 표시. 기간 밖에서 고른 것은 그대로 두고 알려 준다 (E2E 19) |
| 06-11 | Done | 가져온 원본(외부 ID · 파일 해시)을 `import_seen`에 따로 남겨 기록을 지워도 다음에 중복으로 표시(0021이 지금까지 것을 채움). 링크 주소도 정규화해(유튜브 · 인스타그램 · 비메오 모양 통일, 추적 파라미터 제거) 같은 작품에 같은 링크는 하나. 같은 압축을 다시 돌려도 초안이 하나(`import-safety.int.test.ts`), 중복은 사람마다 따로 |
| 06-12 | Done | `saveOrganization` 테스트(묶음 · 역할 · 제외 · 이미 만든 묶음 유지 · 남의 프로젝트/다른 작업 항목 거절). 가장 늦은 글도 제작 기록으로 바꿀 수 있게 고침 |
| 06-13 | Done (키 대기) | 고르기 "Sort with AI": 동의 창(보내는 것 · 안 보내는 것) 뒤 고른 글의 본문(계정 · 링크 지움)과 사진 한 장만 보낸다. 확신 0.6 아래는 Unsure, 0.8 이상 레고 아님만 고르기를 풀고 다시 고를 수 있다. 실패해도 손으로 하는 흐름 그대로. `AI_PROVIDER=gemini`와 결제 키를 넣으면 켜진다 (지금은 none, E2E는 fake) |
| 06-14 | Done (키 대기) | 묶기 "Suggest with AI": 한 글은 한 묶음에만, 확신 0.6 아래 묶음은 풀어 Not grouped로, 만든 묶음은 건드리지 않는다. "AI suggested" 표시, 사용자가 나누고 옮긴다 |
| 06-15 | Done (키 대기) | 제목 · 설명 · 태그 · 표지 · 제작 기록/완성 역할 제안. 태그는 본문에 있는 말만, 설명은 본문에 없는 숫자(부품 수 등) · 제작자 · 저작권 문장을 지운다. 원래 본문은 그대로 둔다. 번역은 하지 않는다 |
| 06-16 | Done | 중간 장애에도 중복 없음(06-09) |
| 06-17 | Done | 기존 프로젝트에 더하기는 사진 · 제작 기록 · 출처를 한 트랜잭션에(실패하면 복사본까지 지우고 프로젝트 그대로), 주인 확인 · 잠금, 갤러리 한도는 검토 단계와 처리 때 두 번 확인. 검토 화면에 "What gets added / Stays as it is" 요약 (Figma IMP-08 · Add to a project / Not enough room) |
| 06-18 | Done | `posts.origin` · `media.origin`(provider · 외부 ID · URL · 원래 날짜 · 계정, 0022). 만든 날짜는 가져온 때, 원래 날짜는 "Originally posted on Instagram · Sep 18, 2023"로 따로(글 · 피드 · Build Log), Build Log는 원래 날짜 순. 출처 링크는 게시물 주소가 없으면 계정 주소. 좋아요 · 댓글은 옮기지 않는다 |
| 06-19 | Done | 재시도 · 삭제 테스트 없음 |
| 06-20 | Missing | Flickr("곧" 카드만 있고, 기준은 미지원이면 숨기기) |
| 06-21 | Partial | MOC 링크는 출처로만 남긴다: 이름은 주소(`/mocs/MOC-번호/디자이너/이름/`)에서 만들고 페이지는 요청하지 않는다. 링크 화면이 "부품 목록은 MOC 페이지의 CSV를 내 부품에 가져오라"고 안내한다(기존 Rebrickable CSV 가져오기). **MOC 정보를 공식 API로 가져올 수는 없다** — `lego/mocs`는 404, 세트에도 없고(2026-12-02, 키로 직접 호출), 페이지는 Cloudflare 봇 확인으로 막혀 있다. 우회 도구(쿠키 재사용 스크래퍼)는 쓰지 않는다. 남은 것: Rebrickable에 연동 문의(원할 때), 개요 화면의 "Coming soon" 표시 정리 |
| 06-22 | Done | 링크만 남긴다(복제 없음). 유튜브 · 비메오는 누를 때만 공식 플레이어(youtube-nocookie · dnt), 나머지는 제목 붙은 링크. 프로젝트 편집 "Links and videos" · Import "Link one post"(외부 링크 · Rebrickable · Instagram). SSRF: http(s) · 80/443만, 이름이 푼 주소가 하나라도 내부망이면 거절(v4 매핑 · NAT64 · 6to4 포함), 확인한 주소로만 접속, 리다이렉트마다 다시 확인, 512KB · 5초, HTML · JSON만, 사용자당 시간 한도 (0023, 단위 42 · 통합 6 · E2E 20) |
| 06-23 | Done | 가입 14일 안 · 작품 없음 · 닫지 않았으면 Explore 맨 위에 건너뛸 수 있는 가져오기 안내. Not now는 `users.dismissed_hints`에 남아 다른 기기에서도 다시 안 보인다. Studio 대시보드 안내(IMP-E2)는 그대로 |
| 06-24 | Partial | 보존 기간: 끝난 가져오기의 임시 파일은 7일 뒤, 끝내지 않은 가져오기는 30일 뒤 취소하고 지운다(워커 정리, 기록 화면에 안내). 탈퇴하면 올린 압축(`imports/<작업>`)까지 바로 지우고, 작업 행이 없는 임시 파일(예전 탈퇴가 남긴 압축)은 워커 정리가 지운다. 남은 것: 외부 계정 연결 해제(06-08과 함께) |

## 07 Litor 연동

| ID | 상태 | 빠진 것 / 메모 |
| --- | --- | --- |
| 07-01 ~ 07-09 | Done | `litor.int.test.ts` · `litor-writes.int.test.ts`, Rust `tests/api.rs` · `signin.rs`. 07-08: Rust가 보내는 `revision` 필드를 서버가 무시한다 |
| 07-10 | Done | 실제 서버 응답 54개(성공 · 오류)를 Litor 클라이언트가 그대로 읽는다 — `contracts/litor/*.json` → Litor `tests/contract.rs`, CI `litor-contract` 작업. 찾아 고친 것: 2^63 이상의 부품 id가 500(`u64` 열 · `u64_text`), 피드백 시각이 ISO 8601이 아니었다, 핸들 없는 회원의 `/me`를 Litor가 못 읽었다 |
| 07-11 | Done (실기기 대기) | `pnpm litor:roundtrip`: isolated LEFA + Litor `lefa_roundtrip`(앱의 SignIn · SyncRun · PublishRun) + 실제 브라우저. 브라우저 로그인(PKCE) → 비공개 프로젝트 → 동기화 → 공개 → 웹 3D, 사진만 있던 프로젝트에 모델을 이어도 사진 · 댓글 유지, 연결 해제. 실기기(macOS · Windows, E2E-17)는 사람 |
| 07-12 | Done | 원본 내려받기 → 열면 PartInstanceId(2^53 · 2^63 넘는 것 포함) · 스텝 · id 할당기 그대로, LEFA parts.json도 같은 id. 충돌 · keep both · force는 `lefa_e2e.rs` |
| 07-13 | Done | 웹 핀 3개 → Litor가 부품으로 읽음 → 답글 · 해결이 웹(Studio Feedback)에 보임 → 부품 이동 · 삭제 후 재공개: 핀 영향(로컬 · v2)대로 두 핀이 Needs review → Litor에서 다시 붙이기 |
| 07-14 | Done | 사진(갤러리 · 렌더는 초안 게시물) · 설명서 PDF · Wanted list를 실서버로 (`lefa_roundtrip` · `lefa_e2e`) |
| 07-15 | Done | `POST /wanted` (#42) |
| 07-16 | Done | `POST /projects/:id/pin-impact` (#42) |
| 07-17 | Done | retry · cancel, 완료 · 취소 경합은 조건부 갱신 하나 (#42) |
| 07-18 | Done | ETag · 304 (#42). since 커서는 하지 않음(변경 시각 없음) |
| 07-19 | Done | 오류마다 고정 `code`(docs/litor-api.md Errors), `docs/litor-openapi.json`(OpenAPI 3.1, 닫힌 응답 모양), 모든 응답을 그 문서로 검사 · 스냅샷, `/me`의 `api.version · features`, v1은 더하기만 한다 |

## 08 연동 데이터 안전성 · 보안

| ID | 상태 | 빠진 것 / 메모 |
| --- | --- | --- |
| 08-01 | Done | `revisions.published_at`(현재 버전이 됐거나 공개 게시물에 붙은 적 있음). 남에게는 그런 버전만 — 3D 파일 · BOM · `?v=` · 핀 모두 `revisionAccess` 하나로. 마이그레이션 0013이 지금까지 보이던 버전을 채운다(`revision-safety.int.test.ts`) |
| 08-02 | Done | `current`가 빠지면 Sync, `"true"`일 때만 현재 버전으로, 그 밖의 값은 400. `lefa publish`는 `current=true`를 보낸다 |
| 08-03 | Done | `lib/revision-upload.ts`: 프로젝트 잠금 안에서 번호 · base 확인 · 기록, 원본은 업로드마다 UUID 폴더. 동시 8개 → 1~8, 충돌 · 실패 시 폴더째 정리 |
| 08-04 | Done | Litor API 쓰기 전부에 Idempotency-Key(토큰마다, 24시간, 다른 요청 422 · 진행 중 409, 실패는 남기지 않음 — litor-safety.int.test.ts), Litor는 응답을 못 받으면 같은 키로 한 번 더(LEFA-org/litor#1). 웹 액션(/api/rpc)도: 부를 때마다 키 하나, 연결이 끊기거나 502~504면 같은 키로 한 번 더, 서버는 세션마다 키를 따로 두고 처음 결과를 돌려준다(로그인 · 가입은 제외). JSON 인자는 본문 해시로 같은 요청인지 본다 (`security-p0.int.test.ts`) |
| 08-05 | Done | 버전 기록과 변환 작업을 한 트랜잭션에, 공개 전환(현재 버전 · 공개 표시 · 핀 · 알림)도 한 트랜잭션(파일을 먼저 읽고 못 읽으면 아무것도 바꾸지 않는다). 워커가 5분마다 작업 없이 멈춘 업로드를 다시 넣고 기록 없는 원본 폴더를 지운다(`jobs-safety.int.test.ts`) |
| 08-06 | Done | 자동 전환은 더 새 번호가 현재면 하지 않는다. 작업에 lease(1분마다 갱신)가 있고 lease를 가진 워커만 끝낼 수 있다 |
| 08-07 | Done | 공개된 프로젝트의 사진 · 표지 · 설명서 변경은 고치는 쪽에만 쌓이고, 남에게는 공개본(`published_*` · `project_media_published`)이 보인다. Studio의 "Publish changes" · 다시 공개 · Litor Publish가 공개본으로 옮기고 "Discard changes"는 되돌린다. 공개 안 된 사진 파일은 주인만 열 수 있다 (`published-media.int.test.ts`, Figma S02 · Unpublished changes / Discard changes) |
| 08-08 | Done | PKCE(S256) 필수 — challenge 없거나 plain이면 연결 화면이 Litor 업데이트를 안내하고 코드를 만들지 않는다, verifier가 맞아야 토큰. Litor가 보낸다(LEFA-org/litor#1) |
| 08-09 | Done | 180일 안 쓰면 만료(쓸 때마다 다시 센다), 해시만 저장, 폐기하면 바로 막힘. 범위: 토큰마다 full · read(`api_tokens.scope`, 0031) — 읽기 전용 토큰의 쓰기는 403 `forbidden`. Settings › Connections에서 Read only로 만들 수 있고 목록에 표시. Litor 브라우저 연결은 늘 full (`security-p0.int.test.ts`) |
| 08-10 | Done | 본문을 읽기 전에 413(RPC 300MB, Litor 업로드 70 · 사진 250 · 설명서 55 · 그 밖 1MB), Litor 쓰기 토큰마다 분당 120, 가입 · 로그인 IP마다, 업로드 사용자마다 시간당 30 · 변환 대기 5개, Import 시간당 10. 횟수는 Postgres(`rate_hits`, 0031)에 적어 API 프로세스가 여러 대여도 함께 센다(같은 키는 advisory lock — 동시 20개 중 5개만), 하루 지난 기록은 워커 정리. 변환 큐 전체 상한 200(넘으면 새 업로드를 잠시 받지 않음) (`limits.int.test.ts`) |
| 08-11 | Done | 웹 · Litor가 같은 lib/access.ts로 공개 여부 · 댓글 허용 · 차단 · 한 사람 1분 10개를 본다. 같은 IP에서 여러 계정으로 1분 30개까지(`comment-ip`, 프록시가 IP를 붙인 요청만) (`access.int.test.ts` · `limits.int.test.ts`) |
| 08-12 | Done | `/files/media/*`는 쓰인 곳을 보고 누구나 · 팔로워 · 올린 사람만 · 404(`lib/media-access.ts`, `media-access.int.test.ts`). 공개 파일 `no-cache` + ETag(쓸 때마다 다시 확인, 304), 나만 보는 파일 no-store, 3D 패키지 `private, no-cache` + ETag |

## 09 Smart Parts · Build Ready

| ID | 상태 | 빠진 것 / 메모 |
| --- | --- | --- |
| 09-01 | Done | BOM 합계 = 인스턴스 수 단위 테스트(`parts-*.test.ts`). 규칙은 `docs/parts-rules.md` |
| 09-02 | Done | 같은 목록을 다시 가져오면 먼저 묻는다(E2E `15-reimport-parts`). 수량 · 부품 번호 · 색이 이상한 줄은 건너뛰거나 확인 표시, 한 파일 안의 같은 줄은 합친다. 사용자 격리 테스트 있음 |
| 09-03 | Done | — |
| 09-04 | Done | 색을 모르는 부품(16 · 24 · 카탈로그에 없음)은 missing이 아니라 check — 가진 것으로 세지 않고, 같은 부품을 다른 색으로 가졌으면 "비슷한 것"으로만 알린다 |
| 09-05 | Done | BrickLink "any"는 새것으로 넣되 확인 필요로 남긴다(말없이 바꾸지 않음). 남은 것: 재고에 `any` 값이 따로 없다(이유 글로만 남음), 검색 페이지의 "보유" 수에 확인 필요 줄이 들어간다 |
| 09-06 | Done | 줄마다 색을 고른다(`bom_color_choices`, 사용자 + 버전 + 줄). 모델 · BOM은 그대로. 비교 · 모자란 부품 CSV · BrickLink XML · Wanted List에 반영, 지우면 처음으로 (E2E `32-choose-colour`) |
| 09-07 | Done | 부품 탭 위에 "만들 준비" 요약 — 설명서 여부 · 단계 수 · 가진 것 · 모자란 것 · 확인 필요 · 시세가 알려진 부분의 예상 비용(모르는 값은 0이 아니라 모름) · 시세 확인 시각. 캐시된 데이터만 쓴다. 남은 것: 로그아웃 상태에서 로그인 안내가 두 개 겹친다 |
| 09-08 | Done | 구하기 쉬운지를 줄마다 말한다(넉넉함 · 판매자 적음 · 아주 적음 · 파는 곳 없음 · 모름) — 판매 중인 lot 수와 수량에서만 나오고, 시세를 본 때를 같이 보여 준다. 계획 화면(Stock 열 · 대체 후보)과, 계획 전에도 프로젝트 부품 탭 · 빠른 예상 금액에서 "구하기 어려울 수 있는 줄"로. "단종"이라고 말하지 않는다 — 지금 파는 곳이 적거나 없다는 뜻일 뿐이다(`plan-edits.int.test.ts`) |
| 09-09 | Partial | 대체 부품은 검증된 데이터로만 제안하고 줄마다 사용자가 승인해야 적용된다(`wanted_substitutions`). 원본 BOM은 그대로. 남은 것: 실제 데이터로 도는 E2E 없음(샘플 모델에 숨은 부품이 없다) |
| 09-10 | Done | 견적 전에 줄 제외 · 수량 수정(`wanted_line_edits`), 계획은 만들 때의 입력을 스냅샷 + 해시로 남겨 오래됐는지 안다. 남은 것: Wanted List 목록 화면의 CSV · XML 내려받기는 수정을 반영하지 않는다(계획 화면의 XML은 반영) |
| 09-11 | Done | 계획 합계에 통화 · 환율(ECB 기준일 또는 내장 대략값) · BrickLink가 주는 USD 금액(환산 전) · 시세를 본 때 · 들어간 것(부품 값만, 평균 가격) · 안 들어간 것(배송비 · 최소 주문 · 결제 수수료 · 수입 세금 — LEFA에 자료가 없다)을 적고, "Estimate"로 판매자의 견적과 구분한다. 계획 전 어림값에도 같은 근거. 수수료는 자료가 없어 금액으로 쪼개지 않고 "포함하지 않음"으로 밝힌다. (이 줄은 플래그 `SELLER_PLANS`가 꺼진 지금의 단일 계획 이야기다. 켜면 구매 계획 맨 위에 판매자 인지 3가지 비교(최저가 · 균형 · 판매자 최소)가 나오고, 배송비 · 결제 수수료 · KR/US 세금은 추정 · 실제 표시와 함께 더해진다 — S5 화면. LEFA는 여전히 사고팔지 않고 BrickLink로 넘기기만 한다) |

## 10 Build Experience

| ID | 상태 | 빠진 것 / 메모 |
| --- | --- | --- |
| 10-01 | Done | 자동 검사 없음 |
| 10-02 | Done | 진행이 계정에 저장된다(사용자 + 버전, `build_progress`) — 기기를 바꿔도 이어진다 |
| 10-03 | Done | 설명서 3D에서 그 단계에 새로 들어가는 부품이 눈에 띈다, 부품 목록은 단계 데이터와 맞는다 |
| 10-04 | Done | 단계 그림(`revision_step_images`)을 Studio에서 올리고, 설명서 단계에 보인다. 남은 것: 버전이 공개되는 즉시 보인다(Publish changes 대기 없음) |
| 10-05 | Done | 집중형 Build mode(`/projects/:id/build`) — 화면을 다 쓰고, 이전 단계는 흐리게, 폰에서도 맞춘다. 남은 것: 어두운 테마에서 흐림 정도를 눈으로 확인하지 못했다 |
| 10-06 | Done | PDF는 버전마다 하나(`instruction_pdfs`), 기본은 지금 모델과 맞는 것만, 옛 버전은 목록에, 만든 사람은 버전별로 내릴 수 있다. 규칙은 `docs/instructions-versions.md`. 남은 것: 단계가 없고 옛 PDF만 있는 프로젝트의 본문이 여전히 "PDF를 받아 만드세요"라고 말한다 |
| 10-07 | Done | 설명서의 버전 · 단계 또는 PDF 쪽을 짚어 신고, 만든 사람은 Studio › instruction reports에서 확인함 → 수정됨 · 거절됨으로 처리, 신고한 사람은 상태를 본다 (E2E `35-guide`) |
| 10-08 | Done | "I built this" 완성 기록 — 사진과 후기, 원본과 분리, 올린 사람이 공개하겠다고 한 것만 "Built by others"에 보인다 |

## 11 Easy Buy

**2026-11-30 방향 전환:** LEFA가 부품을 모아 파는 직접 판매(11-01~11-21)는 법적 확인(KC · 통신판매)을 받을 때까지 `COMMERCE_ENABLED`로 꺼 둔다. 코드는 그대로 있고 화면은 404, 메뉴 · 버튼은 숨긴다(E2E는 켜고 돈다).
대신 **구매 계획**(Wanted List › Plan purchase): LEFA는 사지도 팔지도 않고, 어떻게 사면 가장 좋은지 계산해 BrickLink Wanted List로 넘긴다. 설계: `~/Downloads/LEFA-부품구매-최적화-설계.md`.

| ID | 상태 | 빠진 것 / 메모 |
| --- | --- | --- |
| BP-1 식별 · 줄이기 · 시세 | Done (키 대기) | `lib/parts/optimize.ts`(순수): LDraw → BrickLink, 같은 계열 몰드 후보, 내 부품은 같은 색을 보이는 자리부터 · 남는 것은 색과 상관없이 안 보이는 자리에(“missing parts” 목록은 두 번 빼지 않는다 — `wanted_lists.owned_subtracted`), 안 보이는 자리는 흔한 색 4개 × 새것/중고 중 충분히 있는 가장 싼 것, 보이는 자리는 색 그대로 · 중고는 15% 넘게 쌀 때만. 희소도 · 비용 집중 · 확인 필요 줄을 "먼저 볼 줄"로. MAXPRICE(어림 × 1.2/1.5/2.5) · CONDITION · 이유가 든 XML, 구하기 어려운 줄은 따로. 시세(`lib/parts/market.ts`): BrickLink 판매 중 재고를 USD로만 묻고 계획의 통화로는 ECB 환율(Frankfurter, 하루 한 번 · 못 받으면 마지막 값 · 대략값)로 바꾼다. 품목 · 색 · 조건마다 7일 공유 캐시(통화끼리도 같이), 조금씩 묻기(원래 몰드 먼저 · 다른 몰드는 모자랄 때만, 안 보이는 자리는 색 목록 → 가장 많이 나온 색 중고 → 충분하면 멈춤 — 안 보이는 줄 하나 11번 → 3번), 하루 한도 4,500은 실제로 물을 때마다 센다. 개발 · E2E는 가짜 시세가 기본(실제 시세 E2E는 300회까지). 워커 `wanted_optimize`. `optimize.test.ts` · `buy-plan.int.test.ts` · E2E `22-plan-purchase`(가짜 시세). Figma BP01–03 · BPM01. 남은 것: BrickLink에 사용 허락 문의(사람) · 실제 키로 확인 |
| BP-2 가시성 | Done | litor-pack(LEFA-org/litor#2)이 부품마다 밖에서 보이는 정도를 실제 삼각형에 광선을 쏘아 잰다(analysis.json `visibility` rays-v1: 64방향, 1.6mm 간격, 투명 부품은 지나간다, 부품 2,317개 모델 1.2초). 0이면 안 보이는 것 — 계획이 아무 색 · 중고로 산다. 목록에 없는 부품(형상 없음)은 보이는 것으로 친다. 포즈는 기본 자세만. E2E 22(새 litor-pack 필요) |
| BP-3 세트 part-out · BP-4 여러 가게(BrickOwl) | Missing | BrickOwl Catalog API 승인 대기(사람) |
| 11-01 ~ 11-11 | Done (sandbox) | `commerce.int.test.ts` · `commerce-ops.int.test.ts` · `quote-options.int.test.ts` · E2E. 11-07: 재발주가 결제 불일치를 다시 확인하지 않는다 |
| 11-12 | Human | 공급 계약 |
| 11-13 | Partial | KRW만 지원, `minOrderKrw`를 쓰지 않는다 |
| 11-14 | Partial | 최소 주문 · 해외 · 검수 비용을 고려하지 않는다 |
| 11-15 | Human | 가격 정책 |
| 11-16 | Missing / Human | PG 어댑터 · 웹훅 |
| 11-17 | Missing | 실거래 대사 |
| 11-18 | Partial | 택배 API 없음 |
| 11-19 · 20 · 21 | Human | 반품 정책, 해외 조달(KC · 통관), 실거래 베타 |

## 12 디지털 마켓 · 15 장기 확장

- 12-01 ~ 12-11: 코드 없음. 판매자 자격 · 저작권 · 정산은 사람 결정이다.
- 15-01 · 02 · 03 · 05 · 06: 코드 없음, 항목마다 PRD가 먼저 필요하다. 15-04(매거진)는 범위에서 뺐다.

## 13 운영 · 14 출시

| ID | 상태 | 빠진 것 / 메모 |
| --- | --- | --- |
| 13-01 | Done | staff 역할을 seed로만 줄 수 있다 |
| 13-02 | Done | 게시물 · 프로젝트 · 댓글 · 프로필 ⋯ 메뉴에서 신고, 쓴 사람을 같이 차단할 수 있다. 같은 사람의 열린 신고는 하나. 로그인하지 않으면 로그인 안내(익명 신고는 받지 않는다 — 악용 방지). 신고자는 대상에게 보이지 않는다 (`community.int.test.ts`, E2E 27) |
| 13-03 | Done | Ops › Reports(MOD01 · 02): 같은 대상의 신고는 한 줄, 대기 → 검토 중(맡기) → 조치 · 기각, 신고자의 기각 비율 표시(악의적 신고), 이의 제기 목록. staff만 |
| 13-04 | Done | 게시물 · 프로젝트 · 댓글 숨김(`hidden_at`), 계정 정지(`suspended_until` — 세션 · 토큰 삭제, 로그인 시 사유 · 이의 제기). 검색 · 피드 · 프로필 · 파일 · 직접 주소 모두(`postVisible` 등 한 곳). 주인은 사유를 보고 한 번 이의 제기, 운영자가 받아들이면 복구. 알림은 끌 수 없고 메일로도. E2E `23-moderation`(E2E-15) |
| 13-05 | Human | 신고 · 임시 숨김 · 이의 제기 · 복구는 동작한다(13-03 · 13-04). `/copyright` 공개 안내 초안(2026-12-02)을 만들었다 — 동작과 맞춘 설명이고 법무 검토 전. 남은 것(사람): 처리 기한 · 이의 제기 기간, 반복 침해자 처리, 계정 없는 권리자의 신고 주소, 신고자에게 결과를 알리는지, 해당 지역 법이 요구하는 문구와 절차 |
| 13-06 | Done | Rights & permissions(LIC01): 보여 주기 · 모델 파일 내려받기(`/api/projects/:id/model-file`, 허락했을 때만) · 설명서 · 부품 목록 · 만들어 보이기(`allowBuilds`) · 판매(없음)를 따로. 처음 공개할 때 권리 확인(Publish 대화상자, `projects.rights`, 감사 로그) — Litor의 Publish는 via litor로 남김. 프로젝트 페이지 License & use 카드(LIC02): 공개는 판매 허락이 아니다 |
| 13-07 | Done | Litor 샘플이 LDraw OMR의 Voltron(21311-1, Orion Pobursky, CC BY 2.0)으로 바뀌어 허락이 필요 없다. seed는 출처 · 라이선스를 설명과 라이선스 칸에 그대로 적는다 |
| 13-08 | Done | `audit_log`: 신고 · 숨김 · 복구 · 정지 · 이의 제기 · 공개 버전 변경(Studio · Litor) · 프로젝트 상태. 메일 · 메시지 본문 · 결제 정보 없이 actor/target/action/time, Ops › Audit log(staff만). 결제 · 환불은 상거래 이벤트(`payment_events`)에 따로 |
| 13-09 | Missing | 백업 · 복구 |
| 13-10 | Missing | 모니터링 · 경보 |
| 13-11 | Done | Settings › Help & support(문의 · 내 문의, SUP01–02), Ops › Support(SUP03–04). Lefa 차례 · 사용자 차례 · 닫힘, 답장은 알림 + 메일(끌 수 없음). 운영자는 이름 · 핸들로 처리, 메일은 Show email → 감사 로그. 비밀번호 · 카드 번호 같은 것은 받지 않음, 하루 5건 |
| 14-01 | Human | `/privacy` · `/terms` 초안을 실제 동작에 맞게 넓혔다(2026-12-02): 저장하지 않는 것(IP는 계정과 함께 저장하지 않고 하루짜리 횟수 기록에만 · 조회는 날마다 바뀌는 해시), 가져오기 임시 파일 7일 · 30일, 쿠키, 부품 가격 조회, 약관의 계정 · 라이선스 · 가져오기 · 신고 · 판매하지 않음. 남은 것(사람): 백업 · 감사 로그 · 신고 기록 보관 기간, 최소 연령, 국외 이전(저장소 · AI), 연락처, 책임 · 준거법, 약관 변경 통지 기간, 법무 검토. **v0.2(2026-12-03):** 법 제30조 항목에 맞춰 다시 썼다 — 쿠키 4개, 처리를 맡는 곳(AWS 미국 · Cloudflare · Google · YouTube/Vimeo)과 국외 이전, 서버 로그(요청 로그 14일, IP 없음), 안전성 확보조치(구현된 것만), 권리 행사와 구제 기관, 어린이, 백업에 남는 사본. 약관은 콘텐츠 허락 범위, 금지 행위, 상표 고지, 책임, 정지 · 이의 제기를 더했다. 법무용 사실표는 `docs/policies/privacy.md` · `terms.md`. 남은 것(사람): **개인정보 보호책임자 지정(필수)**, 운영자 이름 · 주소, 최소 연령(제안: 만 14세 미만 불가), 보존 기간, 위탁 계약 확인, 메일 서비스, 저장소 위치, 약관 변경 공지 기능(미구현) |
| 14-02 | Missing | 베타 게이트 |
| 14-03 | Partial | 실제 사용자 여정 미검증 |
| 14-04 | Human | 홍보 전 점검표 초안 `docs/promotion-checklist.md`(지금 되는 것 · 출시 예정 · 말하지 않는 것, 작품 허락, 기록). 홍보 계정 승인자와 LEGO 상표 고지 문구는 사람이 정한다 |
| 14-05 · 06 · 07 | Human | 사업자 · PG · 공급/세무(KC 포함) |
| 14-08 | Missing | 실거래 게이트 |
| 14-09 | Missing | 릴리스 운영 |

## Creator Growth (S0 · S1) — 계획 `LEFA_Creator_Growth_Plan.md`

디자인(Figma D1)을 먼저 확정한 뒤 그 프레임에 맞춰 개발한다. UI 문구는 "Work", 주소는 `/projects`를 그대로 둔다.

| ID | 상태 | 내용 |
| --- | --- | --- |
| S0 | Done | 공개 판단을 `lib/visibility.ts` 한 곳으로(listed / reachable 구분), `analytics_events`(0042) + `recordEvent` + `POST /api/events`, 정책 `docs/analytics-events.md`. 숨김 · 정지된 작품의 모델이 남에게 열리던 구멍을 막음 |
| S1-A | Done | 링크 공개(`projects.visibility`, 0043): 목록 · 검색 · 프로필 · sitemap에서 빠지고 주소로만 열린다. Studio 공개 범위 선택, `robots.txt` · `sitemap.xml` · noindex |
| S1-B | Done | 판매 · 받기 링크(`external_links`, 0044, `/out/:id` 클릭 집계), 링크 신고, 이름 붙은 프로필 링크(최대 8, Website · Instagram · Rebrickable · Store · Social · Other). 링크 정책 `lib/link-policy.ts`(허용 도메인 목록은 비어 있음 — 사람이 정함) |
| S1-C | Done | 작품 편집기 탭(Overview · Showcase · Parts · Links · Publish, `?tab=`), 쇼케이스 설정(자동 회전 · 속도 · 배경, 0045), Studio 사이드바(Works · Portfolio · Analytics · Community), 첫 작품 대시보드, My Works |
| S1-D | Done | 영어 우선 랜딩 `/`, 공유 카드 `/og/*`(sharp), 작품 공유 메뉴, `landing_view` · `signup_completed` · `import_completed` · `share_clicked` 연결, 개인정보 초안 v0.3(법무 검토 전) |
| S1-E | Done | Studio › Portfolio(`/studio/portfolio`): 배너 · 링크 · 대표 작품 · 작품 순서 · 컬렉션 순서(0046) · 공개 미리보기 |
| S1 남은 것 | Partial | 작품 공유 메뉴의 QR, 3D 정보 문구. 운영에서 확인: CF-IPCountry · 방문자 IP · 공유 카드 일본어 글꼴. 사람: 개인정보 법무 검토 · 보관 기간 · 수신 거부, Founding Creators 신청 페이지 · 혜택, 허용 도메인 |

## Creator Growth (S2 · S3) — 브랜치 `s23-integration`에 합침 (2026-12-04, 아직 main 아님)

s2-founding → s2-media → s3-analytics → s3-parts 순으로 합쳤다. 마이그레이션은 0047 → 0048 → 0049 → 0050 (스냅샷 prevId 사슬 · journal 시각을 다시 맞춤, `drizzle-kit generate`가 "No schema changes", 빈 DB와 main 스키마 DB 모두 51개까지 올라감).

| ID | 상태 | 내용 |
| --- | --- | --- |
| S2-F | Done | Founding Creators(0047 `creator_applications` · `founding_rounds` · `founding_watchers` · `entitlements` · `creator_feedback`): 공개 페이지 · 신청 · 내 신청, Settings › Benefits(FND09 · FND10), Settings › Help › Send feedback, 프로필 · 작품 페이지 · 카드의 배지, Ops Applications · Entitlements · Feedback. 한도 계약 `lib/entitlements.ts`(`docs/entitlements.md`), 숫자는 `founding-config.ts` 한 곳 (TBD). E2E 55 |
| S2-M | Done | Media Lab(0048 `media_jobs`): Tools · Media Lab 소개 · 로그인 없는 샘플 체험, Studio › Media(목록 · 새 이미지 · 회전 영상 · 진행 · 완료 · 실패). 렌더는 브라우저(파일은 서버에 올리지 않음), 서버는 자리 잡기 · 한도 · 상태만. 한도는 `lib/media-limits.ts` → `entitlements.getLimits`(혜택이 무료 한도를 대신함), 무료 한도 · 샘플 횟수는 `founding-config.ts`. Settings › Benefits가 이번 달 이미지 · 영상 사용량을 media_jobs로 센다. E2E 52 (`docs/media-lab-spike.md`) |
| S3-A | Done | Studio › Analytics(`/studio/stats`, AN01 ~ AN09 · ANM01, 0049: kind CHECK에 `post_view` · `parts_viewed`, 링크 클릭의 `link_id`): Overview · Works · 작품 하나 · Sources · Link clicks · Countries · Parts, 기간 견줌, 소량 집계 보호. AN02 · AN06의 "확인이 필요한 줄"은 s3-parts의 `linesNeedingCheck`. E2E 53 (`docs/analytics-events.md`) |
| S3-P | Done | 편집기 Parts 탭 다시 만듦(PT01 ~ PT06 · PTM01, 0050 `part_overrides` · `part_override_events`): 줄마다 BrickLink 번호 · 색 확인 · 되돌리기 · 기록, 내보내기 대화상자(XML · CSV, 확인 안 된 줄에 메모), 어림값, Litor 버전 상태. 공개 Parts 탭의 Unconfirmed(PT07), 공개 내려받기를 `parts_exported`(xml · csv)로 셈. E2E 54 |
| S3-P-D32a | Done (API) | 창작자가 자기 작품의 예상 비용을 직접 만든다: 액션 `estimateWorkCost(projectId, revisionId)`(주인만 · 남은 404 · 지금 버전만)가 줄마다 BrickLink 시세를 구매 계획과 같은 조회기(`fetchMarket` — 캐시 · 하루 한도)로 물어 캐시에 넣고 어림값을 채운다. 작품마다 속도 제한(`estimate-lookup-config.ts`, **TBD**: 시간당 3번 · 한 번에 400줄 · 하루 안 된 시세는 다시 안 묻는다) · 하루 한도가 끝나면 묻지 않고 전에 저장한 시세 그대로 · 도중에 또 누르면 같은 조회를 기다린다. 화면(D32 가격 우선 Parts 탭)은 디자인 승인 후 |
| S3-P-D32b | Done (UI) | Studio › Parts 탭을 "가격 우선"으로(D32): 맨 위 가격 띠(큰 금액 · 시세를 본 때 · 계산 버튼. 상태 4가지 — 처음 · 계산 중 · 최신 · 오류/한도 소진은 안 사라지는 한 줄), 확인 한 줄 알림, 필터 칩 + 정렬(기본 가격 높은 순), 5열 표(부품 · 색 · 수량 · 단가 · 합계, 줄을 누르면 이유 · BrickLink 번호 · 동작이 펼침), 오른쪽 카드 1장(누가 볼 수 있나요 + 접힌 변경 기록), 폰은 카드. `EditorLine.price`(단가 · 줄 합계 · 가격 상태 · 구하기 어려움)를 캐시된 시세에서 내보낸다. 탭을 열 때 자동 계산은 없고 버튼을 눌러야 BrickLink에 묻는다. 새 저장 데이터 없음(계정 삭제 · 내보내기 영향 없음) |
| S3-P-D34 | Done (UI) | Parts 탭 "판매자 적게 사기"(D34): 가격 띠 아래 한 줄 카드 → 옆 서랍(1100px 이하는 아래 시트). 서랍은 BrickLink Wanted List(XML)만 넘긴다(판매자 수 · 합계는 서랍이 계산하지 않는다. 구매 계획 3가지 비교는 플래그 `SELLER_PLANS`를 켰을 때 구매 계획 화면이 따로 보여 준다 — LEFA가 사거나 팔지는 않고, 상점 선택 · 결제는 BrickLink에서 한다): 3단계 안내(BrickLink 화면 이름은 **TBD**) · "Wanted List 받기"(전체) · "구하기 어려운 N줄만 받기"(희귀 줄) — 둘 다 기존 내보내기 경로(`/api/projects/:id/missing?all=1&format=bricklink&what=all|rare`)를 쓴다. XML에 가격 칸이 없어서 문구는 "부품 번호, 색, 수량만"이다. 서랍 열림은 주소에 담지 않는다. 새 저장 데이터 · 분석 이벤트 없음. 판매자 수 · 합계 계산(BrickOwl 승인 뒤)은 범위 밖 |
| 개인정보 | Human | 안내 초안 v0.4(게시물 방문 · Parts 탭 열기 · 내보내기 · Media Lab 이벤트를 적음) — **법무 검토 전**. 보관 기간 · 수신 거부는 그대로 "Still to decide" |
| S2/S3 남은 것 | Partial | (보고서 내보내기 · 초대 링크는 아래 `rem-integration` 절) Fix in Litor · Open in Litor 버튼은 Litor 딥 링크가 생길 때까지 비활성(`docs/litor-api.md` 바람 목록), Founding 다른 혜택 · 배지 회수 조건 · 모든 한도 숫자는 TBD(사람이 정함), Media Lab 결과 보관(MED-12) 미정 |

## Creator Growth 남은 것 (S1 leftovers · S3 초대 링크 · PT05) — 브랜치 `rem-integration`에 합침 (2026-12-05, 아직 main 아님)

`s3-invites` → `s1-leftovers` → `pt05-refused-sync` 순으로 합쳤다. 마이그레이션은 0051 `invite_links` · `invite_signups`(kind CHECK에 `invite_opened`, 하루 한 번 인덱스에 `link_id`, 혜택 종류 `invite_links`) → 0052 `media.poster_media_id` → 0053 `refused_syncs`. journal 시각은 번호 순으로 늘고(0053은 합칠 때 1796395100000으로 올림), 스냅숏 prevId도 0050 → 0051 → 0052 → 0053으로 이어진다(`drizzle-kit generate` 변경 없음). 계정을 지우면 초대 링크 · 초대 가입 귀속 · 거절된 Sync 기록 · 동영상과 포스터도 지운다(`account-delete.int.test.ts`).

| ID | 상태 | 내용 |
| --- | --- | --- |
| CG-S1-01 | Done | WE03 줄별 Change: S3 Parts 탭(PT01 ~ PT06, 0050)이 이미 한다 — 줄마다 Check · Change · Undo와 확인 패널, 내보내기 · 어림값. WE03보다 나중에 승인된 D3 프레임을 따르므로 따로 만들지 않았다 |
| CG-S1-02 | Done | Links 탭을 줄 편집으로(WE04 · WEM02): 이름 · 주소 · 판매 상태(Free · Paid · Sold out · Not for sale) · 손잡이(끌기 · ↑ ↓), 저장 막대로 한 번에(`saveExternalLinks` — 한 줄이라도 틀리면 아무것도 바꾸지 않고 그 줄을 돌려줌, 규칙은 `lib/link-policy`). 저장 실패(WE06): 서버가 줄을 거절 · 서버 오류 · 연결 끊김 모두 고치던 값을 그대로 두고 무엇을 고칠지 · Retry. 편집기 저장은 폼 action을 쓰지 않는다(React가 폼을 비우지 않게). Portfolio 막대도 같은 실패 표시. 휴대폰 저장 막대: Studio 본문의 `overflow-x: hidden`이 sticky를 막던 것을 `clip`으로 고치고(Media Lab의 fixed 우회도 sticky로 되돌림), 편집기 저장 막대를 sticky로 — 휴대폰에서는 Overview · Showcase · Links에 늘 있다(Save · Save links). 같이 고친 것: 휴대폰 Studio 본문 여백이 "동작 줄이기"일 때만 적용되던 CSS. E2E 57 · 47 · 53 |
| CG-S1-09 | Done | IMP-02 갤러리 동영상: MP4 · WebM 100MB(기존 `MAX_VIDEO_BYTES`), 위치 · 기기 · 찍은 때를 크기 그대로 지움(`lib/strip-video` — MP4 udta · meta → free, WebM Tags → Void, 가져오기 영상도), 크기 · 길이는 파일 머리에서, 포스터는 브라우저가 그린 JPEG(0052 `media.poster_media_id`, 동영상을 볼 수 있는 사람만), 서버 트랜스코딩 없음. 동영상은 표지가 되지 않는다(올리기 · 표지 지정 · 다음 표지 · 가져오기). 순서 ← → 단추가 키보드로 닿는다(전에는 display: none이라 Tab이 건너뜀). 공개 페이지: 포스터, 스스로 틀지 않음(라이트박스의 autoplay 뺌), `/files`가 Range(206 · 416)를 받는다(Safari 재생). CSP는 그대로 |
| S3-6 (FND-06) | Done | Analytics › Invites(AN07): 이름 붙인 `/i/<10자>` 링크 만들기 · 복사 · 이름 바꾸기 · 멈추기 · 다시 켜기 · 지우기(주인만). 열면 `invite_opened`(링크마다 하루 한 번 · IP 미저장)를 남기고 `utm_source=invite`로 프로필 · 작품에, 로그인 안 한 브라우저에는 `lefa_invite` 쿠키(코드만). 메일 · Google 가입이 그 링크로 붙는다(같은 브라우저 · 같은 날 한 번, 링크당 50, 되풀이 3번이면 Lefa가 멈춤). 창작자는 연 수 · 가입 · 첫 작품 공개만, 1 ~ 4는 "<5". 한 번에 켜 둘 수 = `getLimits('invite_links')`(무료 5, TBD), 나머지 숫자는 `INVITES`(TBD). 멈춤 · 끝남 · 지움은 보통 방문. API `invites.int.test.ts`, E2E 56 |
| S3-8 (ANL-08) | Done | Export report = 지금 탭 · 기간의 CSV(`GET /api/analytics/export`, 화면과 같은 로더 → 숨긴 숫자 없음, UTF-8 BOM, 주인만). 휴대폰은 아이콘만(ANM01) |
| PT05-R | Done | Litor의 Sync가 거절되면 마지막 하나를 남긴다(0053 `refused_syncs`, `lib/refused-syncs.ts`). 409 `base_conflict`는 작품마다 하나 → 편집기 Parts 탭 "Someone was ahead"(기기 이름 · 시각 · 닫기). 404 `not_found`는 작품이 아니라 보낸 계정에 하나(작품 id · 주인 없이) → Settings › Connections "Not your project". device는 토큰 이름, IP 없음, 30일 보관(워커 sweep), 받아들여진 Sync · 닫기로 지움. 응답을 정한 뒤 기다리지 않고 쓰며 실패해도 응답은 그대로, Idempotency-Key로 다시 보낸 요청은 기록을 늘리지 않는다. Litor 계약(openapi · contracts/litor) 그대로. 통합 `refused-sync.int.test.ts`, E2E 58 (`docs/litor-api.md` "Refused Syncs") |
| 개인정보 | Human | 안내 초안 **v0.5** — 초대 링크 열기 · 가입 귀속 · `lefa_invite` 쿠키, 사진과 동영상의 위치 · 카메라 · 날짜 제거, 거절된 Litor Sync 기록(연결 이름 · 30일)을 적음. **법무 검토 전**. 초대 쿠키가 동의가 필요한 쿠키인지도 법무가 본다 |
| PT05-R 다름 | Human | 프레임의 "It's linked to @brickdan on Lefa"는 만들지 않음(주인을 알려 줌), "Not your project"는 Parts 탭이 아니라 Settings › Connections에 |
| 남은 것 | Partial | Lefa가 멈춘(review) 초대 링크를 Ops에서 보는 화면 없음(주인은 지우고 새로 만든다), 초대 숫자(5 · 50 · 90일 · 3 · 7일)는 사람이 정함, CSV 머리 · 항목 이름은 영어만 |

## Creator Growth P0 빈 곳 (PRD 대조 2026-12-05: IMP-06 · SHW-10 · GLB-10 · MED-02 · EXT-04) — 브랜치 `p0-integration` (아직 main 아님)

| ID | 상태 | 내용 |
| --- | --- | --- |
| GLB-10 | Done | Ops › Funnel(`/ops/funnel`, staff만 · 404): 랜딩 방문 → 가입 → 첫 작품 공개(기록상 처음) → 작품 공유(남이 공유한 작품의 주인), 7 · 30 · 90일(UTC) · 앞 기간 견줌 · 단계 비율(앞 단계 0이면 "—") · 유입처별(랜딩 · 가입, 둘 다 5 미만은 묶음). "Counts per day, not a path of one person." 합계만, 마이그레이션 없음(`(kind, day)` 인덱스). 정의 `docs/analytics-events.md` "Ops › Funnel". 통합 `ops-funnel.int.test.ts`, E2E 61 |
| IMP-06 | Done | 가져오기 검토에서 새 작품마다 "Original source" 링크를 고치거나 비운다(Instagram은 첫 게시물 · 계정 주소가 먼저 들어 있다, 내 파일은 비어 있다). 마이그레이션 없음 — 고친 값은 `import_jobs.stats.sources`(묶음 id → 주소 · null), 만들 때 `project_sources` 한 줄. 서버가 `lib/link-policy` `checkLinkUrl`(https만 · IP · 내부망 · 계정 정보 거절) + `normalizeUrl`로 확인, 틀리면 그 칸에 알리고 아무것도 만들지 않는다. 게시물 묶음 · 기존 작품에 더하기는 원래 출처 그대로. 권리 확인 · "Instagram 게시물은 바로 공개"는 그대로. 테스트 `import-source.int.test.ts`, E2E 59 |
| SHW-10 | Done | 원본 파일 막기는 이미 서버(`routes/source-file.ts`). 고지만 더함: 편집기 Publish 탭의 "Download the model file" 아래 한 줄(브라우저에서 보이는 3D는 마음먹은 사람이 복사할 수 있다), 공개 작품 페이지 License & use 카드에 한 줄 — 방문자가 3D를 볼 수 있고 `viewModel`이 `nobody`가 아닐 때만. "완전히 막을 수 없다"까지만, 법적 약속 없음. E2E 59 |
| MED-02 | Done | (브랜치 `p0-media-queue-retry`) 실패 · 끊김 · 취소된 작업에 한 번 누르는 "Try again"(목록 카드 · 실패 화면): `retryMedia(jobId)`가 그 작업의 작품 · 종류 · 비율 · 형식 · 설정으로 `startJob`을 다시 거친다(한도 · 한 번에 하나 그대로, 두 번 눌러도 잠금으로 하나). 브라우저 대기열(`lib/media/queue`): 만드는 중에 시작하면(busy) "Add to queue"(최대 3, 계정별 localStorage, 로그아웃 때 비움), 지금 것이 끝나면 다음 것을 보통 시작 길로 — `limit`이면 같은 종류를 빼고 알림. 대기열은 **이 탭이 열려 있는 동안만** 돈다(새 탭 · 새로 고침은 "Start the queue"를 눌러야 함). 마이그레이션 없음. E2E 60 |
| EXT-04 | Done | 코드 읽기로 확인만(바꾼 것 없음): 설명서 PDF는 `routes/instructions.ts` → `lookupPdf` + `projectById`가 보는 사람의 공개 범위를 서버에서 검사하고, 내려받기(attachment)는 만든 사람이 허락했을 때(`allowDownloads`)나 주인만. PRD의 "사용자 권한 확인"을 이렇게 읽었다 — 다르게 뜻한 것이면 알려 주세요 |

## Studio 다듬기 (2026-12-06) — 브랜치 `litor-hide-tour`

| 항목 | 상태 | 내용 |
| --- | --- | --- |
| 문구 정리 | Done | Studio 영역(studio · import · media · editor · portfolio · links · analytics · invites) 한 줄씩 읽어 알아보기 어려운 것 187개를 en · ko · ja로 고침(GLTF · parse · snapshot · anchor · "grouped" 같은 속말을 풀어 씀, "Studio"가 둘이라 BrickLink Studio로 구분). 영어 문장이 번역 키라서 코드 · 번역표 · 테스트 · E2E의 같은 문구를 함께 바꿈. 전/후 표는 `~/Downloads/LEFA_Studio_copy_changes.md`. 부분 문자열로 문구를 찾던 E2E 5개(26 · 36 · 39 · 56 · 61)와 API 테스트 3개도 새 문구로 |
| 컬렉션 → Library | Done | Studio › Portfolio에서 컬렉션 블록을 뺌. 컬렉션은 "저장해 둔 작품 묶음"이라 Library에서만 만들고 고치고, 순서는 Library › Collections의 Reorder(끌기 · 화살표 키 → Save order, `reorderCollections`)로 정함. 공개 컬렉션은 그 순서로 프로필에 보임. 프로필 저장(`saveProfile`)은 더 이상 컬렉션 순서를 받지 않음. 테스트 `portfolio.int.test.ts`, E2E 24 · 50 |
| Litor 숨기기 | Done | Litor를 내놓기 전까지 화면에서 숨김: `LITOR_UI_ENABLED=1`일 때만 Settings › Connections의 Litor 토큰 · 거절된 Sync 안내 · "Open in Litor"/"Fix in Litor" · 도움말의 Litor 항목이 보임(루트 로더 `litor`, `useRoot().litor`). 이름만 지나가던 문구(업로드 안내 등)는 Litor를 뺌. Parts 탭의 "Not from Litor" 카드는 삭제. **숨기는 것은 화면뿐**: Litor API(`/api/litor/v1`) · `/connect/litor` · 토큰은 그대로. 다시 내놓을 때 할 일: 스위치를 켜고, 빼 둔 문구(업로드 안내 11곳)에 Litor를 다시 넣음. E2E는 스위치를 켜고 돌고(26 · 58), 꺼진 모습은 `E2E_LITOR_UI=0 pnpm e2e:isolated --only 63-litor-hidden` |
| 둘러보기 컴포넌트 | Done | `components/SpotlightTour.tsx`: 대상 하나만 밝게 비추고 나머지는 어둡게, 설명 카드(이전 · 다음 · 건너뛰기, ← → · Esc · 카드 안 Tab, 닫으면 포커스 복귀, 움직임 줄이기 존중, 휴대폰은 아래 시트). 대상은 CSS 선택자, 없는 칸은 건너뜀. 작품 편집기에 먼저 적용: 탭 5개 + 저장 막대를 하나씩 소개. 처음 한 번(본 적 없고 아직 공개한 작품이 없는 사람) 저절로 열리고 머리줄의 ? 단추로 다시 봄. 본 것은 `work_tour` 안내로 저장. 테스트 `litor-ui-tour.int.test.ts`, E2E 64(`E2E_TOUR_AUTO=1`이면 저절로 열리는 모습까지) |
| Studio 튜토리얼(작품 올리고 게시물 만들기) | Done | `components/studio/StudioTour.tsx`: 환영·마무리 창과 메뉴 소개를 없애고, 새 작품 → 사진 올리기 → 공개 → 제작 기록 → 게시물 공개 여섯 단계를 실제 화면에서 따라 한다(`SpotlightTour`의 `interactive`: 화면을 막지 않고, 주소·화면이 바뀌면 저절로 다음 단계, 비출 칸이 없으면 가운데 카드). 진행 위치는 sessionStorage(`lib/tutorial-state.ts`), 서버에는 `studio_tour`(봤다)만. 시작: 처음 온 창작자 자동 1회 · 사이드바 Replay tutorial · 시작하기 카드. 문구 `i18n/{ko,ja}/studio-tutorial.ts`. E2E 84 |

## Media Lab v2 · slice 1 (2026-12-06) — 브랜치 `media-v2-projects` (아직 main 아님)

근거: `~/Downloads/LEFA_Media_Lab_PRD_v1.md`(ML-001 ~ 006 · 028 · 030) · `LEFA_Media_Lab_IA_v1.md`(IA-04 ~ 07) · Figma D4(MLS01 ~ MLS04). 스위치 `MEDIA_LAB_V2=1`(기본 꺼짐, 루트 로더 `mediaV2`). 꺼져 있으면 /studio/media · /studio/media/new는 예전 그대로이고 새 경로 · `media-projects` 액션은 404.

| 항목 | 상태 | 내용 |
| --- | --- | --- |
| 프로젝트 DB | Done | 0054 `media_projects`(주인 · 제목 · draft/ready/archived · 화면비 4종 · 길이 · 템플릿 slug · 시작한 것 work/upload/photos/sample · 연결 작품 · 고정한 모델 버전 · visibility는 private만 · revision) · `media_project_assets`(model/image/video/audio · media 또는 버전을 가리킴 · pending/ready/failed · meta) · `media_jobs.media_project_id`. 계정 삭제가 지움 |
| 권한 · 비공개 | Done | 주인만 열고 고침. 남의 프로젝트는 없는 것과 같다(404 · NOT_FOUND). 작품에서 시작 · 연결은 내 작품만(공개된 남의 작품도 거절). 작품 · 그 파일은 바꾸지 않음 — 모델은 그때 버전을 고정해 가리키고("v4 · locked"), 사진은 media를 가리킴. 비공개 · 초안 작품으로 만든 프로젝트도 비공개 |
| 내 Media (MLS01 · 01b · 01c) | Done | Projects / Exports 탭, 검색 · 정렬(마지막 수정 · 최신 · 이름) · 상태, 카드 표지(프로젝트 사진 → 동영상 포스터 → 작품 표지), 이 프로젝트로 만드는 중 표시, 위쪽 "Exporting … Keep this tab open." 줄, 이번 달 사용량(한도 숫자는 지금 설정값), 빈 화면. Exports = 지금의 작업 목록(`components/media/JobGrid`로 뽑아 같이 씀) |
| 새 프로젝트 (MLS02a · c) | Done | Source(내 작품 · 모델 파일 · 사진과 동영상 · 샘플) → Setup(이름 · 화면비 · 10/20/30초 · 브랜드). 목적(Purpose) · 로고 · 템플릿 고르기는 없앴음 — 템플릿은 기본 Cinematic Reveal(`?template=`이 있으면 그것)이고 편집기 갤러리에서 바꾸며, 빈 프로젝트는 갤러리의 Blank 카드. 만들면 모델이 있는 출발점(작품의 모델 · 올린 모델 파일 · 샘플)은 파일 확인(`/check?auto=1`)으로 간다 — 변환 진행을 보이고, 경고(그려지지 않는 부품 · 조립 단계 없음 · 큰 모델)가 없으면 저절로 `/edit`로 넘어가며(replace), 경고가 있으면 Continue(→ `/edit`)가 남고 실패는 막는다. 사진 · 동영상만이면 바로 `/edit`. Back을 눌러도 고른 것이 남음. 사진 · 동영상은 기존 업로드(파일 머리로 형식 확인 · 20 MB / 100 MB · 위치 정보 지우기) — 안 되는 파일은 이유와 함께 failed로 남고, 하나도 안 되면 만들지 않음 |
| 모델 파일 올리기 | Done | 새 프로젝트의 "Upload a model"(.io · .ldr · .mpd, 64 MB까지, 이름 · 크기 · 파일 머리를 고를 때와 서버가 두 번 확인). 파일은 숨은 비공개 초안 작품(`projects.origin = 'media_lab'`)의 첫 버전이 되어 변환되고, 파일 확인이 진행을 보인다. 프로젝트를 지우면 숨은 작품도 지워짐 |
| 파일 확인 (MLS03a · b · c) | Done | 고정한 버전의 실제 상태: 변환 중(퍼센트, 3초마다 다시 읽음) · 준비됨(부품 수, 그려지지 않는 부품 `revisions.unmatched`, 조립 단계 없음 `capabilities.steps === false` — 정보가 있을 때만) · 실패(진행 막음, "Open the work"). 사진 프로젝트는 파일마다 상태 |
| 개요 (MLS04) | Done | 자세히(형식 · 템플릿 · 모델 버전 · 마지막 수정) · 파일 목록 · 작품 연결/풀기 · 이 프로젝트로 만든 것 · 이름 바꾸기 · 복제 · 지우기(확인 대화상자, 만드는 중이면 BUSY로 거절, 이 프로젝트에만 올린 파일은 함께 지움). 수정은 revision을 맞춰야 하고 다르면 `REVISION_CONFLICT`(덮어쓰지 않음). "Make an image or video"는 지금의 이미지 · 회전 영상 화면을 `?mp=`로 열어 결과가 프로젝트에 붙음 — 고정한 버전이 작품의 지금 버전과 같을 때만 |
| Quick Create · 편집기 · 타임라인 · 내보내기 점검 | 안 함 | 다음 slice (MLQ · MLE · MLX · MLS05 · MLS06). 개요에 버튼을 두지 않음 |
| 테스트 | Done | `media-projects.int.test.ts`(11: 내 작품 · 남의 작품 거절 · 비공개 유지 · 두 계정 목록 분리 · 검색/정렬 · 복제 · 충돌 · 지우기와 BUSY · 사진 업로드 · 변환 중 · 계정 삭제 · 스위치 꺼짐 404), `media-project-config.test.ts`. E2E 65(빈 화면 → 2단계 → 편집기 → 확인 → 개요 → 이름 → 복제 → 지우기, 다른 계정 404, axe · 390px; `E2E_MEDIA_V2=0`이면 꺼진 모습). E2E는 스위치를 켜고 돌므로 52 · 60은 만든 것 목록을 Exports 탭에서, 만들기 화면은 `?work=`로 연다 |

## Media Lab 템플릿 통합 A (2026-12-11) — 브랜치 `media-tplmerge` (계획 `LEFA_media_template_consolidation.md`, Figma D11)

| 항목 | 상태 | 내용 |
|---|---|---|
| S0 토스트 | Done | 템플릿을 바꾸면 "Template changed to {name}" + Undo만 (남은 것 · 바뀐 것 요약은 뺐다 — `switch-summary.ts`와 그 번역은 정리 슬라이스로) |
| S1 별칭 · 구조 쇼케이스 삭제 | Done | `TEMPLATE_ALIASES`(satisfying-build · technical-showcase-light → cinematic-reveal) 한 곳. 열기(`sceneTemplateSlug` · `templateOf` · `startMode`) · 저장(열이 저절로 이사, `template_applied`는 남기지 않음) · 만들기(`cleanCreate` · `?template=`) · 공개 상세(옛 주소는 쇼케이스로) · 갤러리 강조 · 조립 스위치가 거친다. 옛 템플릿 정의는 글자를 알아보는 데만 남겨 템플릿을 바꿔도 제목이 둘이 되지 않는다. 마이그레이션 · 판 올림 없음 |
| S2 시네마틱 쇼케이스 | Done | Cinematic Reveal + Satisfying Build (slug `cinematic-reveal` 그대로): Opening 3 · Build 10 · Reveal 7초, 끝에 부품 수. Make it yours 맨 위 Build 묶음 "Build the model first"(기본 켬: 단계가 있으면 실제 순서, 없으면 보여주기용 조립 · 끄면 짧은 컷), 선택 필드 `direction.buildFirst` |
| 옛 프로젝트 안내 | Done | 지운 템플릿으로 만든 프로젝트를 열면 모델 카드 아래 한 번 (`users.dismissed_hints`의 `media_template_moved`) |
| 남은 것 | 안 함 | B 모델 투어(Hero Reveal · Detail Shorts · Gallery Walk 합치기) · C 설명서 링크 · D 새 템플릿(Turntable Loop · Inside Look · Parts Fly-In) · 정리 슬라이스 |

## Media Lab 템플릿 통합 B (2026-12-11) — 브랜치 `media-tour` (계획 §3-2 · §6, Figma D11 TPL03 · TPL03b · TPLM02)

| 항목 | 상태 | 내용 |
|---|---|---|
| 모델 투어 | Done | Hero Reveal + Detail Shorts + Gallery Walk = Model Tour (slug `hero-reveal` 그대로). 배치는 모델로 고른다 — Compact(영웅 · 실루엣 · 클로즈업 · 반대쪽 · 엔딩) · Walk(실루엣 · 정면과 크기 · 클로즈업 · 반대면 · 넓게 · 엔딩, 발자국 ≥ 높이 · 500개 이상 — `TOUR_CONFIG` TBD). Compact 둘 = 예전 Hero Reveal, Walk 둘 = 예전 Gallery Walk 그대로 |
| Tour 묶음 | Done | Make it yours 맨 위 (폰은 Template 화면의 Tour 줄 → 시트): Layout Auto · Compact · Walk, Close-ups 1~3(후보 수 · 영상 길이까지 — 10초는 글자 컷이 2초를 받도록 줄인다), 칸마다 썸네일 · 이름 · 부품 수 · auto/yours · Change(고르기 창: 썸네일 격자, 다른 칸이 쓴 것은 흐리게, Use the auto pick), Start with a close-up, Reset to auto. 고른 것은 예전 그대로 `direction.poi`, 고른 배치만 선택 필드 `direction.tourLayout`. 줄이기는 그 장면만 끈다(카메라 편집은 그대로), 배치 · 첫 컷 · 늘리기는 같은 템플릿으로 다시 만든다(글자 · 음악 · 스타일 · 정면 · 길이 그대로). Details의 "Detail spots" 줄은 Tour로 옮겼다 |
| 옛 프로젝트 | Done | 별칭 detail-shorts · gallery-walk → hero-reveal. 저장된 장면 그대로 모델 투어로 열리고 안내 한 번(옛 이름), 저장하면 열이 `hero_reveal`로, 옛 주소 `/tools/media/templates/detail-shorts`는 301. 옛 레시피는 글자를 알아보는 데만 남아 템플릿을 바꿔도 제목이 둘이 되지 않는다. 마이그레이션 · 판 올림 없음 |
| 테스트 | Done | `media-tour2.test.ts`(21) · `media-tour2.int.test.ts`(3), E2E 144-model-tour + 99 · 112 · 113 · 116 · 141 · 142 · 143 · 66 · 85 갱신 |
| 남은 것 | 안 함 | Pace(TPL03에 없어 뺐다) · "고른 서브모델만 보이기"(숨김)는 하지 않음(클로즈업할 곳 고르기만) |

## Media Lab 템플릿 통합 C (2026-12-11) — 브랜치 `media-link` (Figma D11 TPL01 · TPL04 · TPL04b · TPLM03)

| 항목 | 상태 | 내용 |
|---|---|---|
| 이름 | Retired | "Instructions Promo Light" → "Instructions Promo"(slug `instructions-promo-light` 그대로), 카드 한 줄 "Cover, facts, instructions link", 마지막 장면 "Get the instructions". **Cinematic Assembly로 대체했다가 Cinematic Assembly도 2026-12-22에 지웠다 — 옛 slug는 쇼케이스로 열린다**(아래 절) — 이 템플릿과 S13의 Instructions Teaser(`instructions-promo`)는 갤러리 · 공개 화면 · 등록부에서 빠졌고, 옛 주소 · 저장된 프로젝트 · API의 옛 slug는 별칭(`TEMPLATE_ALIASES`)으로 `cinematic-assembly`로 열린다(옛 프로젝트는 저장된 장면 그대로). 끝 글(Closing line)과 "Add my instructions link"는 템플릿과 상관없이 엔딩이 있는 모든 템플릿의 기능이라 그대로다 |
| 끝 글 = 보통 글 항목 | Done | Words › Closing line이 접히지 않는 목록 항목(이름 · `n / 80` · 스위치 · 칸). 스위치를 끄면 미리보기에서 지운 것과 같다(`setEndingLineShown` = `removeText`) |
| Add my instructions link | Done | 칸에 "Instructions: <작품 주소>"(work.link — 공개한 내 작품만, 호스트는 설정). 쓴 글이 있으면 뒤에 붙인다. "Link added" + Remove the link. 비공개 · 샘플 · 올린 모델 · 사진만은 꺼지고 까닭. 새 저장값 없음(장면 JSON의 글자 하나) |
| 미리보기에서 고치기 | Done | 끝 글을 누르면 도구 줄에 이름 · 고치기(Words 칸으로) · 위로 · 아래로(한 줄씩) · 원래 자리로 · 지우기. 폰은 Words 시트의 "This line in the video" 위로 · 아래로 · 지우기 |

## Media Lab Fine-tune 슬라이스 C · 글자 모양 · 움직임 · 글자 카드 (2026-12-12) — 브랜치 `ft-text` (Figma D12 FT-C01~C07 · CM01~CM03)

| 항목 | 상태 | 내용 |
|---|---|---|
| 글자 모양 | Done | `TextStyle.stroke?/shadow?/background?/family?`(선택 필드 · 판 그대로). Style 묶음: 샘플 · Looks 5개(Clean · Outline · Soft shadow · Caption box · Label, 고친 뒤엔 Custom) · 글꼴 · Outline · Shadow · Background box. 배경 상자는 글자 상자 안쪽에 들어가서 안전영역 · 자리 계산이 그대로다. 숫자 · 목록은 `lib/media-text-style-config.ts`(TBD) |
| 글꼴 | Partial | Wanted Sans + Noto Serif(KR · JP) · Black Han Sans · Zen Maru Gothic(+ Jua) · Nanum Pen Script, 모두 OFL-1.1(@fontsource, 같은 서버에서 내려줌). 쓰는 글꼴만 `lib/media/fonts.ts`가 불러오고, 내보내기는 그림 전에 모두 기다린다. **최종 글꼴은 사람이 정한다** |
| 움직임 | Done | `Clip.textAnim?: { in?, out?, loop? }`. In · Out = Fade · Rise · Pop · Typewriter · Slide · Letter by letter, Loop = Float · Pulse · Sway. 예전 fade 값은 In · Out의 Fade로 읽는다(Fade는 예전 필드에 그대로 저장). 프레임 결정(`media-scene/text-anim.ts`), 길이는 클립의 절반까지, Play preview(움직임 줄이기는 건너뜀) |
| 글자 카드 | Done | Title card · Lower third · Ending card (`media-scene/text-cards.ts`): 연결 글자 1~3줄을 한 번에 넣고 Undo 한 번에 되돌린다. 값이 없는 줄(비공개 작품의 주소)만 빠지고 알린다 |
| 남은 것 | Human | 타임라인 클립 끝의 In/Out 길이 막대 · 타임라인 줄의 Add text 팝오버(슬라이스 A와 같은 `Timeline.tsx`라 이번엔 건드리지 않음) · Typewriter 캐럿 |

## Media Lab Fine-tune 슬라이스 B · 미리보기에서 직접 조작 (2026-12-13) — 브랜치 `ft-direct` (Figma D13 FT-B01~B08 · BM01~BM04)

| 항목 | 상태 | 내용 |
|---|---|---|
| 고르기 | Done | 글자 · 로고 · 이미지 · 도형을 미리보기에서 눌러 고른다(겹치면 위 것, 같은 자리를 또 누르면 아래 것). 빈 곳을 누르면 장면, Esc는 한 단계 위 |
| 손잡이 | Done | 모서리 = 글자 크기(16~200px) · 이미지는 비율 유지(Shift 자유) · 도형은 자유(Shift 비율), 변 = 글자 폭, 둥근 손잡이 = 회전(15° 붙기, Alt 자유). 잠긴 클립은 점선 + 자물쇠, 숨긴 줄은 점선 자리표시. 안전영역은 안내(Move inside)만 |
| 회전 | Done | `Clip.rotationDeg?`(선택 필드, 판 그대로, 불러올 때 -180..180 정규화). 미리보기 CSS와 내보내기 캔버스가 `evaluate()`의 같은 값을 그린다. 패널 Place · Elements에 Rotation 행 |
| 툴바 | Done | 고른 것 위의 떠 있는 툴바(글자 · 요소 · 장면) — 폰은 아래에 붙는다. 숫자는 `lib/media-direct-config.ts`(TBD) |
| 남은 것 | Human | 요소 툴바의 Replace · 도형 Colour · 이미지 자르기, 폰의 두 손가락 제스처, 단축키 시트에 새 키 |

## Media Lab Fine-tune 슬라이스 D · 전환 · 음악 줄 (2026-12-14) — 브랜치 `media-ft-d` (Figma D14 FT-D01~D06 · DM01~DM03)

| 항목 | 상태 | 내용 |
|---|---|---|
| 전환 고르기 | Done | 효과 그림 칩 8개(Cut · Fade · Dissolve · Slide · Zoom + 새 Wipe · Push · Flash) · 방향(Slide · Wipe · Push) · 길이 슬라이더 · Preview · Apply to all transitions(되돌리기 한 단계). Scene 탭 · 타임라인 팝오버 · 폰 시트가 `TransitionPicker` 하나를 쓴다. Blur whip은 Safari 문제로 1차에서 뺐다. 숫자 · 목록은 `lib/media-ft-transition-config.ts`(TBD) |
| 전환 저장 모양 | Done | `type`은 옛 5개 그대로(`validateSnapshot`이 모르는 값을 거절해서) + 선택 필드 `Transition.kind?/dir?`. 새 효과는 가까운 옛 종류를 `type`에 같이 쓴다(Wipe · Push → slide, Flash → fade). 옛 코드는 옛 종류로 그리고, 모르는 kind는 `type`으로 그린다. 판 그대로 · DB 변경 없음 |
| 전환 그리기 | Done | `transitionMix`가 `{from, to, shiftX/Y, fromShiftX/Y, scale, clip, flash}`를 돌려주고 미리보기(CSS)와 내보내기(캔버스)가 같이 쓴다. 미리보기는 전환 중 앞 장면의 마지막 프레임을 한 장 깔아 Push · Wipe · Flash · Dissolve가 내보내기와 같게 보인다(영상 장면은 배경만) |
| 전환 길이 한도 | Done | 전체 한도 · 이 장면 · 앞 장면에 "더 짧은 장면의 절반"(TBD)을 더했다. 편집만 지키고 `validateSnapshot`은 옛 한도라 예전 프로젝트는 그대로 열린다 |
| 타임라인 Effects 줄 | Done | 장면 경계에서 길이만큼의 블록. 오른쪽 끝을 끌어 길이(비트 붙기), ←/→ 0.05초 · Shift 0.25초 · Backspace는 Cut · Enter는 고르기 |
| 음악 파형 | Done | 음악 줄이 72px로 높아지고 파형이 보인다(`loadAudio`가 푼 소리에서 봉우리 2,000개를 한 번 계산, 메모리에만 · 앞 90초 · 읽기 15초 예산 · Cancel · Try again). 그릴 수 없는 파일은 점선 막대(재생 · 내보내기는 그대로) |
| 볼륨 점 | Done | `Clip.gainKeys?: {frame, gain}[]`(선택 필드 · 판 그대로 · 최대 12개 TBD). gain은 클립 볼륨에 대한 0..1 비율, 처음 · 끝은 저장하지 않고 페이드가 따로 곱해진다. `audioSchedule`이 점을 직선으로 이어서 미리보기와 내보내기가 같은 일정을 쓴다. 자르기 · 나누기 · fps 변경에서 선이 끊기지 않는다 |
| 볼륨 선 편집 | Done | 타임라인 음악 줄의 흰 선 · 점(끌기 · 두 번 눌러 더하기 · ↑↓←→ · Delete) · 페이드 손잡이(끌기 · ←/→) · 읽기값 · 끌기 전 선 · 비트 붙기(Alt로 끔). 패널 Volume shape(점 목록 · 시간 · 크기 · Add at playhead · Flatten) · 페이드 프리셋 None · Short 1초 · Long 3초. 폰은 시트의 112px 막대 + 스테퍼 |
| 자동 줄이기 | 안 함 | 영상에 사람 목소리가 없어 줄일 대상이 없다(설계 §3). 음성 해설이 생길 때 같이 설계 |
| 남은 것 | Human | 글자 · 요소 키프레임과 조립 속도 곡선(2차, 설계 없음) · 단축키 시트에 새 키 · 새 효과 이름과 개수 · 파형 저장 여부(큰 파일이 느릴 때) |

## Media Lab Cinematic Assembly — 제거됨 (2026-12-22) — 브랜치 `cas-remove`

| 항목 | 상태 | 내용 |
|---|---|---|
| 템플릿 | 제거됨 | P0(#295 · #296)로 넣은 Cinematic Assembly(`cinematic-assembly`)를 주인이 지우라고 해서 코드까지 지웠다: 템플릿 정의 · 장면 빌더(`media-scene/cinematic-assembly.ts`) · Make it yours의 하이라이트 세기 · 카메라 거리 묶음 · `casRegion` · 그 테스트 · E2E 189 · 215 · ko/ja 카탈로그 `media-cinassembly`. 갤러리 맨 앞과 새 3D 프로젝트의 기본은 다시 Cinematic Showcase(`cinematic-reveal`)다 |
| 옛 프로젝트 | Done | 저장된 `templateSlug`가 `cinematic-assembly`(또는 `instructions-promo`, `instructions-promo-light`)여도 열린다: `template-aliases`가 `cinematic-reveal`로 풀어 연다(장면 · 글자 · 길이는 저장된 그대로, 편집기는 쇼케이스 이름표). 정의를 남기지 않아 템플릿을 바꿀 때 옛 Cinematic Assembly 글자를 템플릿 글자로 알아보지는 못한다(사람 글자로 남는다) — 배포 전이라 저장된 것은 개발 DB뿐 |
| 남긴 것 | Done | 다른 P0 · P1이 같이 쓴다: `media-scene/assembly-sequence/sequential.ts` · `camera-shots.ts` · `background-image.ts`(배경 사진) · `length-mode.ts`와 길이 Auto/목표/Manual(`AUTO_FORMULA_TEMPLATES`는 지금 빈 목록 — 산식을 가진 조립 템플릿이 자기 slug를 더한다) · 하이라이트 cinematic look · 조립 트랙 `spotlight` · `options.shots` |
| 이름 | 알림 | 시퀀스 · 카메라 구도가 읽는 숫자는 `media-cinematic-assembly-config.ts`(`CAS_CONFIG`)에 그대로 있다 — 템플릿 없이 CAS 이름만 남았다. P1 통합 뒤에 이름을 바꾼다. 템플릿 전용 값(배경 · 조명 · 길이 · region916)만 뺐다 |

## Media Lab 조립 시퀀스 모듈 · Exploded / Dynamic Assembly (2026-12-22) — 브랜치 `p1-final` (주인 스펙 P1, 아직 배포 안 함)

| 항목 | 상태 | 내용 |
|---|---|---|
| 시퀀스 모듈 | Done | `media-scene/assembly-sequence/*`: Sequential · Exploded · Directional · Layer · Wave · Floating · Submodel · Reverse. 같은 입력 · 같은 출력(`AssemblySequence`)이라 템플릿이 종류만 고른다. 숫자는 `media-assembly-sequence-config.ts`(TBD) |
| 템플릿 | Done | Exploded Assembly(ko "퍼져서 조립"): 부품이 퍼져 있다가 묶음마다 제자리로, "분해로 끝내기" 선택. Dynamic Assembly(ko "다이내믹 조립"): 장면마다 모델 모습에 맞는 시퀀스를 자동으로 고른다. 둘 다 Hook · 조립 · Reveal, 길이는 모델이 정한다(Auto · 목표 · Full Build). CAS는 되살리지 않았다 — 공용 값(배경 · 조명 · 비네트 · 렌즈 · 9:16 모델 자리)은 `media-assembly-template-config.ts`(`ATPL_CONFIG`) |
| 장면 속성 | Done | "조립 방식"(`Assembly style`): 종류 · 속도 · 방향 · 높이 등 설정, "설정 더 보기"(`More settings`). 한 번의 편집 = 되돌리기 한 단계 |
| 9:16 구도 | Done | 글자 없는 장면(Hook · 조립)은 안전영역 아래 띠 일부까지 쓰는 모델 자리(`region916`)로 가운데에 온다(`assemblyRegion`). 조립 · Reveal은 어느 프레임에서도 모델이 잘리지 않는다(시험 `media-tpl-seq-916`) |
| 목록 순서 | Done | Cinematic Showcase → Exploded Assembly → Dynamic Assembly → Model Tour → … (Showcase가 기본 · Recommended라 맨 앞) |
| 폰 템플릿 시트 | Done | 열 때 고른 카드가 보이게 시트가 스스로 스크롤한다(`revealSelectedCard`). E2E 216의 스크롤 우회를 지웠고 217이 셋째 카드(Dynamic)로 본다 |
| 기존 템플릿 | Done | 골든 digest를 origin/main(20d6fe44)에서 다시 뽑았고, 기존 아홉 템플릿 모든 프레임이 그대로다(`media-seq-core`) |
| 남은 것 | Human | 한국어 이름(임시) · 숫자 눈으로 맞추기(`media-exploded-assembly-config` · `media-dynamic-assembly-config` · `ATPL_CONFIG`) · 시퀀스 설정 문구 · Showcase Build 장면도 시퀀스를 고를지 · 이름 `CAS_CONFIG`를 바꿀지 |

## Media Lab 템플릿 반복 미리보기 (2026-12-22) — 브랜치 `tpl-preview` (주인 스펙 P1 "고르기 전에 움직임 확인", 아직 배포 안 함)

| 항목 | 상태 | 내용 |
|---|---|---|
| 무엇이 움직이나 | Done | 공개 템플릿 목록 · 상세(로그아웃 포함)의 카드와 편집기 갤러리 카드(+ 카드 자세히). 영상 파일이 아니라 **미리보기 · 내보내기와 같은 `evaluate()` + `paintFrame`**으로 프레임을 계속 그린다(`thumbs.ts openTemplateLoop`) — 거짓 미리보기가 아니다. 공개 화면의 모델은 공식 샘플 작품(`sampleWorks()[0]`, loader의 `preview`), 편집기는 그 프로젝트의 모델. 샘플이 없거나 모델을 못 불러오면 정지 그림 그대로 |
| 반복 구간 | Done | 6~8초: 모델 장면이 이어진 부분(제목 · 맺음 카드는 뺀다)에서 7초를 골라(앞에서 25% 들어간 곳) 처음 · 끝 0.35초를 카드 배경으로 사라지게 해 점프를 가린다. Loop 템플릿은 처음부터 이음매 없이(`pickLoopWindow`) |
| 성능 | Done | 보이는 카드만(IntersectionObserver) · 동시 재생 수 제한(공개 데스크톱 2 · 폰 1 · 편집기 1) · 모델 뷰어(WebGL)는 모델마다 하나를 같이 써서 카드마다 컨텍스트를 만들지 않는다 · 탭이 숨겨지면 멈춤 · 폰은 해상도를 낮춘다 · 그리는 데 오래 걸리면 간격을 늘린다 · 공개 화면을 떠나면 뷰어를 닫는다. 공개 목록은 덜 돈 카드에게 차례로 넘긴다(`LoopGroup`) |
| 접근성 | Done | 카드마다 멈춤 · 재생 단추(44px, 이름 "Pause/Play the preview of …"), 움직임 줄이기에서는 저절로 안 움직이고 재생을 누르면 한 바퀴. 캔버스는 `aria-hidden` |
| 순서 | Done | 공개 · 편집기 모두 레지스트리 순서 그대로(Cinematic Showcase → Model Tour → …; Cinematic Assembly는 2026-12-22에 지웠다). 조립 템플릿(P1)이 생기면 레지스트리 자리를 따라 들어온다 |
| 설정 | TBD | 모든 숫자(길이 · fps · 해상도 · 동시 재생 수 · 숨김 지연)는 `apps/web/src/lib/media-tplpreview-config.ts` 한 곳, 전부 임시값 |
| 테스트 | Done | API 단위 `media-tplpreview.test.ts`(순수 부분) · E2E 216(공개 목록 · 상세 · 움직임 줄이기 · 모델 실패 · 390px · 편집기) · 174 갱신(움직임을 캔버스 화소로 본다) |
| 남은 것 | Human | 숫자 눈으로 맞추기 · 폰 해상도(168px)가 흐리면 올릴지 · 운영 샘플 모델 접근(공개 샘플이 있어야 로그아웃 화면이 움직인다) |

## 테스트 기반 (0단계에서 바꾼 것)

- `pnpm e2e:isolated`: 전용 DB(`lefa_e2e`) · 저장소(`.storage-e2e`) · 포트(3201 · 3301)로 띄워 시드부터 돌린다. 개발 데이터에 흔들리지 않는다. 시드는 DB 이름이 `_e2e`일 때만 돈다.
- E2E가 `e2e/scenarios/*.mjs` 12개로 나뉘었다. `--only <이름|태그>`로 고르면 그 시나리오가 기대는 앞 시나리오까지 같이 돈다. 실패하면 `.e2e-artifacts/`에 스크린샷이 남는다.
- CI(`.github/workflows/ci.yml`): 타입 검사 · 단위 · 통합 테스트(API 테스트는 4갈래로 나눠 동시에 돈다). LDraw 카탈로그를 만들어 카탈로그가 필요한 통합 테스트도 돈다. Ultima(공개 저장소)를 같은 상대 경로에 받아 빌드한다. E2E는 litor-pack 빌드가 필요해 아직 CI에 없다.
