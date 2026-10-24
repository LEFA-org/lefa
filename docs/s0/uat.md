# S0 UAT · 릴리즈 게이트 체크리스트

PRD S0 §11. 상태: ✅ 자동 검증됨 · 🟡 부분/수동 확인 필요 · ⬜ 미실시

| 게이트 | 상태 | 근거 |
|---|---|---|
| 360/768/1440px에서 IA 사용 가능, CTA 유지 | ✅ | `pnpm check:viewports` — 13개 페이지 × 3개 폭, 가로 넘침 0, Explore·Create 노출 (2026-10-17 39/39 통과). 768px 미만에서 Parts·Litor는 푸터 링크로 접근 |
| 창작자 A의 비공개 Draft URL을 B가 열어도 내용·파일 노출 없음 | ✅ | `backend/test/draft-isolation.test.ts` (API 404 + RLS 직접 SQL 검사 + 서명 URL 위변조/만료) |
| `rights_records` 없이 `paid` 판매 상태 전환 불가 | ✅ | `backend/test/rights-sale.test.ts` (기록 없음/미승인/범위 없음/만료/철회 + DB 직접 UPDATE 거부) |
| 미검증 가격이 확정 금액처럼 보이지 않음 | ✅ | `PriceTag`: unknown은 숫자 없이 '미확인', estimated는 '약'+'추정' 배지. API `pricing`은 S0에서 전부 unknown |
| 정책 페이지와 신고 접수/처리 추적이 실제 작동 | ✅ | `/legal/*`, `backend/test/moderation.test.ts` (비회원 추적 코드, 임시 조치→소명→판단→복원/삭제, 이력) |
| 초보자 5명 탐색/만들어보기 흐름 테스트 | ⬜ | `research-plan.md` 진행안만 작성 |

## FND 요구사항
| ID | 상태 | 비고 |
|---|---|---|
| FND-01 공통 UI 컴포넌트 | ✅ | `packages/ui` — 프론트 주요 페이지와 대시보드에서 공용 사용 |
| FND-02 토큰·대비·포커스 | 🟡 | 라이트/다크 토큰, 3px 포커스 링. 대비는 설계값 기준 — 실제 디자인 시스템 교체 후 재측정 |
| FND-03 Auth·세션·서버 RBAC | ✅ | `auth-rbac.test.ts` |
| FND-04 파일 검증·실패 로그 | ✅ | `files.test.ts` |
| FND-05 서명 URL·비공개 저장소·해시 | ✅ | `files.test.ts`, `draft-isolation.test.ts` |
| FND-06 최소 엔터티·FK·인덱스·상태전이 | ✅ | `states.test.ts`, 마이그레이션 0001~0004 |
| FND-07 정책 문서·에스컬레이션 담당 | 🟡 | `docs/policies/*` 초안. 법무 검토와 실제 담당자 지정 필요 |
| FND-08 사용자 인터뷰·IA 테스트 | ⬜ | 미실시 |
