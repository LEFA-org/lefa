# S4 UAT · 완료 조건

| 조건 (PRD S4 §10) | 상태 | 근거 |
|---|---|---|
| A가 휴대폰에서 7쪽까지 보고 PC에서 같은 위치부터 시작 | ✅ | `builds-s4.test.ts` "phone reaches page 7 → PC continues", Chrome 390px→1280px 두 브라우저 컨텍스트로 재현, 오래된 기기 충돌 안내 확인 |
| 제작자가 v1.1을 발행해도 A의 v1.0 진행률·설명서 유지 | ✅ | "v1.1 published: v1.0 progress and files stay; notice + explicit upgrade only" (파일 200, 알림, 명시적 업그레이드, 릴리즈 변경 트리거 거부) |
| 문제 신고에 release_id, 페이지, 파일 식별자 누락 없음 | ✅ | "carry release, file and page from the server" + DB NOT NULL |
| 신고 숨김/해결 시 권한과 감사 로그 | ✅ | "creator answers, reporter controls visibility, staff hides — with an event trail and audit" |
| 완성 게시물이 원본 작품에 연결·탐색 가능, 비공개 선택 | ✅ | "a completed build can be reviewed publicly or privately", Builds 탭 |
| PDF 전용 작품에서 3D 단계 버튼 허위 노출 없음 | ✅ | 세션 응답 `stepGraph: null`, Build Mode에 3D 버튼 없음 |
| 종단 시나리오(발견→준비→조립→후기)를 실제 테스트 사용자로 재현 (S5 진입 조건) | ⬜ | 기능은 연결됨(시드: newbie 준비·조립 중, bob 완성 후기). 사용자 테스트 미실시 |

## EXP 요구사항
| ID | 상태 | 비고 |
|---|---|---|
| EXP-01 릴리즈별 세션, 구버전 핀 | ✅ | |
| EXP-02 PDF/이미지 내장 뷰, 폴백 | ✅ | 권리·상태로 못 열면 안전 문구 + 문의 경로 |
| EXP-03 자동 저장·다른 기기 복구 | ✅ | revision 충돌 안내 |
| EXP-04 신고 + 자동 첨부, 처리 상태 | ✅ | 창작자 답변, 운영 확인 요청·숨김 |
| EXP-05 업데이트 안내, 자동 덮어쓰기 금지 | ✅ | |
| EXP-06 북마크·메모, 비공개 | ✅ | |
| EXP-07 완성 후기·사진, 신고/스팸 | ✅ | 연락처 차단, 분당 5회 제한, 운영 조치 |
| EXP-08 QA/FAQ | ✅ | |
| EXP-09 3D playback | LATER | S7 |
| EXP-10 봉투·부품 하이라이트 | LATER | S6 |
