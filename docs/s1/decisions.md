# S1 구현 결정 기록 (Community Core)

## 데이터 (마이그레이션 `0005_community.sql`)
| 테이블/변경 | 메모 |
|---|---|
| `creation_media` | 갤러리. **대표 이미지 = 첫 번째 이미지**(정렬 0). `creations.cover_asset_id`는 트리거가 동기화 |
| `tags`, `creation_tags` | 태그 slug는 소문자 + 유니코드 글자/숫자 유지(한국어 태그 가능), 작품당 10개 |
| `creation_likes`, `saved_creations` | 좋아요(공개 카운트)와 저장(본인만)은 별개. 둘 다 PK로 멱등 |
| `comments` | 1단계 답글만. 상태 `visible / deleted(작성자) / hidden(작품 소유자, 복원 가능) / held(운영 보류) / removed(운영 삭제)` |
| `follows`, `notifications` | 알림은 **인앱만**(푸시 없음). 종류별 끄기: `users.notification_prefs` |
| `build_log_entries` | 날짜별 사진+문장. 릴리즈 참조(`release_id`) 선택 |
| `editorial_articles`, `editorial_creations` | Magazine Lite. 운영자만 작성, 공개 글만 노출 |
| `creations` 추가 | `tagline`, `build_status(wip/completed)`, `featured_at`(운영 큐레이션), lifecycle `archived` |
| 카테고리 | `architecture / mech / vehicle / nature / interior / character / other` (S0 값은 이관) |

## 규칙
- **공개 전 대표 이미지 필수**(COM-01): 초안은 이미지 없이 저장 가능, `draft→active` 전환은 갤러리 1장 이상일 때만(트리거). 공개된 작품의 마지막 이미지는 지울 수 없음.
- **보관(archived)**: 검색·피드·프로필에서 제외, 다른 사람의 직접 URL 접근 404, 소유자는 그대로 봄.
- **인기 정렬 없음**(COM-04): 최신 / 추천(운영자 수동) / 팔로잉만. 좋아요 수는 표시하지만 정렬 기준으로 쓰지 않음.
- **검색**(COM-03): 제목·한 줄 소개·태그·창작자 핸들/이름, `ILIKE`(대소문자 무시, 한/영 공통) + `pg_trgm` 인덱스. 별도 검색 인덱스가 없어서 숨김/삭제가 **즉시** 반영됨.
- **댓글 보호**(COM-06): 분당 5개, 10분 내 같은 내용 중복 금지, 전화번호·이메일 패턴 거절, 본문은 평문으로만 렌더링(HTML 미해석).
- **프로필 링크**: `https://`만, 계정정보 포함 URL 거절, 5개까지. 화면에서는 `rel="nofollow ugc noopener noreferrer"`.
- **매거진 표지**(COM-09): 운영자가 `editorial` 용도로 올린 이미지이거나, **이 글이 소개하는 공개 작품의 갤러리 이미지**만 허용. 본문 Markdown의 원시 HTML은 이스케이프.
- **팔로잉 알림**: 작품이 처음 전체 공개될 때 한 번만.

## 이미지 처리
- 업로드 이미지는 sharp로 **EXIF 회전을 적용한 뒤 메타데이터를 전부 제거**하고 재인코딩(S0의 회전 손실 문제 해결). 원본은 최대 4096px.
- 표시용 WebP 파생본 `thumb(640)`, `large(1600)` 생성. 디코딩 실패 = 거절(`file_corrupt`). 압축 폭탄 방지로 입력 5천만 픽셀 제한.

## 숨김 콘텐츠와 CDN (S1 §7, §11)
- 이미지는 `/api/v1/media/:assetId`로만 제공하고, **이미지를 참조하는 콘텐츠(작품·제작일지·매거진·프로필)의 공개 여부를 매 요청 RLS로 확인**함. 작품이 보관·임시 제한·삭제되면 사진 URL도 즉시 404.
- 게스트에게 보이는 응답만 `Cache-Control: public, max-age=60, must-revalidate`, 그 외는 `private, no-store`. CDN을 붙이면 최대 60초 안에 사라짐.
- 즉시 삭제가 필요한 경우(법적 요청)를 위해 CDN purge 훅은 S1 이후 운영 인프라 선택 시 연결(경로 단위 purge: `/api/v1/media/<assetId>*`).

## 모더레이션 확장
- 신고 대상에 `comment`, `build_log`, `editorial` 추가. 댓글: 임시 조치 → `held`, 삭제 → `removed`, 복원 → `visible`. 제작일지: 삭제 시 항목 제거(이력은 감사 로그).
- 댓글 작성자는 `/studio/cases`에서 자기 댓글에 대한 사건을 보고 소명 가능.

## 열린 결정
- 추천 알고리즘(현재 수동 큐레이션만), 이메일/푸시 알림 채널, 신고 누적 자동 숨김 기준, 태그 동의어/금칙어 관리.
