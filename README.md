# LEFA

창작자가 작품을 공개하고, 누구나 마음에 드는 작품을 발견해 부품을 준비하고 실제로 조립·완성할 수 있는 창작 플랫폼.

현재 단계: **S0 Foundation → S1 Community Core → S2 Buildable MOC → S3 Smart Parts → S4 Build Experience → S5 Creator Commerce(샌드박스 결제) → S6 Partner Kits(테스트 데이터) → S7 Ecosystem(Litor 연동 LEFA 쪽)** (PRD: `LEFA_Stage_PRDs_v1.0/`)

- S0: IA · 스키마 · 권한(RLS) · 파일 보안 · 신고/감사 기반
- S1: 갤러리 · 태그/검색 · 좋아요/저장 · 댓글 · 팔로우/알림 · 제작일지 · Magazine Lite · 추천 큐레이션
- S2: 릴리즈별 설명서(PDF)·모델(LDraw)·BOM · Build Ready 개별 검사 · 3D 뷰어 · CSV · 버전 차이
- S3: 부품 검색·외부 번호 대응 · 비공개 보유 컬렉션(CSV) · 부족 부품 계산 · 준비 마법사 · 판매처 스냅샷 비교 · 릴리즈 고정 구매 계획·체크리스트
- S4: Build Mode(쪽 단위 진도 자동 저장·기기 간 이어 하기) · 메모·북마크 · 문제 신고·창작자 답변·운영 확인 · 새 버전 안내·명시적 옮기기 · 완성 후기 · 조립 Q&A
- S5: 판매자 등록·확인 · 창작자 이용허락 · 유료 설명서 리스팅 심사(DB 판매 조건) · 샌드박스 PG(서명 웹훅·멱등) · 이용권·자료함 · 환불·차지백 · 원장·월 대사·정산
- S6: 제휴 판매사 · 잠긴 생산 BOM(봉투·창작자 대체 승인) · 키트 판매 조건(안전 검토·QC·실물 조립 테스트·권리) · 로트 QC·재고 · 키트 주문·배송·판매사 웹훅 · 누락/파손 접수·재발송 · Build Mode 봉투 안내 · 창작자 로열티
- S7: Litor 연결(범위 제한 토큰, 철회) · 전송 규격 v1.0(해시·부품표 대조, 항상 비공개 초안, 초안 버리기) · 모델 스냅샷·단계 데이터 검증 · 3D 단계 조립 · 구조 경고(한계 표기) · 비공개 제작 기록 → 제작일지 · 창작자 조립 통계(5명 미만 숨김). Litor 데스크톱 쪽 전송은 미구현

## 구조
```
backend/      NestJS(Fastify 어댑터) API (/api/v1) + PostgreSQL 마이그레이션(RLS·상태 전이 트리거) + 통합 테스트 — 구조: docs/backend-nestjs.md
frontend/     Vite + React SPA 웹 (Explore / Creation / Create·Studio / Workshop / Legal)
dashboard/    운영 대시보드 (신고 큐 · 권리 검토 · 릴리즈 검토 · 부품 데이터 · 조립 문제 · 판매 심사 · 결제·정산 · 키트 운영 · 감사 로그)
packages/ui/  임시 디자인 토큰 + 공용 React 컴포넌트 (디자인 시스템 확정 시 교체)
docs/s0~s7/   단계별 구현 결정, UAT 체크리스트 (s0: IA·사용성 테스트 계획 포함)
docs/policies UGC · 신고 · 저작권 · 게시 중단 · 개인정보 · 에스컬레이션 정책 초안
scripts/db.sh 프로젝트 로컬 PostgreSQL (.data/pg, :54329)
```

## 실행
요구사항: Node 22+, pnpm, PostgreSQL 바이너리(`initdb`, `pg_ctl`) — Docker 불필요.

```bash
cp .env.example .env   # LDRAW_DIR에 LDraw 부품 라이브러리 경로 지정 (없으면 3D·부품명 비활성)
pnpm install
pnpm db:setup          # DB 시작 → 마이그레이션 → 부품 카탈로그 → 데모 시드 (비밀번호: lefa-dev-password)
# 처음부터 다시: pnpm db:reset && pnpm db:migrate && pnpm catalog:import && pnpm db:seed

pnpm dev:backend     # http://127.0.0.1:4000
pnpm dev:frontend    # http://localhost:3000
pnpm dev:dashboard   # http://localhost:5174
```

시드 계정: `admin@lefa.local`(admin+moderator), `mod@lefa.local`, `alice@lefa.local`·`bob@lefa.local`(creator), `newbie@lefa.local`(user).

## 테스트
```bash
pnpm test        # backend 통합 테스트(lefa_test DB 초기화 후 실행) + frontend 단위 테스트
pnpm typecheck
```

## 데모 흐름
- **S1**: `/explore` → 태그·창작자 검색 → 작품 갤러리 → 저장·좋아요·댓글 → `/creators/alice` 팔로우 → `/alerts`
- **S2**: `/creations/harbor-tugboat` → '이 작품 만들어보기' → 설명서(PDF) · 3D · 부품표 CSV · Build Ready 항목별 상태
- **S3**: `/creations/harbor-tugboat` → '이 작품 만들어보기' → 4단계 준비(비회원 가능) → `newbie`로 로그인해 '있어요' → 컬렉션 차감 → 계획 저장 → `/workshop/preparing` 체크리스트 · `/parts` 검색 · `/parts/collections` CSV
- **S4**: `newbie` → `/workshop/building` → 항구 예인선 이어 하기(3쪽부터) → 문제 알리기 · 메모 / `alice` → 알림 → 신고 답변 · Studio '조립 문제함' / `/creations/forest-cabin?tab=builds` 완성 후기
- **S5**: `/creations/lighthouse-hill` → 설명서 구매(bob) → 테스트 결제창 → 영수증 → 자료함 → 조립 / `newbie` 주문에서 자동 환불 / `alice` → Studio → 판매 관리 / 대시보드 판매 심사·결제·정산
- **S6**: `/creations/harbor-tugboat` → 한 번에 구매하기 → `/kits/DEMO-TUGBOAT-KIT` → 키트 구매(newbie) → 배송·키트 문제 접수 → 조립 모드 봉투 안내 / 대시보드 키트 운영
- **S7**: `/creations/forest-cabin`(v1.1, Litor에서 보낸 단계 데이터) → 조립 시작 → ‘3D로 조립하기’ / `alice` → 설정 › Litor 연결, Studio › Litor 초안(실패 1건·초안 1건), 숲속 오두막 › 조립 통계·Litor 제작 기록
- **창작자**: `/create` 4단계 → `/studio/<id>` 갤러리·제작일지 → 릴리즈 편집기(모델·설명서·BOM·검사·검토 요청)
- **운영**: 대시보드 신고 큐 · 권리/릴리즈 검토(원자적 발행) · 매거진 · 추천 큐레이션

## S0 성공 데모 (PRD S0 §1)
1. 게스트로 `/` 또는 `/explore` → 공개 작품 목록
2. `alice@lefa.local` 로그인 → `/create`에서 비공개 Draft 생성 (bob으로 그 URL을 열면 404)
3. `admin@lefa.local`로 대시보드 → 권리 검토에서 상태 변경 → 감사 로그 확인
4. 권리 승인 없이 판매 전환 시도 → 서버가 거부 (422)
