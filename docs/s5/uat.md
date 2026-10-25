# S5 UAT · 출시 게이트

> 결제는 샌드박스 기준 검증. 실제 PG·법무 게이트는 아래 ⬜로 남는다 — **실제 유료 판매를 켜면 안 되는 상태**.

| 게이트 (PRD S5 §11) | 상태 | 근거 |
|---|---|---|
| 무허가 제3자 IP나 증빙 없는 리스팅 활성화 불가 | ✅ | `commerce.test.ts` "third-party IP without evidence, missing license or unverified seller cannot go on sale" (DB 트리거, 실패 시 상태 불변) |
| 결제 웹훅 2회 수신 시 이용권/원장 중복 0건 | ✅ | "the same event twice creates one entitlement and one ledger set", 위조 서명 거부 |
| 결제 실패/차지백/환불 시 이용권·정산 동기화 | ✅ | "a failed payment grants nothing…", "unopened within the window → automatic refund…", "after opening the file…", "a chargeback revokes access…" |
| 판매가·정산액·PG 입금 대사 가능 | 🟡 | 샌드박스 이벤트 ↔ 원장 월 대사, 불일치 시 정산 보류 ("settlement reconciles…"). 실제 PG 정산 파일 대사는 계약 후 |
| 권리 기간 만료 후 신규 판매/프로모션 자동 중지 | ✅ | "revoked rights stop sales at once…", "a license period that has run out pauses the listing", 작품 임시 조치 시 중지, 1시간 주기 점검 |
| 이미 판매된 버전 변경 시 자료함 파일 버전 동기화 명확 | ✅ | "v1.1 on sale: v1.0 buyers get the update in their library", 자료함에 버전·출처(구매/업데이트)·새 버전 표시 |
| 고객지원/환불 고지/사업자 표기가 변호사·PG 검토 통과 | ⬜ | 모든 고지는 '검토 전 초안'으로 표시 |
| 브라우저 흐름 | ✅ | Chrome: 비회원 가격·유료 벽, bob 구매(동의 전 결제 버튼 비활성)→샌드박스 결제→영수증→자료함→조립 모드 PDF, newbie 자동 환불, alice 판매 관리(구매자 신원 없음), 대시보드 판매 심사·결제·정산·정산서 생성 |

## COMR 요구사항
| ID | 상태 | 비고 |
|---|---|---|
| COMR-01 상업판매 권리 심사 | ✅ | |
| COMR-02 판매자 계약/이용허락 범위 | ✅ | 조건 버전 기록, 문구는 초안 |
| COMR-03 가격·국가/통화·판매 상태 | ✅ | KR/KRW만 |
| COMR-04 PG 결제·웹훅 검증·멱등성 | 🟡 | 샌드박스 어댑터로 구현·검증, 실제 PG 미연동 |
| COMR-05 이용권·다운로드 권한 | ✅ | 이용권 확인 + 열람 기록 |
| COMR-06 취소·환불·이의제기·CS 기록 | ✅ | 정책은 초안 |
| COMR-07 주문/정산 원장·대사·세금 자료 | 🟡 | 원장·대사·정산 완료. 세금 자료(원천징수·부가세)는 미정 |
| COMR-08 판매 통계·수정 알림 | ✅ | Studio 판매 관리, 자료함 새 버전 표시 |
| COMR-09 침해 신고 시 즉시 판매 중단 | ✅ | |

**S6 진입 조건**(유료 거래의 권리·결제·분쟁을 안전하게 운영)은 실제 PG·법무 검토 후 소규모 실거래 검증이 필요하다.
