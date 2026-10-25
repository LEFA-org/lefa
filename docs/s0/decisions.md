# S0 구현 결정 기록

PRD는 데이터/URL/API를 "설계 제안"으로 두었다. S0 구현에서 확정하거나 임시로 정한 것들.

## 기술 스택
| 영역 | 선택 | 이유 |
|---|---|---|
| DB | PostgreSQL 18 (로컬 클러스터 `scripts/db.sh`) | RLS·트리거로 권한/상태 규칙을 DB에서 강제. Supabase로 옮겨도 정책 SQL을 그대로 쓸 수 있음 |
| API | Fastify 5 + TypeScript + zod + `pg` (ORM 없음) | 정책이 SQL에 있어 쿼리를 그대로 보이게 둠 |
| Web | Vite + React 19 + React Router 7 SPA (`frontend/`) | 2026-10-24 Next.js 16에서 전환 — 대시보드와 같은 스택. 아래 'Web 전환' 참고 |
| Ops | Vite + React (`dashboard/`) | 내부 도구, SEO 불필요 |
| UI | `packages/ui` 토큰 + 컴포넌트 | Figma `mypj_v2 › product › LEFA_UI` 반영(2026-10-17): 색 7스케일×10, Wanted Sans 타이포 스케일, 간격 `s-*`, 그림자 100~800. 컴포넌트는 시맨틱 토큰만 참조 |

## Web 전환 (Next.js → Vite SPA, 2026-10-24)
- 데이터는 브라우저에서 같은 출처 `/api/v1`로 읽는다(`src/lib/api.ts`의 `useApi`). 개발·preview는 Vite 프록시, 운영은 리버스 프록시가 `/api`를 백엔드로 넘기고 나머지 경로는 `index.html`로 돌려야 한다(SPA fallback).
- 권한 판단은 그대로 API/RLS에 있다. 화면은 응답만 그린다(404면 같은 '찾을 수 없음' 화면).
- 변경 후 다시 읽기: `useRefresh()`가 화면에 떠 있는 모든 `useApi` 조회와 세션을 다시 불러온다(기존 `router.refresh()` 대체).
- 정책 문서(`docs/policies/*.md`)는 빌드 시 번들에 포함된다. 문서를 고치면 다시 빌드해야 반영된다.
- **알려진 한계**: 서버 렌더링이 없어 공개 작품·창작자 페이지의 검색엔진 색인과 링크 미리보기(OG 태그)가 약해진다. SEO가 필요해지면 공개 페이지만 사전 렌더링하거나 메타 태그를 주입하는 경량 서버를 둔다(열린 결정).

## 권한 모델
- 요청마다 트랜잭션을 열고 `SET LOCAL ROLE lefa_app` + `app.user_id`/`app.roles` 설정. `lefa_app`은 NOLOGIN·비소유자 → 모든 테이블 RLS 적용.
- 서비스 경로(소유자 연결)는 세션 조회, 회원가입, 비회원 신고 저장, 실패 감사 로그에만 사용 (Supabase service-role과 같은 역할).
- 숨겨진 객체는 403이 아니라 **404** (비공개 Draft의 존재 자체를 숨김).
- 상태 전이·소유자/스태프 구분·판매 게이트는 **DB 트리거**로 강제 → API 외 경로(운영 SQL, 시드)도 같은 규칙.

## 열린 결정에 대한 임시 기본값 (PRD §12)
| 결정 | S0 임시값 | 바꿀 곳 |
|---|---|---|
| 회원 인증 제공업체 | 자체 이메일+비밀번호(scrypt), DB 세션 쿠키 30일. 자격증명은 `user_credentials`로 분리 | `backend/src/auth/` |
| 파일 크기 제한 | 이미지 10MB, 문서 50MB | `backend/src/config.ts` |
| Creator 신청 조건 | 셀프 신청 (`POST /me/creator`, 감사 로그 기록) | `backend/src/routes/auth.ts` |
| 개인정보 보존 기간 | 미정 (정책 문서에 열린 결정으로 표기) | `docs/policies/privacy.md` |
| 권리 증빙 접근 권한 | 작품 소유자 + moderator/admin, 열람 URL 발급 시 감사 로그 | `0003_rls.sql`, `routes/assets.ts` |
| 국가/언어 | 한국어 UI, 권리 territory는 `GLOBAL` 또는 ISO 국가코드 목록 | — |

## 스키마 보충 (PRD §7 초안 대비)
- `users`: 이메일 대소문자 무시 unique. 비밀번호·세션은 별도 테이블.
- `assets`: `purpose`, `status`(pending_upload/ready/rejected), `reject_reason`, `original_filename` 추가. 권리 증빙은 항상 private (CHECK).
- `creations`: `summary`, `sale_mode`(none/paid), `cover_asset_id`, `published_at` 추가. lifecycle = draft/active/restricted/removed.
- `creation_releases`: `changelog`, `manifest`(S2에서 모델·설명서·BOM 참조) 추가. 제출 후 내용 불변.
- `rights_records`: `created_by`, `ip_holder`, `declaration`, `review_note`, `reviewer_id`, `reviewed_at`. scope는 5개 독립 플래그.
- `moderation_cases`: 접수번호, 우선순위, 에스컬레이션, 신고자(회원/비회원), 추적 코드 해시, 판단 메모, 당사자 소명.
- `audit_events`: `metadata jsonb`. UPDATE/DELETE 금지 트리거.
- `public_profiles` 뷰: 이메일 없이 작성자 정보만 공개.

## 디자인 시스템 반영 메모 (Figma LEFA_UI)
- 색 hex는 Figma 캔버스를 sRGB로 샘플링한 값(프레임 배경 `#EDEDED`로 보정 검증). Figma 변수 export가 가능해지면 대조 필요.
- `lefa-shadow-default` 색 값은 Dev Mode에 노출되지 않아 `rgb(12 9 9 / 0.1)`로 추정.
- Figma에는 다크 모드가 없음 → 다크 시맨틱 매핑은 같은 스케일에서 임의로 구성.
- 버튼 보드(450 variants)의 크기·상태별 세부 수치(패딩, 라운드)는 아직 미대조. 현재는 btn 타이포만 반영 + `tonal` 변형 추가.
- 폰트: `wanted-sans` npm 패키지(OFL-1.1) 가변 폰트를 프론트·대시보드에서 직접 서빙.

## 알려진 한계 (S1 이후)
- JPEG EXIF 제거 시 회전(orientation) 정보도 사라짐 → S1 이미지 파이프라인에서 회전 적용 후 재인코딩.
- PDF 검사는 휴리스틱(능동 콘텐츠 토큰 탐지). 압축 스트림 내부는 못 봄 → ClamAV 등 실제 스캐너 연동 필요. 대신 PDF는 항상 첨부 다운로드 + CSP sandbox로만 제공.
- 서명된 다운로드 URL은 5분짜리 capability. 유출되면 만료 전까지는 누구나 열 수 있음.
- 로컬 디스크 저장소. 운영에서는 S3/R2 presigned URL 드라이버로 교체(`ObjectStore` 인터페이스).
- 레이트 리밋은 프로세스 메모리 기반 → 다중 인스턴스에서는 Redis 저장소 필요.
- 시드 데이터는 서비스 경로로 들어가 감사 로그가 없음.
