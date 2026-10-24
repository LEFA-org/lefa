# S2 구현 결정 기록 (Buildable MOC)

## 데이터 (마이그레이션 `0006_buildable.sql`)
| 테이블 | 메모 |
|---|---|
| `parts`, `colors` | **LDraw 부품 번호·색 코드** 기준 카탈로그(`pnpm catalog:import`, LDRAW_DIR). 23,576 부품 / 322 색 |
| `model_assets` | 릴리즈당 원본 모델 1개. `parse_state(parsed/failed/unsupported)`, 추출 BOM, 통계, 패킹 파일 키 |
| `instruction_assets` | PDF 또는 순서 있는 이미지. 페이지 수는 업로드 때 pdf.js로 전 페이지를 열어 확인 |
| `part_requirements` | 부품·색·수량·선택 여부. 카탈로그에 없는 ID도 저장하되 **미확인 품번**으로 분리 표시 |
| `readiness_checks` | 6개 항목, **항목마다 고유 상태값**(단일 인증 배지 없음) |
| `release_diffs` | 발행 시점에 이전 공개 버전과의 차이를 저장 |

## 불변성과 원자적 발행
- 모델·설명서·BOM은 **초안 릴리즈에서만** 바뀜. 제출 이후에는 운영자·DB 소유자 연결도 수정 불가(트리거). 바꾸려면 `fromReleaseId`로 새 버전을 만들어 복사본을 고침. 이전 버전 파일·BOM은 그대로 유지.
- `in_review`/`published` 전환 트리거가 같은 트랜잭션에서 필수 조건을 검사: 설명서, BOM, 파일 무결성 통과, (발행 시) **설명서 배포 권리 승인**, 작품 공개 상태. 하나라도 없으면 상태가 바뀌지 않음.

## Build Ready 검사 (S2 §6)
| 항목 | 상태값 | 누가 정하나 |
|---|---|---|
| 파일 무결성 | pass / fail / unknown | 시스템: 저장된 바이트를 다시 해시해 비교 |
| 부품표 일치 | pass / fail / unknown | 시스템: 같은 릴리즈의 모델 추출 BOM과 비교. 모델 없음·분석 실패·.io → unknown |
| 설명서 단계 검증 | pass / fail / unknown | **운영자만**. PDF는 자동 통과 없음(기본 unknown) |
| 실물 조립 | evidenced / unverified | 창작자 사진 제출 = 자기신고(`source=creator`), 운영 확인 시 `reviewed` |
| 배포 권리 | approved / review / blocked | 시스템: 권리 기록의 `instructions_distribution` 범위 |
| 구매 가능성 | checked / stale / unknown | S2에서는 항상 unknown (S3) |
- 재검사(`/validate`)는 시스템 항목만 갱신하고 사람이 정한 판단은 덮어쓰지 않음.

## 파일 형식
- 설명서: PDF(pdf.js로 열리지 않거나 페이지가 손상되면 거절, 실행 콘텐츠 토큰 거절) 또는 이미지.
- 모델: `.ldr/.mpd`는 서버에서 분석(서브모델 재귀, 색 16 상속, 순환/깊이/부품 수 제한). `.io`(BrickLink Studio)는 보관만 하고 `unsupported` — LDraw로 내보내기 안내.
- 3D: 서버가 모델과 필요한 LDraw 라이브러리 파일을 **하나의 packed MPD**로 묶어 저장(three.js LDrawLoader 이름 규칙과 동일). 브라우저는 파일 하나만 받음. 라이브러리 출처 표기: LDraw.org Parts Library, CC BY 4.0.
- 크기 추정: 부품 원점 기준 bbox(LDU × 0.4mm), "추정" 표기. 무게는 부품별 무게 데이터가 없어 산출하지 않음.

## 권리별 분리 (권리 원칙)
- 설명서 PDF 다운로드 = `instructions_distribution`, 3D 모델 보기 = `model_publish`. 별개로 판단.
- 권리가 철회되면 즉시 비소유자의 다운로드/3D가 403, "만들어보기"가 비활성.

## CSV
- 내보내기: `part_id,color_id,quantity,optional,notes,part_name,color_name` (UTF-8 BOM 포함, Excel 호환).
- 가져오기: `part_id,color_id,quantity` 필수. 수량 ≤0, 중복 행은 행 번호와 함께 오류 → 적용 불가. 미리보기 후 적용.
- 같은 버전을 내보냈다 다시 가져오면 차이 없음(테스트로 고정).

## 열린 결정 / 후속
- BrickLink·LEGO Element·Rebrickable ID 매핑과 사용권(S3), `.io` 해석 범위, 파일 처리 한도(현재 모델 30MB / PDF 50MB), 검사 비동기 큐 전환, 단계별 3D(step graph, S7).
