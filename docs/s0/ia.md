# S0 IA · 서비스 청사진

PRD S0 §3, §6 기준. 구현 위치는 `frontend/app/` (Next.js App Router).

## 전역 헤더
```
LEFA | Explore | Parts | Litor | [Search] | Create | Alerts | Avatar
```
- 좌측 영구 사이드바 없음. 작품별 세부 탭은 작품 페이지 안에만 둔다.
- 360px: Search·Avatar는 아이콘 버튼. Explore·Create는 계속 보인다.
- Marketplace·Build를 전역 메뉴에 추가하지 않는다. Magazine은 `/explore/editorial`.

## URL 맵
| 구역 | URL | S0 상태 |
|---|---|---|
| Home | `/` | 최신 작품 그리드, 검색, 큐레이션 자리 |
| Explore | `/explore`, `/explore/editorial`, `/search` | 피드·카테고리·검색 / 매거진 빈 상태 |
| Creation | `/creations/:slug?tab=gallery\|log\|parts\|instructions\|discussion` | 셸 + '만들어보기'(비활성 이유 표시) + 가격 '미확인' |
| Parts | `/parts`, `/parts/collections` | 자리표시 |
| Litor | `/litor` | 소개 (도구는 별도 데스크톱 앱) |
| Creator | `/create`, `/studio`, `/studio/:id` | 업로드 3단계(콘텐츠→권리→초안), 초안·릴리즈·권리 관리, 내 작품 관련 신고·소명 |
| Workshop | `/workshop` | 저장/준비 중/조립 중/완성/자료함 빈 상태 |
| 계정 | `/login`, `/signup`, `/settings`, `/alerts` | |
| 정책 | `/legal`, `/legal/:doc`, `/legal/report`, `/legal/report/track` | 정책 문서(docs/policies), 신고 접수·추적 |
| 운영 | `/admin` → 운영 대시보드 (`dashboard/`, :5174) | 스태프가 아니면 404 |

## 운영 대시보드 (`dashboard/`)
신고 큐 → 사건 상세(대상·소명·이력·조치) / 권리 검토 / 릴리즈 검토 / 감사 로그.

## 핵심 데이터 흐름 (S0 범위)
```
User ──(creator role)──▶ Creation (draft → active, visibility)
                           ├─ CreationRelease (draft → in_review → published → paused → removed, 불변)
                           ├─ RightsRecord (draft → submitted → approved/needs_info/rejected → revoked)
                           └─ Asset (presign → signed PUT → 검증·정제 → ready)
Anyone ──▶ ModerationCase (open → in_review → temporary_action → awaiting_response → resolved_*)
모든 변경 ──▶ audit_events (append-only)
```
