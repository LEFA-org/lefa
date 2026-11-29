# LEFA 구현 계획

Litor는 만들고 계산한다(LEGON · LEGIN · LEGIT · Connection Graph · ANALYZE · Revision). LEFA는 그 결과를 웹에서 보여 주고, 조작하게 하고, 그 위에서 이야기하게 한다.

## 결정
1. **렌더러는 플랫폼별, 규칙은 공유.** 웹은 three.js(WebGL2, WebGPU는 후속). LEGON을 옮기지 않는다. Litor가 계산한 리그 · 포즈 · 분석 · 리비전을 패키지로 받는다.
2. **변환은 한 곳.** Litor `litor_pack`이 `.litor` · `.io` · `.ldr` · `.mpd` → LEFA Model Package. 웹 업로드도 워커가 같은 변환기를 돌린다.
3. **댓글 위치 = (리비전, 안정 부품 ID, 부품 로컬 좌표).** 포즈가 바뀌어도, 새 버전이 나와도 핀이 부품을 따라간다. 따라갈 수 없으면 `needs_review`.
4. **웹은 React Router(Vite) + Ultima, API는 Hono** (2026-11 Next.js에서 옮김), Postgres + 작업 큐 워커.
5. **범위는 IA V3.** 커머스 · 키트(S5 · S6)는 `legacy-s7` 태그에 보관.

## LEFA Model Package v1
원본 정의: `litor/crates/litor_pack/src/format.rs`. 밀리미터, +Y 위, 안정 ID는 문자열, 관절 키는 `"a:b"`(작은 ID 먼저).

| 파일 | 내용 |
|---|---|
| `manifest.json` | 버전, 소스 해시, ID 출처(`litor` / `file_order`), 개수, 가능한 기능, 파일 해시 |
| `model.glb` | 부품 하나당 메시, `EXT_mesh_gpu_instancing`, 인스턴스마다 `_INDEX`(→ parts.json) · `_COLOR_0` |
| `parts.json` | 인스턴스(안정 ID · 부품 · 색 · 변환 · 단계) · 부품 · 색 |
| `connections.json` | 결합 간선 |
| `rig.json` · `poses.json` | 세그먼트 · 관절(피벗 · 축 · 제한) · 포즈(관절 키 → 각도, 포즈별 균형) |
| `shots.json` | 카메라 샷 · 가이드 투어 |
| `revision.json` | 이전 버전 대비 추가 · 제거 · 이동 · 색 변경 · 교체 ID |
| `analysis.json` | 무게 · 무게중심 · 균형(여유 mm) · 관절 하중 — 시뮬레이션 추정 |

## 단계
| 단계 | 범위 | 완료 기준 |
|---|---|---|
| **F 기반** | 모노레포 · Next.js + Ultima · 스키마 · 인증 · 스토리지 · 작업 큐 · IA V3 화면(3D 제외) | 게시 · 감상 · 팔로우 · 알림이 끝까지 동작 |
| **P0 3D 소셜 (LEGON)** | `litor_pack` 변환 · 업로드 → 워커 → 리비전 · `packages/viewer`(포스터 먼저, 인스턴싱, ID 피킹, 하이라이트) · Part Inspector · 위치 댓글 · 3D Focus(모바일 바텀시트) · Feedback Manager · 알림 | 1만 부품 데스크톱 60fps / 모바일 30fps, 클릭한 부품이 맞음, 댓글 링크가 같은 부품 · 시점으로 열림 |
| **P1 포즈 (LEGIN)** | 리그 · 포즈 내보내기, 웹 FK, 관절 제한, 포즈 갤러리 · 직접 조작 · 포즈 댓글 · 공유 · 비교 | 포즈를 바꿔도 핀이 부품을 따라감 |
| **P2 쇼케이스 (LEGIT)** | 샷 · 가이드 투어 · 렌더 갤러리 · 프로필 쇼케이스 | 투어 장면과 주석이 연결 |
| **P3 연결 · 물리** | 연결 인스펙터 · 단계 보기 · 포즈별 안정성 · 직접 만든 포즈의 분석(WASM) · 구조 피드백 | 웹 계산 = Litor 계산 (골든 테스트) |
| **P4 Litor 협업** | 연결 토큰 · Publish to LEFA · 댓글을 Litor로 · 재게시 → Build Log · 3D 버전 비교 | 발견 → 포즈 → 댓글 → 수정 → 재게시 → 비교가 끝까지 |

## 진행
- [x] F: 모노레포 · Next.js + Ultima · DB 스키마 · 마이그레이션 · 인증(가입 · 로그인 · 비밀번호 재설정) · 로컬 스토리지 · Postgres 작업 큐 + 워커
- [x] F: IA V3 화면 — Explore(피드 · 갤러리 · 필터) · Search · Post · Project(개요 · 갤러리 · 빌드 로그 · 부품 · 설명서 · 3D) · Creators · Profile · Library · Notifications · Settings
- [x] F: Studio(사이드바) — 대시보드 · 프로젝트 만들기/편집(사진 · 모델 업로드 · 버전 · 공유 권한 · 공개) · 게시물 쓰기/편집 · Feedback Manager
- [x] P0: `litor_pack` 변환기(glb 인스턴싱 · parts · connections · rig · analysis · revision) → 워커 → 리비전 · `packages/viewer`(three.js, BVH 피킹, 하이라이트, 핀 가림 처리) · Part Inspector · 부품 위치 댓글 · 핀 딥링크 · 모바일 바텀시트 · 알림
- [x] P1: 리그 FK(부모 → 자식, 관절 제한 클램프) · 포즈 선택 · 직접 조작(관절 슬라이더) · 포즈를 저장하는 핀 · `?pose=` 공유
- [x] P2: 샷 · 가이드 투어(`?shot=`) · 3D 화면을 표지/사진으로 저장(렌더 갤러리)
- [x] P3: 연결 인스펙터(연결된 부품 강조) · 단계별 설명서(3D, 단계까지만 보이기) · 무게 · 크기 · 균형(포즈별) · 관절 하중
- [x] P4: 개인 토큰 · Litor API(`/api/litor/v1`) · `pnpm lefa publish/feedback` · 새 버전 → 주석 리베이스(`needs_review`) · 버전 비교(추가 · 이동 · 색 변경 강조)

### 남은 것 · 알려진 한계
- **웹에서 직접 만든 포즈의 분석(WASM)** 은 하지 않았다. 균형 · 하중은 Litor가 계산한 값(rest · 저장된 포즈)만 보여 준다. `litor_build`를 WASM으로 빌드할 수 있는지부터 봐야 한다.
- **포스터 먼저 보여 주기 · 성능 목표(1만 부품 60fps)** 는 측정하지 않았다. 샘플(Icarus 2,646개 · 70만 삼각형, 지금은 Voltron 2,317개)은 데스크톱에서 문제없이 돈다.
- 핀 가림 검사는 매 프레임 레이캐스트 — 핀이 수백 개면 느려진다. 그때는 GPU ID 버퍼로 바꾼다.
- Litor 데스크톱 안의 "Publish to LEFA" 버튼과 핀 표시는 아직 — API와 `lefa` 명령까지.
- 메일은 `.storage/outbox.log`에 쓴다(발송 서비스 미연결). 스토리지는 로컬 디스크(S3 호환으로 바꿀 자리만 있음).
- 샘플 모델은 Litor 저장소의 샘플을 그대로 읽는다 — 지금은 LDraw OMR의 Voltron(21311-1, CC BY 2.0)이라 출처만 밝히면 된다
