# 가져오기(Import) 코드 조사 (06-01)

2026-12-01 기준 가져오기 기능을 처음부터 끝까지 훑은 기록이다. DB · API · 워커 · 웹 · 테스트의 코드 경로, 지원하는 출처, 실제 테스트 결과를 적는다. 06-02~06-24를 손대기 전에 여기서 이미 있는 모듈을 찾아 쓴다. 같은 일을 하는 모듈을 새로 만들지 않는다.

가져오기는 세 갈래다. 서로 코드를 나눠 쓰지 않는다.

| 갈래 | 들어가는 곳 | 만드는 것 | 작업 큐 |
| --- | --- | --- | --- |
| 외부 콘텐츠 가져오기 | Studio › Import (`/studio/import/*`) | 프로젝트 초안 · 게시물 초안 · 기존 프로젝트에 사진 더하기 | `import_fetch` · `import_process` · `import_ai` |
| 링크 하나 | Studio › Import › Link one post (`/studio/import/link`) | `project_sources` 한 줄 (새 초안 또는 내 프로젝트) | 없음 (요청 안에서) |
| 부품 목록 가져오기 | Library › Parts › Import (`/library?tab=parts`) | `inventory_items` 수량 | 없음 (요청 안에서) |

## 흐름 (외부 콘텐츠)

```
웹 Source 화면 ── createImport ──▶ import_jobs(created)
   │ ZIP: POST /api/import/:id/archive (디스크로 흘려 씀, stats.archives에 키)
   │ 사진 · 폴더: addImportFiles (8개씩, 바로 import_items)
   ▼
startFetch ── 압축이 있으면 enqueue import_fetch ──▶ 워커 fetchImport ──▶ ready
   ▼
Select: saveSelection (첫 진입이면 규칙 기반 자동 묶기)     ┐ startAi → import_ai
Organize: saveOrganization                                  ┘ (선택, AI_PROVIDER가 있을 때만)
Review: createDrafts (권한 확인 필수) ── enqueue import_process ──▶ 워커 processImport
   ▼
complete | partial | failed + 알림(import_done · import_failed) ──▶ History · Detail (retry · cancel · delete · clear)
```

상태는 `import_jobs.status`(created → fetching → ready → processing → complete · partial · failed · cancelled)와 `import_jobs.step`(select · organize · review)으로 정해진다. 어느 화면으로 보낼지는 `apps/api/src/lib/import/steps.ts:6` `importPath()` 하나가 정한다. 웹과 API가 같이 쓴다.

## 지원 출처

| 출처 | 방식 | 읽는 것 | 한도 | 외부 계정 · 키 | 지금 상태 |
| --- | --- | --- | --- | --- | --- |
| Instagram "내 정보 다운로드" ZIP (JSON) | 압축 올리기 → `instagram` provider (`lib/import/providers.ts:49`) | `content/posts_N.json`(2021~ · 2024~ `your_instagram_activity/` 아래도), `reels.json`, `igtv_videos.json`, 옛 `media.json`, 계정 이름(`personal_information.json`). 글 · 원래 날짜 · 사진 · 영상. 깨진 한글/이모지 복원(`archive.ts:47`) | ZIP 4GB(`routes/import-archive.ts:13`), 항목 20만 · 게시물당 20장 · 작업당 꺼내기 10GB(`archive.ts:10`), 후보 2,000개(`run.ts:15`), 파일 하나 100MB(`run.ts:102`) | 없음 | 동작. HTML 형식이면 JSON으로 다시 받으라고 안내(`providers.ts:73`). 스토리 · DM · 연락처는 읽지 않는다 |
| Instagram 계정 연결 | OAuth | — | — | Meta 앱 심사 필요 | 없음. 화면에 "Coming soon"(`studio-import-new.tsx:22`) |
| 내 파일: 사진 · 폴더 | `addImportFiles` (`actions/imports.ts:45`) | JPEG · PNG · WebP · GIF · MP4 · WebM(바이트로 확인, `run.ts:25`). 파일 이름이 글, `lastModified`가 날짜, 폴더 이름으로 미리 묶음 | 파일 하나 100MB(`actions/imports.ts:54`) | 없음 | 동작 |
| 내 파일: ZIP | 압축 올리기 → `files` provider (`providers.ts:100`) | 위와 같은 형식, `__MACOSX` · 숨김 파일 제외, 내용 SHA-256이 외부 ID | Instagram ZIP과 같음 | 없음 | 동작 |
| YouTube · Vimeo 링크 | 링크 하나 (`lib/links.ts`) | 주소 정규화, oEmbed 제목, 공식 플레이어 임베드 | 512KB · 5초 · 리다이렉트 3번, 프로젝트당 링크 20개(`project-links.ts:7`), 사용자당 시간 60번(`limits.ts:39`) | 없음 | 동작. 영상은 복제하지 않는다 |
| Instagram 게시물 링크 | 링크 하나 | 주소만(로그인 벽이라 제목을 읽지 않음, `links.ts:161`) | 위와 같음 | 없음 | 동작 |
| Rebrickable MOC 링크 | 링크 하나 | 주소 · 페이지 제목 | 위와 같음 | 없음 | 링크만 동작. 파일 · 사진 가져오기 없음 |
| Flickr | 링크 하나로 분류만(`links.ts:55`) | 주소 · 페이지 제목 | 위와 같음 | (Flickr API 키 필요할 것) | 사진 가져오기 없음. 카드는 "Coming soon"(`studio-import.tsx:16`, `studio-import-new.tsx:17`) |
| 다른 웹 페이지 | 링크 하나 | `og:title` · `<title>` | 위와 같음, SSRF 차단(`links.ts:60~146`) | 없음 | 동작 |
| AI 제안 (고르기 · 묶기) | `import_ai` 작업 → `lib/ai/suggest.ts` | 고른 글의 본문(계정 · 링크 지움)과 사진 한 장(4MB 이하) | 한 번에 500개(`ai/rules.ts:4`), Gemini 요청 15MB · 분류 25개씩 · 40개 넘으면 묶기에 사진 안 보냄(`ai/gemini.ts:28`), 사용자당 하루 30번(`limits.ts:41`) | `AI_PROVIDER=gemini` + `GEMINI_API_KEY`(`ai/provider.ts:18`) | 루트 `.env`에 `AI_PROVIDER`가 없어 none → 버튼이 안 보인다(`loaders/studio-import-step.ts:19`). 키 대기. 개발 · E2E는 `fake`(`scripts/e2e-isolated.mjs:18`) |
| 부품 목록: BrickLink XML | 붙여 넣기 · 파일 (`actions/parts.ts:38`) | Wanted List · Inventory XML의 `ITEMTYPE=P` | 파일 5MB, 5,000줄 | 없음 | 동작 |
| 부품 목록: Rebrickable CSV | 위와 같음 | `Part,Color,Quantity[,Is Spare]` | 위와 같음 | 없음 | 동작 |

`import_source` enum에는 `flickr` · `rebrickable` · `url`도 있지만(`0010_external_import.sql:2`) 작업을 만드는 쪽은 `instagram` · `files`만 받는다(`actions/imports.ts:33`, `providers.ts:122`). 나머지 셋은 `project_sources.provider`와 `posts.origin`에서만 쓰인다.

## DB

| 마이그레이션 | 테이블 · 열 | schema.ts | 메모 |
| --- | --- | --- | --- |
| `0010_external_import` | `import_jobs` · `import_items` · `import_groups` · `project_sources`, enum `import_source` · `import_status` · `import_item_role`, 알림 `import_done` · `import_failed` | `:838~938` | 작업 1 : 항목 N : 묶음 N. 항목 · 묶음은 작업을 지우면 같이 지워진다(cascade). 만든 프로젝트 · 게시물은 `set null`이라 남는다 |
| `0016_parts_imports` | `parts_imports`(user · hash · lines · pieces) | `:452` | 부품 목록 지문. 같은 목록을 두 번 넣기 전에 묻는다 |
| `0021_import_seen` | `import_seen`(user, external_id) PK | `:871` | 가져온 원본 기억. 기록을 지워도 남는다. 마이그레이션이 지금까지 가져온 것을 채운다 |
| `0022_import_origin` | `media.origin` · `posts.origin` (jsonb `ImportOrigin`) | `:97` · `:223` · `:865` | 원래 provider · 외부 ID · URL · 원래 날짜 · 계정. 마이그레이션이 옛 글의 만든 날짜를 가져온 날로 되돌린다 |
| `0023_links_hints` | `project_sources.title` · `embed`, `(project_id, url)` 유니크, `users.dismissed_hints` | `:927~938` | 링크 하나 · Welcome 안내 |
| `0024_import_ai` | `import_groups.ai`, `import_items.ai` | `:889` · `:915` | AI 판단 · AI 묶음 표시. 진행 상태는 `import_jobs.stats.ai`(`:842`) |

`import_jobs.stats`(jsonb, `ImportStats` `:845`)에 진행률 · 단계 이름 · 올린 압축 키(`archives`) · 계정 · 결과 수 · `tempCleared`가 모두 들어간다. 따로 열을 만들지 않는다.

## API

### 액션 — `apps/api/src/actions/imports.ts`

웹은 `apps/web/src/actions/imports.ts`(생성 파일, `scripts/gen-actions.mjs`)로 그대로 부른다.

| 함수 | 줄 | 하는 일 |
| --- | --- | --- |
| `createImport` | 30 | 작업 만들기. `instagram` · `files`만, 사용자당 시간 10개(`limits.ts:37`), `targetProjectId`는 내 프로젝트일 때만 |
| `addImportFiles` | 45 | 사진 · 영상을 바로 항목으로. 해시로 중복 확인 후 고르기에서 뺀다. 작업을 `ready`로 |
| `startFetch` | 69 | 압축이 있으면 `import_fetch`, 없으면 바로 `ready` |
| `saveSelection` | 81 | 고르기 저장. 묶음이 없으면 `suggestGroups`로 자동 묶기(`:95`), 프로젝트에서 시작했으면 전부 `existing` 한 묶음 |
| `autoGroup` | 113 | 자동 묶기 다시 |
| `saveOrganization` | 124 | 화면의 묶음 전체를 받아 저장. 이미 만든 묶음은 그대로, 남의 프로젝트 · 다른 작업 항목은 무시 |
| `createDrafts` | 154 | 검토 내용 저장 + 권한 확인 체크 필수 + 갤러리 자리 확인(`roomProblem` `:172`) → `import_process` |
| `startAi` | 191 | AI 제안 시작(`import_ai`). provider가 있고 `ready`이고 내 작업일 때만 |
| `retryImport` | 208 | 실패한 묶음만 다시. 수집에서 실패했으면 `startFetch` |
| `cancelImport` | 219 | 취소 + 임시 파일 삭제 |
| `deleteImport` | 230 | 기록 삭제. 만든 프로젝트 · 게시물은 남는다 |
| `clearImportFiles` | 241 | 임시 파일만 삭제(기록은 남김) |
| `previewLink` · `importLink` | 254 · 264 | 링크 확인 · 저장. 새 초안이면 링크 저장 실패 시 초안도 롤백 |

### 라우트 · 로더

| 파일 | 하는 일 |
| --- | --- |
| `routes/import-archive.ts` | `POST /api/import/:id/archive`(`server.ts:169`, `x-lefa-rpc` 헤더 필수). 본문을 `imports/<job>/archive-N.zip`으로 흘려 쓰고 4GB에서 끊는다 |
| `loaders/studio-import.ts` | IMP-01 개요(숫자 · 진행 중 · 최근) |
| `loaders/studio-import-new.ts` | IMP-02 출처 고르기. `targetProject()`를 다른 로더도 쓴다 |
| `loaders/studio-import-source.ts` | IMP-04 올리기. provider는 `instagram` · `files`만 |
| `loaders/studio-import-job.ts` | IMP-05 수집 중. `fetching`이 아니면 맞는 단계로 보낸다 |
| `loaders/studio-import-step.ts` | select · organize · review · processing · complete 공통. 상태에 맞지 않는 단계면 보낸다. `ai` 켜짐 여부 · 내 프로젝트 · 카테고리 |
| `loaders/studio-import-history.ts` | IMP-11 이력(최근 500개, 출처 · 상태 거르기) |
| `loaders/studio-import-detail.ts` | IMP-12 작업 상세 |
| `loaders/studio-import-link.ts` | IMP-15 링크 하나 |

조회는 `lib/queries/imports.ts`가 한다: `listImportJobs`, `importOverview`, `importJobDetail`(다른 작업에서 가져온 같은 원본을 `duplicateOf`로), `myProjectChoices`(합치기 전 요약용 사진 수 · Build Log 수 · 모델 버전), `sourcesFor`(공개 프로젝트의 "Original sources", `loaders/project.ts:34`).

### `apps/api/src/lib/import/`

| 파일 | 내용 |
| --- | --- |
| `archive.ts` | `openZip`(yauzl, 필요한 항목만 읽음), 안전 한도 `ZIP_LIMITS`, 위험한 이름 · 폭탄 · 항목 수 거절, `fixText`(Instagram mojibake), `resolveEntry`, 확장자 정규식 |
| `providers.ts` | provider 계약 `ArchiveProvider` · `Candidate`(externalId · caption · takenAt · folder · sourceUrl · files). `instagram` · `files` 두 개, `PROVIDERS` 맵. 외부 ID는 Instagram `ig:<시각>:<첫 파일 이름>`, 사진 `file:<sha256>` |
| `run.ts` | 워커가 도는 본체. `stashMedia`(형식 확인 · 이미지 메타데이터 제거 · `media/imports/<job>/`에 임시 저장), `importedBefore`(`import_seen`), `fetchImport`(이어 돌기 · 예산), `processImport` → `asProject` · `mergeInto`(기존 프로젝트, 한 트랜잭션 · 잠금) · `asPost` · `logPost`(Build Log 초안) · `addSource`, `sweepImports`(보존 기간), `cleanupImport` |
| `group.ts` | 규칙 기반 묶기 `suggestGroups`: 같은 폴더, 또는 흔하지 않은 해시태그 · 첫 줄 단어가 겹치고 120일 안이면 같은 작품. 마지막 글이 표지, 앞의 WIP 글은 Build Log. 카테고리 추정. `hashtags` · `firstLine` · `isLego`를 AI 쪽도 쓴다 |
| `steps.ts` | `IMPORT_STEPS`, `importPath`, 상태 · 출처 이름표. DB를 부르지 않아 웹도 쓴다 |

### AI — `apps/api/src/lib/ai/`

| 파일 | 내용 |
| --- | --- |
| `provider.ts` | `AiProvider` 계약(classify · organize), `aiProvider()`가 환경 변수로 고른다(gemini · fake · none) |
| `gemini.ts` | Gemini `generateContent` + JSON 스키마, 키는 헤더, 429 · 503이면 한 번 재시도, 기본 모델 `gemini-flash-lite-latest` |
| `fake.ts` | 밖으로 보내지 않는 규칙 흉내(개발 · E2E) |
| `suggest.ts` | `runAiSuggestions`: 보내기 전 `scrub`, 대답 다듬기 `decideClass` · `decideGroups` · `honest`(없는 숫자 · 제작자 · 저작권 문장 삭제). 실패해도 `stats.ai`만 failed |
| `rules.ts` | 기준값(확신 0.6 · 고르기 해제 0.8 · 묶음 0.6), `shouldUnselect`. 웹도 쓴다 |

## 워커

- `apps/worker/src/main.ts:29` — `import_`로 시작하는 작업은 모두 `runImportJob`으로.
- `apps/worker/src/imports.ts` — `import_fetch` → `fetchImport`, `import_process` → `processImport`, `import_ai` → `runAiSuggestions`. 실제 코드는 `apps/api/src/lib/import/run.ts`를 상대 경로로 가져온다. 가져오기 작업은 자동 재시도하지 않고 작업을 `failed`로 둔다(`:21`). 사용자가 화면에서 다시 시도한다. 워커가 죽으면 10분 뒤 다른 워커가 다시 가져가고(`packages/pipeline/src/jobs.ts` `claim`), 수집 · 만들기 모두 이어서 돈다.
- 작업 종류 · payload 타입: `packages/pipeline/src/jobs.ts:7` (`import_fetch` · `import_process` · `import_ai`).
- 보존 기간: `apps/worker/src/sweep.ts:39`가 5분마다 `sweepImports()`를 부른다. 끝난 작업의 임시 파일은 7일 뒤, `created` · `ready`로 30일 놓인 작업은 취소하고 지운다(`run.ts:292`). 지우는 곳은 `imports/<job>`(올린 압축)과 `media/imports/<job>`(꺼낸 사진).

## 웹

| 단계 | 경로 | 파일 | Figma | 부르는 액션 |
| --- | --- | --- | --- | --- |
| (개요) | `/studio/import` | `routes/studio-import.tsx` | IMP-01 | — |
| Source | `/studio/import/new` | `routes/studio-import-new.tsx` | IMP-02 | — (링크 길이면 `/studio/import/link`로) |
| Source | `/studio/import/new/:provider` | `routes/studio-import-source.tsx` | IMP-04 | `createImport` · `uploadArchive`(XHR, `components/import/Bits.tsx:91`) · `addImportFiles` · `startFetch` |
| Source | `/studio/import/:jobId` | `routes/studio-import-job.tsx` | IMP-05 | `cancelImport` (1.5초마다 새로 읽음) |
| Select | `/studio/import/:jobId/select` | `routes/studio-import-select.tsx` | IMP-06 | `saveSelection` · `startAi('classify')`. 검색 · LEGO만 · 사진/영상 · 기간 · 정렬 · 빠른 거르기(중복 · Not LEGO · Unsure · 실패) |
| Organize | `/studio/import/:jobId/organize` | `routes/studio-import-organize.tsx` | IMP-07 · IMP-14 | `saveOrganization` · `autoGroup` · `startAi('organize')`. 나누기 · 합치기 · 역할 · 기존 프로젝트에 더하기 |
| Review | `/studio/import/:jobId/review` | `routes/studio-import-review.tsx` | IMP-08 | `createDrafts`(권한 확인 체크박스). 기존 프로젝트면 "What gets added / Stays as it is" 요약 |
| Done | `/studio/import/:jobId/processing` | `routes/studio-import-processing.tsx` | IMP-09 | — (1.5초마다 새로 읽음) |
| Done | `/studio/import/:jobId/complete` | `routes/studio-import-complete.tsx` | IMP-10 | `retryImport` · `deleteImport` |
| (이력) | `/studio/import/history` · `/history/:jobId` | `routes/studio-import-history.tsx` · `studio-import-detail.tsx` | IMP-11 · IMP-12 | `retryImport` · `cancelImport` · `deleteImport` · `clearImportFiles` |
| (링크) | `/studio/import/link` | `routes/studio-import-link.tsx` | IMP-15 | `previewLink` · `importLink` |

라우트 등록은 `apps/web/src/routes.ts:78~89`. 공용 조각은 `components/import/Bits.tsx`(StepHead · SourceCard · JobRow · 업로드), AI 동의 창은 `components/import/AiConsent.tsx`(IMP-16)다.

들어오는 곳: Studio 메뉴(`routes/studio-layout.tsx:38`), 새 프로젝트 메뉴(`components/studio/NewProjectMenu.tsx:16`), Studio 대시보드 · 내 프로필(`components/studio/ImportShortcut.tsx`의 `ImportShortcut` · `ProfileImportCta`, `routes/studio.tsx:7` · `routes/profile.tsx:12`), Posts(`routes/studio-posts.tsx:28`), 프로젝트 편집의 "Import to this project"(`routes/studio-project.tsx:89`), 가입 14일 안 Explore 맨 위 `components/WelcomeImport.tsx`(`routes/explore.tsx:64`, 조건은 `apps/api/src/lib/hints.ts`).

## 부품 목록 가져오기 (따로)

외부 콘텐츠 가져오기와 테이블 · 코드 · 큐를 공유하지 않는다.

- 액션: `apps/api/src/actions/parts.ts:38` `importParts`. 형식 `bricklink`면 `parseBrickLinkXml`, `rebrickable`이면 `parseRebrickableCsv`(`apps/api/src/lib/parts/io.ts:6` · `:26`).
- 번호 맞추기: BrickLink 부품 · 색 → LDraw는 `lib/parts/catalog.ts` `fromBrickLink`, Rebrickable 색은 `lib/parts/rebrickable-colors.ts`. 못 맞춘 것은 색 16 + `needsCheck`.
- 저장: `inventory_items`에 (부품 · 색 · 상태)가 같으면 수량을 더한다(`actions/parts.ts:24`).
- 중복: 줄을 정렬해 SHA-256 → `parts_imports`(0016). 같은 지문이 있으면 "Import it again anyway"를 체크해야 넣는다(`actions/parts.ts:67~73`).
- 화면: `apps/web/src/components/parts/PartsClient.tsx:15`(Library › Parts의 Import 창).
- 내보내기(반대 방향)는 같은 `io.ts`의 `toBrickLinkXml` · `toCsv`.

## 테스트

### API (vitest)

| 파일 | 수 | 다루는 것 |
| --- | ---: | --- |
| `apps/api/test/import.test.ts` | 10 | 규칙 묶기(고유 태그 · 일반 태그만 · 120일 · 폴더), Instagram mojibake · JSON 읽기 · HTML 안내, provider 계약(2024 형식 · 릴스 · `{ media }` · `media.json` · 사진 압축이 같은 `Candidate` 모양) |
| `apps/api/test/import.int.test.ts` | 2 | 가짜 Instagram 압축 → 수집 → 묶기 → 초안 · 출처 · 알림, 두 번째 가져오기는 중복으로 표시하고 고르지 않음 |
| `apps/api/test/import-safety.int.test.ts` | 7 | 위험한 경로 · 항목 수 초과 거절, 폭탄 · 가짜 사진 건너뜀, 10GB 예산에서 멈춤, 멈췄다 다시 돌아도 중복 0 · 기록을 지워도 중복 기억, 보존 기간 정리, 갤러리 100장 |
| `apps/api/test/import-merge.int.test.ts` | 9 | 기존 프로젝트에 더하기(한 번에 · 자리 부족이면 아무것도 안 더하고 복사본 삭제 · 남의 프로젝트 거절 · `createDrafts` 자리 확인 · Build Log 원래 날짜 순), `saveOrganization` 4개 |
| `apps/api/test/import-ai.int.test.ts` | 5 | classify가 고른 글만 · 계정 지우고 보냄, organize가 만들지 않은 묶음만 바꿈, AI 실패 시 변화 없음, 다른 작업 글을 읽지 않음, `startAi` 조건 |

관련 테스트(같은 날 함께 돌림): `test/ai.test.ts` 9개(decide · honest · scrub · provider 선택 · Gemini 가짜 서버), `test/links.test.ts` 42개(정규화 · 내부망 판정 · safeFetch), `test/links.int.test.ts` 6개(`importLink` · `previewLink` · Welcome 안내), `test/parts.test.ts` 12개(BrickLink XML · Rebrickable CSV 읽기 · 쓰기), `test/jobs-safety.int.test.ts:18`(`import_fetch` 작업으로 lease 넘김 확인).

### E2E (이번에 돌리지 않음)

| 시나리오 | 다루는 것 |
| --- | --- |
| `e2e/scenarios/06-import-parts.mjs` | BrickLink XML 붙여 넣기 → "Added 6 pieces in 2 lines" → 프로젝트 Build this에 6개 → 모자란 부품 XML에서 가진 부품 빠짐 |
| `e2e/scenarios/15-reimport-parts.mjs` | 같은 목록 다시 → "You imported this list before" → "Import it again anyway"로 다시 넣기 |
| `e2e/scenarios/19-import-merge.mjs` | 공개한 프로젝트에 Instagram 압축 더하기: 기간(2023)으로 고르기 → 한 글을 Build Log로 → 합치기 전 요약 → 프로젝트 제목 그대로 · "Originally shared on Instagram" · 원래 날짜 표시 |
| `e2e/scenarios/21-import-ai.mjs` | fake provider: 동의 창 → 레고 아닌 글 고르기 해제 · Unsure는 그대로 → AI 묶음 1개 · 확실하지 않은 글은 Not grouped |
| `e2e/scenarios/20-links-welcome.mjs` | Welcome 안내 Not now, 링크 하나(내부 주소 거절 → 유튜브 → 새 초안) |

## 실행 결과 (2026-12-01)

`p0-partials` 작업 트리, Postgres `:54329`(`DATABASE_URL_TEST`), vitest 4.1.12.

```
cd apps/api && npx vitest run test/import
 Test Files  5 passed (5)
      Tests  33 passed (33)      # 4.42s, 건너뛴 것 없음

npx vitest run test/ai.test.ts test/links.test.ts test/links.int.test.ts
 Test Files  3 passed (3)
      Tests  57 passed (57)

npx vitest run test/parts.test.ts
 Test Files  1 passed (1)
      Tests  12 passed (12)
```

통합 테스트는 `DATABASE_URL_TEST`가 없으면 `describe.skipIf`로 조용히 건너뛴다. 결과에 skipped가 없어야 실제로 돈 것이다.

## 새로 만들기 전에 쓸 것

| 하려는 일 | 이미 있는 것 |
| --- | --- |
| 새 압축 출처(Flickr 내보내기 등) | `providers.ts`에 `ArchiveProvider` 하나 더하고 `PROVIDERS`에 등록. 모으기 · 예산 · 이어 돌기는 `fetchImport`가 한다 |
| 압축 열기 · 안전 한도 | `archive.ts` `openZip` · `ZIP_LIMITS` |
| 사진 저장 · 형식 확인 · 메타데이터 제거 | `run.ts` `stashMedia` (`lib/image` · `lib/strip-meta`) |
| 중복 판단 | `import_seen` + `run.ts` `importedBefore`, 링크는 `links.ts` `normalizeUrl` + `project_sources` 유니크 |
| 원래 출처 · 날짜 | `ImportOrigin`(`media.origin` · `posts.origin`), `project_sources` |
| 기존 프로젝트에 사진 · Build Log 더하기 | `run.ts` `mergeInto` |
| 외부 주소 읽기 | `links.ts` `safeFetch`(SSRF 차단). `fetch`로 직접 읽지 않는다 |
| AI 호출 | `ai/provider.ts` 계약 + `suggest.ts` 다듬기. 새 모델은 provider 하나만 더한다 |
| 작업 큐 | `@lefa/pipeline` `enqueue`, 워커 분기는 `apps/worker/src/imports.ts` |
| 화면 단계 · 상태 이름 | `steps.ts` `importPath` · `STATUS_LABEL` · `SOURCE_LABEL` |
| 부품 목록 형식 | `lib/parts/io.ts` |

## 빈 곳

코드에서 직접 확인한 것만 적는다.

1. **계정을 지워도 올린 압축이 남는다 (06-24).** `apps/api/src/lib/account-delete.ts:33~38`은 `media/imports/<job>`만 지울 목록에 넣고, 올린 압축 `imports/<job>/archive-N.zip`(`routes/import-archive.ts:23`)은 넣지 않는다. 작업 행이 cascade로 지워져서 `sweepImports`(`run.ts:293`)도 다시 찾지 못한다. Instagram 압축에는 DM 등 무관한 데이터가 통째로 들어 있다.
2. **압축 전체를 오래 보관한다 (06-24 · 06-04).** 수집이 끝난 뒤에도 압축은 작업이 끝나고 7일, 끝내지 않으면 30일까지 남는다(`run.ts:292~296`). 프로그램은 게시물 JSON만 읽지만 저장은 압축째 한다.
3. **영상은 메타데이터를 지우지 않는다 (06-05).** `run.ts:33~38`은 MP4 · WebM 바이트를 그대로 저장한다. 위치 정보 제거(`stripImageMetadata`)는 이미지만 한다(`run.ts:29`).
4. **사진 직접 올리기에는 작업 단위 한도가 없다 (06-05 · 06-06).** `addImportFiles`(`actions/imports.ts:45~66`)는 파일당 100MB만 본다. 압축 경로의 후보 2,000개(`run.ts:15`)와 10GB 예산(`archive.ts:14`)이 적용되지 않는다.
5. **provider 계약 밖에 같은 로직이 하나 더 있다 (06-03).** `addImportFiles`가 해시 외부 ID · 폴더 · 글 만들기를 직접 한다(`actions/imports.ts:58~62`). `files` provider(`providers.ts:104~116`)와 같은 일이다. 링크도 `LinkInfo`(`links.ts:12`)라는 별도 모양이라, 계약이 압축에만 해당한다.
6. **"Already imported" 표시가 기록 삭제 뒤 사라진다 (06-11 · 06-10).** 고르기 화면의 중복 표시는 다른 작업의 `import_items`에서만 찾는다(`queries/imports.ts:55~58`). 반면 자동으로 고르기에서 빼는 판단은 `import_seen`을 본다(`run.ts:75~79`). 그래서 기록을 지운 뒤 다시 가져오면 항목이 이유 없이 고르기 해제된 채로 보인다.
7. **같은 링크로 초안을 여러 번 만들 수 있다 (06-11 · 06-22).** `importLink`(`actions/imports.ts:274~283`)는 새 초안을 만들 때 그 주소가 내 다른 프로젝트에 있는지 보지 않는다. 유니크는 프로젝트 안에서만 걸린다(`schema.ts` `project_sources_url_idx`).
8. **외부 계정 연결이 없다 (06-07 · 06-08).** 계정 테이블 · OAuth 코드가 없다. 개요의 "Connected accounts"는 0으로 고정이다(`queries/imports.ts:29`). 화면에는 "Connect your account · Coming soon"이 있다(`studio-import-new.tsx:22`).
9. **Flickr는 안 되는데 카드가 보인다 (06-20).** "Coming soon" 카드로 노출된다(`studio-import.tsx:16`, `studio-import-new.tsx:17`). 기준은 "미지원은 숨김"이다.
10. **Rebrickable 표시가 화면마다 다르다 (06-21 · 06-02).** 개요는 "Coming soon"(`studio-import.tsx:17`)인데 New import에서는 "Link a MOC"로 고를 수 있다(`studio-import-new.tsx:18` · `:24`). 지원하는 것은 링크뿐이다.
11. **AI 번역이 없다 (06-15).** Gemini 지시문은 "do not translate"다(`ai/gemini.ts:7`). 계획의 "선택적 번역"은 구현되지 않았다.
12. **AI 동의 창 문구가 실제와 다를 수 있다 (06-13 · 06-14).** 항상 "Sent to Google Gemini"와 "One photo from each"라고 쓴다(`components/import/AiConsent.tsx:7` · `:17`). 하지만 provider가 `fake`일 수 있고, 묶기는 글이 40개를 넘으면 사진을 보내지 않는다(`ai/gemini.ts:75`).
13. **수집이 끝나도 알림이 없다 (06-09 · 06-19).** 알림은 초안 만들기가 끝날 때만 보낸다(`run.ts:172`). 큰 압축 읽기가 끝나거나(`run.ts:86`) 실패해도(`run.ts:89`) 알림이 없다.
14. **이력 · 업로드 동작에 API 테스트가 없다 (06-19 · 06-05).** `retryImport` · `cancelImport` · `deleteImport` · `clearImportFiles` · `addImportFiles` · `startFetch`와 `routes/import-archive.ts`를 부르는 테스트가 `apps/api/test`에 없다. 업로드 경로는 E2E 19 · 21이 지나가지만, 재시도 · 삭제 · 임시 파일 지우기는 E2E에도 없다. 부품 목록 중복 확인(`parts_imports`)도 E2E 15에만 있다.
15. **업로드가 실패하면 반쯤 쓴 압축이 남는다 (06-24).** `routes/import-archive.ts:28~31`은 실패하면 오류만 돌려주고 파일을 지우지 않는다. 작업이 정리될 때(최대 30일)까지 남는다.
