# S7 UAT · 출시 게이트

> LEFA 쪽 연동 규격 v1.0만 구현했다. **Litor 데스크톱이 아직 이 규격으로 보내지 못하므로**, 테스트와 시드는 Litor 형식을 흉내 낸 요청으로 검증했다. 실제 Litor와 함께 검증하기 전에는 창작자에게 열면 안 된다.

| 게이트 (PRD S7 §10) | 상태 | 근거 |
|---|---|---|
| Litor 연동 연결·중단 모두 지원, 철회 후 신규 전송 금지 | ✅ | `litor.test.ts`의 "is explicit, shown once, scoped…", "after disconnecting, nothing more can be sent". Chrome에서 연결 → 코드 표시 → 끊기 → 같은 토큰 401 |
| 원본이 Private이면 전송 중간에 공개 작품이 생성되지 않음 | ✅ | "a new work arrives as a private draft…": 작품 `draft/private`, 릴리즈 `draft`, 비로그인 404. `publish_requested`를 줘도 공개하지 않음 |
| 모델 해시/BOM 불일치 시 Publish 거절 + 원인 표시 | ✅ | "model hash or BOM mismatches are refused…": 422와 수량 차이 표시, 작품·릴리즈 수 변화 없음. Studio › Litor 초안에 '받지 못함'과 이유 표시 |
| 3D 단계가 없는 작품은 PDF 조립 UX 정상 | ✅ | "no step graph → no 3D steps anywhere", 단계 데이터가 맞지 않으면 PDF로만 조립. Chrome: 예인선 조립 화면에 3D 버튼 없음 |
| 기존 작품과 Litor 작품의 구매·조립 UX가 같은 구조 | ✅ | "the same release then builds exactly like any other": 같은 권리 → 설명서 → 검토 → 공개 → 조립 세션. 시드의 숲속 오두막 v1.1 |
| 통계 화면이 권한 없는 개인의 조립 이력을 노출하지 않음 | ✅ | "only the owner sees analytics, and groups under five are withheld": 다른 창작자 404, 응답에 이용자 id·핸들 없음, 5명 미만 숨김 |
| 실제 Litor와의 종단 검증 | ⬜ | Litor `Sink` 업로더 미구현. 규격 v1.0(`docs/s7/decisions.md`)을 Litor 팀과 확정해야 함 |
| 3D 단계 정확도 (ECO-05 "정확도 검증 필요") | 🟡 | 서버는 단계별 부품을 정확히 대조하고, 뷰어는 객체 수가 맞지 않으면 포기함. 실제 창작자 모델(서브모델, 이동, 제거)로 하는 검증은 미실시 |
| 브라우저 흐름 | ✅ | Chrome: 3D 단계 1→3 (부품이 쌓이고 새 부품 표시), 새로고침 후 단계 위치 유지, 설명서로 전환. 설정 연결·끊기, Litor 초안 목록·상세, 릴리즈 편집 화면 단계 데이터 확인, 비공개 제작 기록, 조립 통계. 360·768·1440px에서 가로 넘침 없음, JS 오류 없음 |

## ECO 요구사항
| ID | 상태 | 비고 |
|---|---|---|
| ECO-01 연결·최소 Publish API | ✅ | 연결 코드 방식, OAuth는 추후 |
| ECO-02 Export Manifest (스키마 버전·해시) | ✅ | v1.0 |
| ECO-03 검수·diff·롤백 (실패 시 구 릴리즈 보존) | ✅ | 롤백 = 초안 버리기 |
| ECO-04 3D Step Viewer (Step Graph 있는 모델만) | ✅ | |
| ECO-05 단계별 부품 강조·서브모델 탐색 | 🟡 | 강조는 구현. 서브모델 탐색, 이동·제거 단계는 다음 규격 버전 |
| ECO-06 구조 경고 (한계 명시) | ✅ | LEFA 경험칙 2종과 Litor 분석 전달, 경고마다 한계 표기 |
| ECO-07 창작자 통계 (익명성) | ✅ | 5명 미만 숨김 |
| ECO-08 / 09 / 10 | LATER | 구현 안 함 |

**완료 기준**("Litor·LEFA 양방향 워크플로가 사용자 통제 아래 작동")은 LEFA 쪽 절반만 충족한다. Litor 쪽 전송과 실제 모델 검증이 남아 있다.
