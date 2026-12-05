# Media Lab 사전 시험 (S2-00, 2026-12-04)

Media Lab의 이미지 · 회전 영상을 **브라우저에서** 만들 수 있는지, 얼마나 걸리고 얼마나 큰지 실제 Chromium으로 잰 기록이다. 결론부터:

- **된다.** GPU가 있는 기기에서 1080×1350 PNG는 0.1초 안팎, 1080×1920 · 5초 · 30fps H.264 MP4는 1초 안팎(실시간의 6배쯤 빠름)이다. 가장 큰 샘플(Voltron, 2,317부품)도 같다.
- **MP4는 WebCodecs(H.264) + mediabunny로 만든다.** 헤드리스 Playwright Chromium에서도 H.264 인코더가 있다(E2E가 MP4 경로를 실제로 돈다).
- **WebM 대체는 두 단계다.** WebCodecs VP9 → WebM이 1순위(MP4보다 조금 느리고 파일은 작다), 그것도 없으면 MediaRecorder. **MediaRecorder는 그리기가 실시간보다 느리면 깨진 파일을 만든다**(아래 소프트웨어 GL: 5초짜리가 0.2 ~ 0.6초로 기록됨). 그래서 앱은 만든 파일의 머리를 브라우저에서 읽어 길이 · 크기 · 코덱을 확인하고, 맞지 않으면 실패로 처리한다(한도에 세지 않음).
- **GPU가 없는 기기(소프트웨어 GL)는 영상이 매우 느리다**: Voltron 5초 MP4에 174초, 720p로 줄여도 136초. 이미지는 1초 안팎이라 괜찮다. 서버에서 헤드리스로 그리면 바로 이 경우다(운영 서버는 GPU 없는 2 vCPU) — **서버 렌더는 하지 않는다**는 결정을 숫자가 받친다.
- 실제 휴대폰은 재지 못했다. 아래 "모바일"은 이 Mac의 GPU · 하드웨어 인코더에 CPU만 4배 느리게 한 흉내다. **출시 게이트의 "모바일 기기 3종에서 MP4 생성 확인"은 남아 있다.**

```
node scripts/media-spike.mjs [--only gpu|mobile|software] [--model car|voltron]
```

- **모델:** 시드의 3D 샘플 두 개를 그 자리에서 litor-pack으로 변환한다 — Sample Car(61부품, 삼각형 20,317개, glb 0.9MB)와 Litor 샘플 Voltron(2,317부품, 파일의 삼각형 936,752개, glb 10.8MB). Voltron이 가장 큰 샘플이다.
- **측정 페이지:** `apps/web/perf/media-harness.ts`를 esbuild로 묶는다. **앱과 같은 코드**(`apps/web/src/lib/media/render.ts` — 배경 · 그림자 · 글자 합성, `video.ts` — WebCodecs · MediaRecorder 경로)와 같은 뷰어(`@lefa/viewer`)를 쓴다. 측정 서버는 사이트와 같은 CSP를 붙인다(로컬 http라 `upgrade-insecure-requests`만 뺌) — CSP에 걸리면 page errors에 찍힌다. **모든 측정에서 page errors 0.**
- **확인:** 만든 파일은 `.perf/media/out/`에 남고, `apps/api/src/lib/media-files.ts`로 머리를 읽어 형식 · 크기 · 코덱 · 프레임 수 · 길이를 확인했다(아래 표의 값이 그 결과).
- **브라우저:** Playwright Chromium 156.0.8078.4.
  - gpu: `--use-angle=metal`, GPU `ANGLE Metal Renderer: Apple M5`, 1440×900 · 배율 2
  - mobile: iPhone 13 흉내(390×664, 배율 3, 터치) + CPU 4배 느리게. GPU · 인코더는 이 Mac 그대로
  - software: `--use-angle=swiftshader` (GPU 없는 기기 · 헤드리스 서버와 같은 소프트웨어 GL)
- **메모리:** 이 스크립트가 띄운 Chromium 프로세스 전체의 RSS를 150ms마다 잰 최고값(GPU 프로세스 포함), JS 힙은 CDP `Performance.getMetrics`.

## 결과

시간은 ms. 영상은 9:16, 한 바퀴 5초 · 30fps(150프레임), "studio light" 배경 + 작품 이름 · 창작자 이름. 이미지 시간은 출력 크기로 그리기 + 합성 + 인코딩(toBlob)까지.

### Voltron (2,317부품, 가장 큰 샘플)

| | gpu | mobile (CPU ×4) | software GL |
| --- | --- | --- | --- |
| 모델 불러오기 (로컬, 네트워크 제외) | 98 | 290 | 877 |
| PNG 4:5 1080×1350 | 55 (1.05MB) | 151 | 837 |
| JPG 4:5 1080×1350 | 48 (0.15MB) | 78 | 1,205 |
| PNG 9:16 1080×1920 | 82 (1.36MB) | 191 | 1,327 |
| **MP4 H.264 1080×1920** | **737** (8.28MB) | **943** (9.15MB) | **173,911** (10.04MB) |
| MP4 H.264 720×1280 ("Try a smaller size") | 553 (5.06MB) | 1,169 (5.56MB) | 135,796 (6.19MB) |
| WebM VP9 (WebCodecs) 1080×1920 | 1,099 (5.61MB) | 1,463 (5.61MB) | 162,354 (6.94MB) |
| WebM MediaRecorder 1080×1920 | 5,037 (3.78MB, 4.97초) | 5,115 (3.78MB) | 93,506 → **0.17초짜리 깨진 파일** |
| 브라우저 RSS 영상 전 → 최고 (MP4 / VP9) | 775 → 794 / 793 → 968MB | 770 → 772 / 707 → 882MB | 2,198 → 2,477 / 1,397 → 1,766MB |
| JS 힙 (MP4 전 → 후) | 12.9 → 10.1MB | 14.1 → 10.1MB | 9.7 → 9.9MB |

### Sample Car (61부품)

| | gpu | mobile (CPU ×4) | software GL |
| --- | --- | --- | --- |
| PNG 4:5 1080×1350 | 61 (0.85MB) | 161 | 901 |
| **MP4 H.264 1080×1920** | **858** (4.27MB) | **868** (4.95MB) | **49,971** (4.99MB) |
| MP4 720×1280 | 550 (2.70MB) | 587 | 22,259 |
| WebM VP9 (WebCodecs) | 956 (2.86MB) | 1,016 | 48,475 |
| WebM MediaRecorder | 5,041 (3.31MB, 4.97초) | 5,060 | 29,458 → **0.64초짜리 깨진 파일** |
| 브라우저 RSS 영상 전 → 최고 (MP4) | 526 → 547MB | 527 → 549MB | 707 → 969MB |

### 파일 머리 (모든 프로필 공통)

- MP4: `ftyp isom`, moov가 mdat 앞(fast start — 받자마자 재생), 영상 트랙 `avc1` 1080×1920 · 150프레임 · 5.0초, H.264 레벨 4.0(1080p) / 3.1(720p). 프로필은 High(100), 모바일 흉내에서는 Baseline(66) — 인코더가 고른다.
- WebM: DocType `webm`, `V_VP9` 1080×1920, 길이 5.0초 (MediaRecorder는 4.97초, 소프트웨어 GL에서는 깨짐).
- PNG: 1080×1350 · 1080×1920, IEND까지 온전. JPG: SOF의 크기 1080×1350.

## 정한 것 (이 숫자를 근거로)

| 항목 | 값 | 이유 |
| --- | --- | --- |
| 그리는 곳 | 브라우저 | 서버(GPU 없는 2 vCPU)는 소프트웨어 GL — 영상 하나에 수 분, 메모리 2GB 이상 |
| 영상 1순위 | WebCodecs H.264 → MP4 (mediabunny, fast start) | 가장 빠르고 모든 앱이 받는다 |
| 영상 2순위 | WebCodecs VP9 → WebM, 그다음 VP8 | 실시간에 묶이지 않는다 |
| 영상 3순위 | MediaRecorder WebM (실시간) | WebCodecs가 아예 없는 브라우저만. 그리기가 느리면 깨지므로 머리를 확인해 실패로 돌린다 |
| 영상 크기 (TBD) | 짧은 변 1080 (9:16 → 1080×1920), "Try a smaller size"는 720 | GPU 기기에서 실시간보다 6배 빠름 |
| fps · 길이 (TBD) | 30fps, 한 바퀴 느리게 8초 · 보통 5초 · 빠르게 3초 | 5초 · 30fps를 쟀다. 8초는 같은 비율로 1.2초 남짓 |
| 이미지 | 1080 폭(16:9는 1920×1080), PNG · JPG | 0.1초 안팎. 투명 배경은 PNG만 |
| 결과 보관 | 서버에 올리지 않음 — 만든 기기의 브라우저(IndexedDB)에 며칠(TBD) | MED-12 라이브러리는 미정 |
| 큰 모델 안내 | 2,000부품 넘으면 "This model is large" | Voltron(2,317)이 GPU에선 문제없지만 GPU 없는 기기에선 수 분 |

숫자는 모두 `apps/api/src/lib/media-config.ts` 한 곳에 TBD 주석과 함께 있다.

## 남은 것 · 모르는 것

- **실제 휴대폰**(iPhone Safari · 중급 Android Chrome · 저가 Android)에서의 MP4 생성 시간 · 메모리 · 발열. Safari의 WebCodecs H.264 인코더는 지원하지만 이 측정은 Chromium뿐이다.
- Firefox: WebCodecs는 있지만 H.264 인코딩 지원은 플랫폼마다 다르다 — 없으면 VP9 WebM으로 간다(코드 경로는 위와 같음, Firefox로 재지는 않았다).
- 백그라운드 탭: 탭이 가려지면 브라우저가 타이머를 늦춘다. 앱은 5초마다 진행을 알리고 60초 넘게 소식이 없으면 "끊김"으로 본다(`staleAfterMs`). 휴대폰은 화면이 꺼지면 멈춘다 — 화면은 "Keep this screen on"으로 알린다.

## 앱에 붙인 방식 (S2-A)

- **번들:** 렌더 코드는 화면이 쓸 때 `import()`로 받는다. `lib/media/render.ts`(합성 · 이미지 · 파일 확인, three)는 미리보기 모델과 함께, `lib/media/video.ts`(mediabunny, 약 240kB)는 회전 영상을 고를 때만. Tools · 소개 · 목록 · 작업 화면의 첫 번들에는 둘 다 없다(소개 그림은 `lib/media/labels.ts`만 쓴다).
- **자원:** 작업마다 화면 밖 뷰어를 새로 만들고, 끝나면 WebGL 문맥을 바로 놓고(`forceContextLoss` + `dispose`) 출력 크기 캔버스를 0으로 줄인다. 끝난 실행은 보는 화면이 없으면 메모리에서 빠진다(파일은 IndexedDB에서 다시 읽는다 — 저장소에 넣지 못했을 때만 탭이 쥐고 있는다). 객체 URL은 쓰고 나서 되돌린다.
- **화면 멈춤:** 영상 프레임 사이에 30ms쯤마다 MessageChannel로 한 번 쉰다(입력 · 진행 표시가 그려지게, 숨은 탭에서도 setTimeout처럼 1초로 늘지 않는다). 입력 크기는 출력 크기(최대 1920px)와 `largeModelParts` 안내로 묶는다.
- **움직임 줄이기:** 미리보기의 시점 이동(Front · Side · Top)은 `prefers-reduced-motion`이면 바로 옮긴다. 회전 미리보기는 누를 때만 돈다.

## 다시 하기 · 대기열 (MED-02)

- **Try again:** 실패 · 끊김 · 취소된 작업은 목록 카드와 작업 화면에서 한 번에 다시 만든다. `retryMedia(jobId)`(`lib/media-jobs.ts retryJob`)가 그 작업의 작품 · 종류 · 비율 · 형식 · 설정을 읽어 `startJob`을 그대로 거친다 — 한도 · 혜택 · "한 번에 하나" · 작품 확인이 다시 걸리고, 두 번 눌러도 계정 잠금 때문에 하나만 시작한다(둘째는 busy). 실패 · 끊김은 여전히 한도에 세지 않는다. "Try a smaller size"는 설정이 달라지므로 보통 시작(`startMedia`)이다.
- **대기열:** 서버는 그대로 한 사람에 하나만 받는다. 다른 것을 만드는 중에 시작하면(busy) "Add to queue"로 브라우저가 최대 3개를 걸어 두고(`lib/media/queue.ts`, 계정 id와 함께 localStorage — 다른 계정이면 버리고, 로그아웃 때 비운다), 이 탭의 렌더가 끝나면(다 됨 · 실패 · 취소, `runner.onRunEnd`) 다음 것을 보통 시작 길로 시작한다. 다른 탭 · 기기가 만드는 중이면 5초마다 다시 묻는다. 시작할 때 `limit`이면 같은 종류의 남은 것을 빼고 알린다(다른 종류는 계속), 작품이 없어졌으면 그것만 뺀다.
- **탭이 열려 있는 동안만:** 그리기가 브라우저에서 일어나므로 대기열도 그 탭(페이지 수명) 안에서만 돈다. 새로 고치거나 탭을 닫았다 열면 걸어 둔 것은 "These were waiting when the tab closed"로 보이고 사람이 "Start the queue"를 눌러야 시작한다 — 다른 기기에서는 보이지 않는다.

## 다른 브랜치와 맞물리는 곳

- **한도 (s2-founding, 합쳐짐):** 한도는 `apps/api/src/lib/media-limits.ts`만 읽는다. `mediaUsage(userId, kind)`가 `lib/entitlements.ts getLimits(userId, kind)`(kind: `media_video_monthly` · `media_image_monthly`)를 부르고, 쓴 양은 같은 파일의 `countMediaJobs()`(`UsageCounter`)가 혜택의 기간 — month면 이번 달(UTC), once면 혜택의 시작 ~ 끝 — 안에 시작한 작업을 센다. 살아 있는 혜택(Founding · Ops가 준 것)이 무료 한도를 대신하고(`source: 'benefit'`), 끝나거나 거두면 무료 한도로 돌아간다. 작업 시작은 계정마다 잠금(`media:<userId>`)을 잡은 트랜잭션 안에서 세므로 동시에 눌러도 한도를 넘지 않는다. Settings › Benefits(FND10)의 "이번 달 n / N"은 `entitlement-usage.ts`의 `USAGE_COUNTERS`에 꽂힌 같은 함수로 센다. 무료 한도와 로그인 없는 샘플 횟수의 숫자는 `founding-config.ts`(`FREE_LIMITS` · `SIGNED_OUT_SAMPLE_TRIES_PER_DAY`, TBD) 한 곳 — `media-config.ts`의 `free` · `sample.triesPerDay`는 그 값을 그대로 가리킨다. 로그인 없는 화면(소개 · 샘플)은 `freeLimits()`로 읽는다.
- **분석 (s3-analytics):** `media_rendered`(파일을 다 만들어 서버가 ready로 받을 때)와 `media_downloaded`(내려받기)는 서버가 `recordEvent`로 남긴다(`lib/media-jobs.ts`의 `finishJob` · `downloaded`). 두 이름은 main의 0042 `analytics_events` kind CHECK와 `CLIENT_KINDS`에 이미 있고, s3-analytics의 0049가 CHECK를 다시 만들 때도 남아 있다. 이 브랜치는 분석 마이그레이션을 더하지 않는다.
- **마이그레이션:** `0048_media_jobs` 하나. 합친 뒤 journal idx 48, 스냅샷 prevId는 0047 (0047 → 0048 → 0049 → 0050으로 이어 다시 만들었다 — `drizzle-kit generate`가 "No schema changes").
