# LEFA

LEGO 창작물을 3D로 공유하는 곳 — 부품을 골라 보고, 포즈를 바꿔 보고, 부품 위에 댓글을 단다.
Litor(데스크톱 편집기)가 만들고 계산한 것을 웹에서 감상·토론·협업하는 플랫폼.

계획과 진행: [`docs/plan.md`](docs/plan.md) · 이전 구현(S0–S7, Vite + NestJS)은 태그 `legacy-s7`.

## 구조
```
apps/web/                React Router (Vite, 공개 화면은 SSR) + Ultima — 사이트 · 스튜디오 화면
apps/api/                Hono API — 화면 데이터(/api/load) · 액션(/api/rpc) · 3D 패키지 · 파일 · Litor API
apps/worker/             작업 큐 워커(모델 변환) · 시드 · lefa CLI
packages/db/             Postgres 스키마 (Drizzle) · 마이그레이션
packages/model-package/  LEFA Model Package v1 타입 · 검증기 — Litor litor_pack에서 생성
packages/pipeline/       변환(litor-pack 실행 · 검증 · 저장) · 주석 리베이스 · 작업 큐 · 스토리지
packages/viewer/         three.js 뷰어 — 인스턴싱 · 부품 고르기 · 핀 · 포즈(FK) · 단계 · 색 입히기
scripts/                 db.sh(로컬 Postgres) · e2e · 화면 캡처 · 샘플 표지
docs/policies/           UGC · 신고 · 저작권 · 게시 중단 · 개인정보 정책 초안
```
형제 저장소를 쓴다: `../litor` (패키지 형식 원본, `litor-pack` 변환기), `../../ultima` (디자인 시스템, `file:` 의존).

## 실행
요구사항: Node 22+, pnpm, PostgreSQL 바이너리(`initdb`, `pg_ctl`), Rust, LDraw 부품 라이브러리(`~/ldraw` 또는 `LDRAW_DIR`).
```bash
cp .env.example .env
pnpm install
(cd ../litor && cargo build --release -p litor_pack)   # 변환기 → ../litor/target/release/litor-pack
pnpm db:start && pnpm db:migrate
pnpm dev                 # 웹 http://localhost:3000 + API :3100 + 변환 워커 (웹이 /api · /files를 API로 넘긴다)
pnpm db:seed             # 데모 데이터 (모든 계정 비밀번호 lefa-demo-1: alex · mira · jun · sana · theo · noah · samples @lefa.local)
pnpm seed:covers         # 3D 샘플의 표지를 뷰어 렌더로 (dev 서버가 떠 있을 때)
```
변환기 위치는 `LITOR_PACK_BIN`으로 바꿀 수 있다. 시드 사진은 Wikimedia Commons의 CC BY / BY-SA 사진이고 출처는 `apps/worker/seed/CREDITS.md`와 화면의 표기에 있다. 데모 창작자는 가상의 계정이다.

## 명령
| 명령 | 하는 일 |
|---|---|
| `pnpm typecheck` · `pnpm test` | 전체 타입 검사 · 단위/통합 테스트 (pipeline 테스트는 lefa_test DB · litor-pack · LDraw가 있어야 돈다) |
| `pnpm e2e` | 브라우저로 한 바퀴: 가입 → 좋아요 · 저장 · 댓글 → 3D 핀 → 스튜디오 업로드 · 공개 → 알림. 끝나면 만든 것을 지운다 (`E2E_KEEP=1`이면 남긴다) |
| `pnpm db:generate` · `pnpm db:migrate` | 스키마 → 새 마이그레이션 · 적용 |
| `pnpm model-schema:sync` | Litor `litor_pack` 형식 → JSON Schema → TS 타입 다시 생성 |
| `pnpm worker` | 워커만 실행 |
| `pnpm parts:catalog` | LDraw 라이브러리 → 부품 카탈로그(이름 · BrickLink 번호 · 색). 시드가 처음에 한 번 만든다 |
| `pnpm lefa …` | Litor 연동 CLI — 아래 |

## Litor에서 올리기
Litor는 브라우저 로그인으로 연결한다: Litor가 `/connect/litor?redirect_uri=http://127.0.0.1:<port>/callback&state=…&device=…&code_challenge=…&code_challenge_method=S256`를 열고, 로그인한 사람이 Connect를 누르면 일회용 코드(5분, 한 번)를 들고 Litor로 돌아간다. Litor는 `POST /api/litor/v1/connect/exchange`에 코드와 PKCE `code_verifier`를 보내 토큰("Litor on <device>")으로 바꾼다. `redirect_uri`는 이 컴퓨터 주소(`127.0.0.1` · `localhost` + 포트)만 받는다.

CLI · 스크립트는 Settings → Connections에서 토큰을 만든 뒤:
```bash
export LEFA_URL=http://localhost:3000 LEFA_TOKEN=lefa_…
pnpm lefa me                                                         # 이 토큰이 누구인지
pnpm lefa projects
pnpm lefa new "Moon base"                                            # 새 비공개 초안
pnpm lefa publish model.litor --project <id> --label "Longer legs"   # 새 버전 → 변환 → 현재 버전
pnpm lefa source --project <id> --revision 3                         # 올린 원본 그대로 내려받기
pnpm lefa feedback --project <id> --json                             # 부품(안정 ID)에 고정된 댓글
pnpm lefa reply --project <id> --comment <comment_id> "Fixed in v3"  # 핀 댓글에 답글 (웹과 같은 알림)
pnpm lefa resolve --project <id> --comment <comment_id> [--reopen]   # 해결 · 다시 열기
```
API 전체(계정 · 브라우저 로그인 · 프로젝트 · 공개 · Sync의 base 확인 · 원본 내려받기 · 피드백 · 미디어 · Wanted)는 [`docs/litor-api.md`](docs/litor-api.md). 모두 `/api/litor/v1` 아래, Bearer 토큰 (코드 교환만 빼고).
