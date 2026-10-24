# S1 UAT · 릴리즈 게이트

| 게이트 (PRD S1 §11) | 상태 | 근거 |
|---|---|---|
| A가 3장의 이미지를 다른 순서로 올리고 공개 | ✅ | API 테스트 + Chrome에서 `/create`로 3장 B,C,A 순 업로드·발행, 서버 순서·대표 이미지 일치 확인 |
| B가 제목·태그·창작자 검색으로 찾고 저장·댓글 | ✅ | Chrome 데모(검색→저장→댓글→답글 알림) + 같은 파일 "B finds the work by title, tag and creator", "likes and saves…", "B comments, A replies…" |
| 숨김/삭제된 작품과 사진이 검색·CDN·직접 URL에서 차단 | ✅ | "archived works leave search…", "a moderation hold removes the work and its photos…" (사진 URL 404, 공개 캐시 60초) |
| 모바일 360px에서 커버·CTA가 가려지지 않음 | ✅ | `pnpm check:viewports` 18페이지×3폭 통과, 360px 작품 상세에서 커버·'만들어보기' 화면 안 확인 |
| 게시글·댓글 신고가 운영 큐에서 처리되고 감사 이력 | ✅ | "comment reports are handled in the queue with an audit trail" |
| 비로그인에게 비공개 작품·작성자 개인정보 비노출 | ✅ | `draft-isolation.test.ts`, 프로필/댓글 응답에 이메일 없음 확인 |

## COM 요구사항
| ID | 상태 | 비고 |
|---|---|---|
| COM-01 갤러리 | ✅ | 순서변경·삭제·캡션/대체텍스트, 공개 전 대표 이미지 필수 |
| COM-02 생성·수정·공개·보관 | ✅ | `/publish`, `/archive`, `/unarchive` |
| COM-03 검색 | ✅ | 제목·태그·창작자, 한국어 태그 |
| COM-04 카테고리·필터·정렬 | ✅ | 인기 정렬 없음 |
| COM-05 좋아요/찜 | ✅ | 멱등 |
| COM-06 댓글·삭제·신고 | ✅ | 도배/개인정보 제한 |
| COM-07 팔로우·알림 | ✅ | 인앱, 종류별 설정 |
| COM-08 Build Log | ✅ | |
| COM-09 Magazine Lite | ✅ | 표지 사용 허가 조건 |
| COM-10 UGC 검수·저작권 신고 | ✅ | S0 절차 + 댓글/제작일지 대상 확장 |
