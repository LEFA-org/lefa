# 설명서 PDF와 모델 버전 (10-06)

설명서 PDF는 **모델의 한 버전(revision)을 위해 만든 것**이다. 프로젝트에 PDF 하나가 아니라 버전마다 하나 — `instruction_pdfs (project_id, revision_id)`.
모델이 없는 프로젝트(사진 + PDF만)의 PDF는 `revision_id = NULL` ("버전 없음").

## 규칙

1. **올릴 때 버전을 고른다.** Studio의 Instructions PDF 칸은 준비된 버전마다 한 줄이다. 고르지 않으면(Litor API의 `revision` 생략 포함) 현재 버전에 붙는다. 같은 버전에 다시 올리면 그 버전의 PDF가 바뀐다.
2. **기본으로 내주는 것은 맞는 버전의 PDF뿐이다.**
   - 프로젝트 페이지가 "보고 있는 버전"(`?v=`, 없으면 현재 버전)의 PDF만 Download 버튼으로 내놓는다.
   - 그 버전의 PDF가 없고 다른 버전의 PDF만 있으면 버튼을 내놓지 않는다. 대신 "PDF made for v1 · the current model is v2"라고 말하고, 사람이 **Open the v1 PDF**를 눌러야 연다.
   - Buildable 판정(04-03)도 현재 버전의 PDF만 센다. 옛 버전의 PDF만으로는 Buildable이 아니다.
3. **내려받기 주소가 한 곳에서 정한다.** `GET /api/projects/:id/instructions?v=<번호|none>&download=1`
   - `v` 없음 → 현재 버전의 PDF. 없으면 **404**와 "There is no instructions PDF for v2 (the current model). PDFs exist for v1 — open one by version." — 다른 버전의 것을 대신 내주지 않는다.
   - `v=N` → N 버전의 PDF (목록에서 사람이 골라 누른 것). `v=none` → 버전 없는 PDF.
   - `/files/media/…`로는 열리지 않는다 (올린 사람만). 방문자에게 PDF 파일 주소를 건네지 않는다.
4. **예전 버전을 쓰던 사람.** LEFA는 팔지 않는다 — 설명서는 라이선스에 따라 무료 내려받기이거나 보기만이다. 그래서 "산 사람의 권리"는 없고, 다음이 정책이다.
   - **모든 버전의 PDF는 버전 목록에 남는다.** 프로젝트 페이지 Instructions 탭의 "PDF versions" 목록에 버전마다 한 줄 (Open) — 예전 모델을 만들던 사람이 자기 버전의 설명서를 계속 쓸 수 있다.
   - **기본은 항상 지금 모델과 맞는다.** 목록에서 고르지 않은 사람에게는 맞지 않는 PDF가 가지 않는다.
   - **만든 사람은 한 버전의 PDF를 내릴 수 있다 (Retire).** 틀린 설명서를 급히 거둘 때 쓴다. 내린 PDF는 목록에도 내려받기에도 없고(404), 바로 적용된다(Publish changes를 기다리지 않는다). Studio에서 Bring back으로 다시 낼 수 있고, 새 PDF를 올려도 다시 나간다.
5. **내려받기 허락은 라이선스를 따른다.** "Download instructions and parts list"가 꺼져 있으면 `download=1`이어도 파일로 받게 하지 않고(`inline`) 브라우저에서 열어 보게만 한다. 만든 사람 본인은 늘 받을 수 있다.
6. **공개 시점은 사진 · 표지와 같다.** 공개된 프로젝트에서 PDF를 올리거나 지우는 것은 Studio에서 고치는 쪽(`media_id`)만 바꾸고, **Publish changes**가 남에게 보이는 쪽(`published_media_id`)으로 옮긴다. Discard changes는 되돌린다. Retire만 바로 적용된다.

## 데이터

| 열 | 뜻 |
|---|---|
| `revision_id` | 이 PDF를 만든 모델 버전 (NULL = 버전 없음) |
| `media_id` | 고치는 쪽 PDF (NULL = 지웠고 아직 공개 전) |
| `published_media_id` | 남에게 보이는 PDF |
| `retired_at` | 만든 사람이 내렸다 |

`projects.instructions_media_id` · `published_instructions_media_id`는 더 쓰지 않는다 (마이그레이션 0037이 옮긴 뒤 남아 있을 뿐, 다음 정리 때 지운다).

## 예전 PDF 옮기기 (마이그레이션 0037)

이미 올라온 PDF는 **올린 때 현재였던 버전**에 붙인다: `media.created_at` 이전에 만들어진 가장 최근 버전(변환 실패 제외). 그런 버전이 없으면(PDF가 첫 버전보다 먼저) 가장 오래된 버전, 버전이 하나도 없으면 버전 없음. 고치는 쪽과 공개본이 서로 다른 PDF면 각자 맞는 버전으로 간다. 테스트(`guide-pdfs.int.test.ts`)가 이 SQL을 그대로 돌려 확인한다.

## 같이 들어간 것 (10-07 · 10-08)

- **오류 신고** (`instruction_reports`): 로그인한 사람이 종류(잘못된 부품 · 빠진 단계 · 틀린 색 · 알아보기 어려움 · 기타) + 버전 + 3D 단계 번호 또는 PDF 쪽 + 글을 남긴다. 만든 사람에게 알림과 Studio › Instruction reports 목록, 운영은 Ops › Reports 아래 "Instruction problems"에서 보기만 한다. 상태는 open → acknowledged → fixed · declined (만든 사람이 바꾸고 말을 남긴다 — declined는 말이 필요하다). 신고한 사람은 프로젝트 페이지에서 상태를 보고 알림도 받는다. 내 프로젝트에는 못 하고, 사람당 하루 10건 · 프로젝트당 3건(rate_hits), 차단 · 비공개 · 숨김이면 못 한다.
- **완성 기록** (`build_records`): "I built this" — 프로젝트마다 한 사람에 하나. 사진(최대 6장) · 후기 · 만든 버전 · 공개/비공개. 사진은 `build_record_media`에만 있어 원작의 사진 · 표지 · 갤러리와 섞이지 않는다. 공개 기록은 "Built by others" 탭에, 비공개는 쓴 사람만 본다. 만든 사람이 "Others may build and show it"을 껐으면 공개로 둘 수 없다. 공개가 되는 첫 순간에 만든 사람에게 알린다. 숨김 · 정지 · 차단은 댓글과 같은 규칙이고, 신고(`kind = build`) → 운영의 숨김 · 복구가 된다.
