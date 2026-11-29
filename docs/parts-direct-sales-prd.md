# LEFA Parts Commerce V1.0 — 직접판매·주문 후 조달 통합 구현 명세서

> **작성일**: 2026-11-28 · **대상**: `LEFA-org/lefa` (`main`) 및 `LEFA-org/litor` 연동 · **성격**: PRD + IA + Technical Design + Operations Playbook  
> **상태**: 구현 제안 / 승인 전 설계. 이 문서가 실제 코드를 변경하지는 않음. 법률·결제 관련 사항은 실제 계약 조건과 전문가 검토 후 확정.

## 0. Executive Decision — 이번에 확정하는 사업 형태

**LEFA가 구매자에게 직접 부품을 판매한다.** 구매자는 LEFA에서 한 번 결제하고, LEFA는 계약된 부품 공급업체나 적법하게 이용 가능한 공급망에서 주문 후 필요한 부품을 조달한다. 최종 구매자와의 계약·대금 수취·배송 안내·결품·교환·환불 책임은 **LEFA**가 진다.

- **고객 계약 관계**: `구매자 ↔ LEFA (판매자)`.
- **조달 관계**: `LEFA ↔ 공급업체 A/B/C (LEFA가 구매자)`.
- **결제**: 구매자는 LEFA 단일 주문서에서 한 번 결제. 공급업체는 LEFA로부터 별도로 발주·대금 지급받음.
- **배송**: (1) 공급업체 → LEFA 집하·검수 → 고객 합배송 또는 (2) 공급업체의 LEFA 주문 기준 직송(고객에게 분할 배송 고지). 초기 기본은 **LEFA 집하·검수·합배송**.
- **상품의 본질**: LEGO 정품의 **확인 가능한 특정 부품·색상·상태·수량**. 설명서/모델은 별도 디지털 상품 카테고리; 부품 주문에 자동 포함되지 않는다.
- **핵심 목표**: `Project 3D → Parts(BOM) → Build This → Missing Parts → 견적 확정 → LEFA 단일 결제 → 조달·검수·배송 → 보유부품 반영`.
- **제외**: BrickLink/Brick Owl 등의 체크아웃을 복제·우회하는 API, 미허가 판매 데이터 스크래핑, 결제 자동 리다이렉트 결합, 사용자 몰래 대체 부품 발주, 입점 판매자 대금 분할정산.

### 0.1 이전 문서와 충돌하는 결정

현재 `LEFA-org/lefa/docs/commerce-ia.md`는 **통신판매중개자 + 제휴 판매자 정산**을 기본으로 서술한다. **이번 문서는 ‘실물 브릭 판매’에 한해 해당 전제를 대체한다.**

| 항목 | 기존 `commerce-ia.md` | 이 문서에서 최종 채택할 제안 |
|---|---|---|
| 판매자 | 외부 입점 부품 판매점 | **LEFA** |
| 결제 금액 | PG가 다수 판매자에게 분할정산 | **LEFA 단일 매출**; LEFA가 공급업체에 매입대금 지불 |
| 재고 | 판매자 Offer + Hold | LEFA 가용재고 + 계약 공급처의 확정 수량·납기 |
| 주문 | 고객 Order → seller SubOrders | **고객 Order → 내부 ProcurementOrders** |
| 교환·환불 | 입점 판매자/플랫폼 분쟁 중재 | **LEFA가 접수·처리·책임** |
| 공급 불가 | 판매자별 자동 환불 | LEFA가 재조달 / 승인된 대체 / 해당 주문 취소·환불 |
| 배송 | 판매점별 배송 중심 | 초기 LEFA 집하·합배송; 직송은 계약 후 확장 |

**주의**: 디지털 설명서의 판매 방식(창작자와의 판매계약·라이선스·수익 분배)은 별도 결정이 필요. 이 문서의 직접판매 모델을 디지털 설명서까지 자동으로 확대하지 않는다.

## 1. 코드 베이스라인 — 이미 있는 것과 새로 만들 것

2026-11-28 `main`에서 검토한 코드 기준. **코드 존재 ≠ E2E/상용 배포 검증 완료**.

### 1.1 재사용할 구현

| 코드 | 현 기능 | 직접판매에서 재사용 |
|---|---|---|
| `packages/db/src/schema.ts` | `inventoryItems`, `wantedLists`, `wantedLines`, `projects`, `revisions` | 내 부품 / Wanted / 원본 Project 연관 |
| `apps/api/src/lib/queries/project.ts` | `bom(revisionId)` | 프로젝트 BOM 기준 수량 |
| `apps/api/src/lib/parts/compare.ts` | 필요량 vs 보유량, `needsCheck` 제외 | 부족 부품 산정 |
| `apps/web/src/components/parts/BuildThis.tsx` | 'Build this', Wanted 생성, XML | **Get parts / Buy missing parts** CTA 추가 |
| `apps/api/src/actions/parts.ts` | BrickLink XML / Rebrickable CSV 가져오기, 보유 부품, Wanted | 유저의 BOM 준비·매핑 검토 |
| `apps/web/src/routes/wanted.tsx` | Wanted 목록·수량·내보내기 | **견적받기** 진입점 |
| `apps/api/src/lib/parts/catalog.ts` | LDraw 부품 번호 및 매핑 | 공급업체 SKU→정규 PartKey 매핑 |
| `packages/pipeline` + Worker | 변환 및 작업 큐 | 별도 조달 작업 프로세스로 확장(업무 큐는 분리) |
| React Router (Vite) + Hono API + Drizzle + Postgres | 인증·UI·DB | Quote / Order / Checkout / Admin/Operations |

**현재 구현 범위**: 부품 정보·보유 부품·Wanted List의 **M0는 진행/구현**, 실제 판매처 제안·견적 확정·LEFA 결제·매입·배송·환불은 **새 구현**.

### 1.2 Litor 역할

Litor는 Model Graph, Steps, 부품 BOM과 편집을 책임지며 **결제 기능을 만들지 않는다**. LEFA는 공개 ModelVersion의 BOM을 기준으로 구매 가능 수량을 계산한다. Litor는 `Open in LEFA / Buy missing parts` 외부 링크만 허용.

## 2. 제품 원칙 및 불변식

1. **한 번 결제, 한 개의 고객 주문번호**. 실제 조달은 여러 `ProcurementOrder`로 분할할 수 있다.
2. **LEFA가 판매자**. 판매 약관, 표시 가격, 배송, CS, 환불 책임을 숨기거나 공급업체로 전가하지 않는다.
3. **판매 가능한 수량만 즉시 결제**. 입고·가격 확정이 불가능하면 `Request Quote`로 분기해 결제 전에 확인한다.
4. **결제 완료 금액은 고객 동의 없이 증액 불가**. 공급가 상승은 LEFA 부담으로 조달하거나 고객에게 무추가금 취소·환불 선택권을 제공한다.
5. **모델 버전·BOM 스냅샷 고정**. 결제 후 창작자의 모델 업데이트로 주문 품목이 바뀌지 않는다.
6. **동일 부품 ID와 색상·상태의 엄격한 식별**. 가족번호/유사 부품은 자동 대체하지 않는다.
7. **검증되지 않은 재고·가격을 확정 판매처럼 표시 금지**. 조회 시점, 유효기간, 입고 예상, 직송 여부를 고지한다.
8. **취소·환불·결제 웹훅은 멱등 처리**. 외부 네트워크 실패도 한 번만 승인·환불·발주되도록 설계한다.
9. **고객 개인정보 최소 공유**. 집하형은 공급처에 주소가 필요 없고, 직송형만 계약·처리 목적에 필요한 최소 정보 제공.
10. **금액은 KRW 정수**로 관리. 원가·VAT·배송·PG 수수료를 개별 금액으로 감사 추적.
11. **사용자가 보유한 부품과 '구매했지만 아직 받지 못한 부품'을 구분**. 발주·결제 시 `My Parts`에 먼저 더하지 않는다.
12. **불완전한 주문을 조용히 배송 완료 처리하지 않는다**. 누락·대체·분할배송은 주문 상세에서 명시.

## 3. 고객 경험과 IA

### 3.1 사이트맵 추가

```text
LEFA
├─ Explore / Feed / Gallery / Creators   (기존)
├─ Project Detail
│  ├─ 3D Model / Discussion             (기존)
│  └─ Parts
│     ├─ BOM                             (기존)
│     ├─ Build This                      (기존)
│     ├─ Missing / Needs Check           (기존)
│     └─ [Get Parts from LEFA]           (신규)
├─ Library
│  ├─ My Parts                           (기존)
│  ├─ Wanted Lists                       (기존)
│  └─ Purchases / Orders                 (신규)
├─ Get Parts /get-parts/[wantedListId]   (신규)
│  ├─ Identity Review
│  ├─ Sourcing Plan
│  ├─ Estimated Quote / Quote Request
│  └─ Confirmed Quote
├─ Checkout /checkout/[quoteId]          (신규)
│  ├─ Contact / Shipping Address
│  ├─ Product / Price / Delivery Terms
│  └─ Payment
├─ Orders /orders                        (신규)
│  └─ Order Detail /orders/[orderId]
│     ├─ Procurement Status
│     ├─ Packing / Shipping / Tracking
│     ├─ Cancel / Return / Refund
│     └─ Add Delivered Parts to My Parts
└─ Ops (role=staff, 신규)
   ├─ Quotes / Exceptions
   ├─ Suppliers / Price Feeds
   ├─ Purchase Orders
   ├─ Inbound / Quality Control
   ├─ Packing / Shipments
   ├─ CS / Returns / Refunds
   └─ Finance / Reconciliation / Audit
```

**메인 내비게이션은 복잡하게 만들지 않는다.** Project Parts와 Library Wanted에서 진입시키고, 회원 메뉴에 Orders 한 곳만 추가. 내부 Ops는 일반 사용자에게 노출하지 않는다.

### 3.2 화면 정의 (Figma ID)

| ID | 화면 | 필요한 내용 | 주요 상태 |
|---|---|---|---|
| DC01 | Project Parts CTA | Need / Have / Missing, 오류 매핑, Get parts | Empty / Ready / Needs review |
| DC02 | Identity Review | 품번·색상·새것/중고·호환 여부, 사용자 확인 | All matched / Blocked |
| DC03 | Purchase Plan | 공급 확정수량, 미공급 수량, 방식, 예상 배송일, 비용 | Available / Partial / Quote needed |
| DC04 | Quote | 부품값, 공급·집하 비용, 배송비, 세금 포함 총액, 유효시간 | Draft / Firm / Expired / Changed |
| DC05 | Checkout | 판매자 LEFA, 주소, 분할배송, 반품정책, 결제 | Ready / Paying / Verification failed |
| DC06 | Order Success | 단일 주문번호, 결제 금액, 예상 일정, 조달 시작 | Confirmed |
| DC07 | Order Detail | 조달·검수·배송 단계 타임라인, 변경·취소·환불 | Procuring / QC / Shipping / Partial / Issue |
| DC08 | Refund/Return | 사유, 대상 수량, 환급 예정, 신청 내역 | Requested / Review / Completed |
| DC09 | Orders List | 최근 주문, 상태, 상세 링크 | Empty / Processing / Completed |
| OPS01 | Supplier Console | 공급업체·연락처·매입 조건·자료 최종 확인 | Verified / Stale / Suspended |
| OPS02 | Quote Review | 미확정 부품, 대체 후보, 원가·마진, 납기 확정 | Pending / Approved / Rejected |
| OPS03 | Procurement Board | 공급처별 발주, 입금, 수락, ETA, 결품 | Draft / Ordered / Confirmed / Failed |
| OPS04 | Receiving & QC | 검수 수량, 디자인·색·상태, 오배송, 소분 | Pending / Matched / Short |
| OPS05 | Fulfillment | 주문별 조립된 구성품, 박스·라벨·송장 | Packing / Shipped / Delivered |
| OPS06 | Finance & CS | 결제 승인, 조달 원가, 환불, PG 정산 | Matched / Alert |

### 3.3 고객 플로우

```mermaid
flowchart TD
 A[Project / Wanted List] --> B[Missing Parts + 매핑검토]
 B --> C{확실한 공급과 가격?}
 C -- 예 --> D[확정 견적 생성]
 C -- 아니오 --> E[견적 요청 / 운영자·공급처 확인]
 E --> D
 D --> F[Checkout: LEFA 1회 결제]
 F --> G[주문 승인 · 공급처별 발주]
 G --> H[입고 / 검수 / 소분]
 H --> I[LEFA 합배송 또는 고지된 직송]
 I --> J[배송 완료 · 수령 확인]
 J --> K[My Parts 반영 제안]
 G --> L{조달 실패}
 L -- 대체 승인/재조달 --> G
 L -- 불가능 --> M[취소·환불·고객 고지]
```

### 3.4 사용자에게 반드시 보여줄 고지

- **판매자 LEFA**의 상호·연락처·사업자/통신판매 관련 표시 정보(적용되는 법령에 따라).
- 제품 정품 여부, 부품 상태, 정확한 품번/색상/수량, 새것/중고, 대체 불허 기본값.
- 배송 방식: 합배송 1박스 / 분할배송 가능, 각 출고의 예상 시점.
- 표시된 가격이 **견적**인지 **결제 가능한 확정 가격**인지.
- 주문 후 조달 상품이라는 사실, 결품·지연 대응과 일반 청약철회 등 소비자 권리.
- 배송·반품 비용 부담 기준 및 취소 신청 경로.
- 초기에는 **전체 구매 가능 수량이 확인되지 않으면 부분 판매 여부를 구매자가 명시적으로 선택**하게 한다.

## 4. 공급망과 데이터 취득 정책

### 4.1 공급처 티어

| Tier | 공급 경로 | 활용 | 출시 판단 |
|---|---|---|---|
| S0 | LEFA 보유 재고 | 즉시 할당 가능한 품목 | 가장 확실 |
| S1 | 국내 계약 부품 판매점·도매업체 | CSV/ERP/API·수동 확약, 세금계산/영수증 | **MVP 우선** |
| S2 | 해외 **직접 계약** 도매 공급업체 | 공급가, 환율, 운송·통관 비용 확정 | 계약/통관 체계 갖춘 뒤 |
| S3 | 일반 마켓플레이스에서 적법한 사입 | 비자동·비핵심 예외 조달만 | 이용약관·상업 이용 경로 검토 후 제한 |

**BrickLink 주의**: 해당 API 약관은 사이트의 체크아웃 복제·우회를 제한한다. BrickLink의 가격·재고·주문 API를 이용해 LEFA 결제를 사실상 BrickLink 결제 대체로 운영하지 않는다. 일반 구매자로 구매해 재판매하는 경우에도 서비스 약관·구매 한도·상업적 이용·공급 안정성 확인이 선행되어야 한다. **MVP 공급 원천은 공급계약된 판매자**로 제한한다.

### 4.2 공급업체 계약 체크리스트

- 부품·색상 ID, 상태/정품성, 판매 가능 수량, 매입가격·유효기간, 오류 수정 책임.
- 주문 수락 SLA, 품절·오배송·지연 처리, 발주 취소·반품, 공급가 변동 규칙.
- 직접배송 여부와 개인정보 처리위탁/제3자 제공 구조 확인, 배송 주체 표시.
- 국내 세금계산·영수증·매입 증빙, 해외 수입·관세·부가세·통관 명의.
- 자료 API/CSV 사용 허락 범위, 갱신주기, 데이터 캐시·재배포 제한.
- 품질·가품 신고·불량/미개봉 상태의 판정 기준.

### 4.3 Offer (공급 제안) 신뢰도

`Offer = supplier + supplierSku + canonicalPart + canonicalColor + condition + qtyAvailable + unitCostKRW + leadTime + checkedAt + certainty`.

- `confirmed`: 계약 공급처가 금액·수량·납기를 확정했고 유효기간 내.
- `stale`: 마지막 확인이 오래되었거나 수량·단가 보장 없음. **결제에 사용 금지**.
- `manual_review`: 사람이 확인해야 하는 번호·대체·특수품. **견적 요청으로 우회**.
- `unavailable`: 공급 불가. 결제에서 제외.

**중요**: 공급처가 사전 Hold API를 제공하지 않을 수 있다. 그때는 `Quote Review → 운영자 실제 수량 확인 → 고객 견적 확정`으로 넘어간다. 가짜 15분 재고 Hold를 UI에 표시하지 않는다.

## 5. 부품 식별 및 견적 산정

### 5.1 정규 PartKey

```ts
// 예시 타입: 기존 DB의 LDraw 부품/색 정보를 사용
export type PartKey = {
  ldrawPart: string;   // 소문자 정규화, .dat 제거
  ldrawColor: number;
  condition: 'new' | 'used';
  authenticity: 'lego_original' | 'compatible';
};
```

- `PartIdentity`와 `SupplierSkuMap`: 공급업체 SKU↔LDraw part/color 명시적 매핑. 원본 ID와 신뢰도도 저장.
- 변형(`3023b`와 `3023`)은 유사품으로 제안만 가능. 자동 동일상품 판정 금지.
- 인쇄 부품, 수지/재질 차이, 클립/힌지 세대, 색상 퇴색, 중고 상태, 희귀 파트는 전용 검토 규칙.
- `needsCheck`가 하나라도 있으면 해당 줄은 **자동 결제 불허**.
- 기본 판매 정책은 **LEGO 정품만**. 호환 부품 판매를 확장한다면 명확한 개별 선택과 표시·공급망 분리 필요.

### 5.2 BOM 스냅샷

`Order`는 `(projectId, immutableRevisionId, wantedListId, partsSnapshotHash)`를 참조한다. 실제 주문의 법적 계약 품목은 `order_lines`에 품번/색/상태/수량/확정 단가로 고정 저장하고 **이후 업데이트 불가**.

### 5.3 원가·견적 공식 (KRW 정수)

```text
매입원가 = Σ(공급처별 확정수량 × 매입단가)
내부조달비 = 공급처→LEFA 배송 + 검수/포장 + 해외조달비(해당 시)
판매원가 = 매입원가 + 내부조달비 + 고객배송비 + 예상PG수수료 + 반품·결품 리스크 비용
결제금액 = 부품별 확정판매가의 합계 + 고객부담 배송비 − 할인
예상이익 = 결제금액 − 매입원가 − 내부조달비 − 고객배송비부담분 − PG수수료 − 기타 비용
```

> VAT 포함·별도 표시, 판매 가격 산정은 사업자 세무 체계에 따라 확정. **단순 원가 × 마진으로 가격을 만들어도 비용 항목은 원장에 나누어 기록**.

예시(가상): 공급처 A 18,000원 + 공급처 B 12,000원 + 내부 배송/검수 5,000원 + 고객배송 3,000원 + 결품·PG 등 완충 2,000원 = 원가성 비용 40,000원. 판매가 45,000원이면 세금·추가비용을 고려하기 전 차익은 5,000원. **실제 가격·수수료가 아님**.

### 5.4 구매 조합 최적화

**목표**는 공급원 수와 배송·검수비까지 포함한 전체 매입비용 최소화. 모든 수량을 공급할 수 있는 배분만 허용.

변수 `x[s,p]`: 공급처 `s`에서 부품 `p`를 구매할 수량, `y[s]`: 공급처 사용 여부.

```text
min Σ_s,p cost[s,p] * x[s,p] + Σ_s (supplierShipping[s] + handling[s]) * y[s]
s.t. Σ_s x[s,p] = need[p]                 (모든 필요한 부품)
     0 <= x[s,p] <= available[s,p] * y[s] (확정 재고 이내)
     supplier minimum order / delivery restrictions / lead time constraints
```

- P0: 공급업체 2~3곳 대상으로 우선순위·재고를 고려하는 Greedy + 조합 탐색. 항상 금액/품번/재고 검증.
- P1: OR-Tools/MILP 또는 검증된 solver로 최적화. **최적해 여부는 엔진·제약식·데이터 품질로 검증**.
- 납기 우선/판매처 수 최소화는 별도 옵션. 차액·예상 배송일까지 고객에게 보여준다.
- **부족한 SKU가 단 하나라도 남으면 '모든 부품 구매 가능'으로 표시하지 않는다.**

### 5.5 견적 방식 두 개

| 경우 | 고객 경험 | 결제 허용 조건 |
|---|---|---|
| `INSTANT_FIRM` | '이 금액으로 주문' | 매입/수량/판매가격 및 출고 기한 확정; 공급 리스크는 LEFA가 부담 가능한 수준 |
| `MANUAL_FIRM` | '견적 요청' → 운영 확정 → '결제하기' | 공급업체 수락/검토를 완료하고 확정 견적 발행 |

초기 MVP는 **MANUAL_FIRM을 기본값**으로 사용. 실시간 재고 예약이 없는 판매처 데이터만으로 즉시 결제창을 열지 않는다. 견적 유효기간은 예컨대 30분~24시간으로 운영 설정, 계약된 재고 확약 시간에 맞춰야 한다.

## 6. 상태 모델 — 결제와 조달을 혼동하지 말 것

### 6.1 Quote

`draft → reviewing → firm → accepted → converted`  
예외: `expired`, `rejected`, `requote_required`.

`firm`은 품목·수량·결제 총액·배송 정책·공급 확약이 확정된 상태. 견적 수정 시 기존 quote를 수정하지 않고 새 `quoteVersion` 생성.

### 6.2 Customer Order

```text
awaiting_payment
    ↓ (PG 서버 승인 검증)
paid
    ↓
procuring → receiving → qc → packing → shipped → delivered → completed
    ↘ procurement_exception ↙

별도 취소/환불 라이프사이클:
  cancel_requested → cancellation_review → cancelled / denied_with_reason
  refund_pending → partially_refunded / refunded / refund_failed_retry
```

- 결제 승인 직후 `paid`, 발주 지시까지 `procuring`.
- 일부 공급이 누락되면 조달 예외를 별도 기록. **보류 상태를 완료로 치지 않는다**.
- 분할배송은 `shipments`별 독립 상태. 주문 상태는 모든 주문라인을 종합한 파생 상태.
- 고객이 요청한 취소·반품의 수락 여부는 법령과 계약·진행 상황에 따라 검토. 임의로 '발주 후 환불 불가'처럼 일괄 차단하지 않는다.

### 6.3 Procurement Order (내부 매입)

`draft → placed → acknowledged → in_transit → received → inspected → closed`  
예외: `rejected`, `partially_received`, `cancelled`, `supplier_dispute`.

- 고객의 `paid`와 공급업체의 `acknowledged`는 **서로 다른 사건**.
- 공급업체가 발주를 거절하면 `procurement_exception` 알림, 재배분/대체/취소 분기.
- 공급업체에 송금/카드 결제 등 실제 매입대금 지급은 고객 결제와 독립적으로 기록.

### 6.4 금액·수량 불변식

```text
sum(order_line.customer_total) + order_shipping - discount = order.total
sum(successful payment captures) - sum(successful refunds) = order.paid_net
sum(allocations per order_line) <= order_line.qty
sum(accepted receiving qty) <= procurement_line.ordered_qty
sum(shipped qty + cancelled qty) <= order_line.qty
```

이벤트 기록은 **append-only**, 주문 상세 표시는 그 기록에서 재구성할 수 있어야 한다.

## 7. 데이터 모델 — Drizzle/PostgreSQL 설계안

### 7.1 신규 테이블

| 테이블 | 주요 필드 | 불변식/인덱스 |
|---|---|---|
| `part_identities` | id, ldrawPart, variant, legalDisplayName | 원본 식별 기준 |
| `supplier_part_maps` | supplierId, supplierSku, part, color, condition, authenticity, confidence, verifiedAt | `supplier+sku` unique |
| `suppliers` | id, legalName, type, status, paymentTerms, contact, fulfillmentMode, leadTime | 활성화·거래조건 검증 |
| `supplier_offers` | supplierId, supplierSku, availableQty, costKrw, validity, updatedAt, certainty | stale 불허 |
| `purchase_quotes` | id, userId, wantedListId, revisionId, version, status, totalKrw, expiresAt, currency | 상태별 불변 가격 |
| `quote_lines` | quoteId, part, color, condition, authenticity, qty, sellUnitKrw, sourceHint, matchStatus | 완전 매핑 필요 |
| `quote_allocations` | quoteLineId, supplierOfferId, qty, supplierCostKrw, supplierLeadDays | 공급 근거 확정 |
| `customer_orders` | id, buyerId, quoteId, orderNo, state, totalKrw, paidAt, buyerPolicyVersion | 주문 생성 시 스냅샷 |
| `order_lines` | orderId, part, color, condition, authenticity, qty, unitSellKrw, fulfillmentStatus | 계약 품목 수정 금지 |
| `payment_attempts` | id, orderId, provider, providerKey, amountKrw, state, idempotencyKey | unique(orderId, attempt) |
| `payment_events` | providerEventId, orderId, kind, payloadHash, occurredAt, processedAt | unique(providerEventId) |
| `procurement_orders` | id, customerOrderId, supplierId, supplierOrderRef, status, costKrw | 외부 발주 멱등키 |
| `procurement_lines` | procurementOrderId, orderLineId, qty, costKrw, state | 배분 수량 일치 |
| `receiving_batches` / `receiving_lines` | supplierOrderId, qcStatus, receivedQty, defectQty, pictures | 부품별 검수·추적 |
| `shipments` / `shipment_lines` | orderId, carrier, trackingNo, status, dispatchAt, deliveryAt, qty | 분할 배송 지원 |
| `returns` / `return_lines` | orderId, reason, eligibility, receivedAt, qcState | 처리 근거 |
| `refunds` / `refund_lines` | orderId, providerRefundId, amount, state, reason, idempotencyKey | 중복 환불 방지 |
| `order_events` | orderId, eventType, actor, oldState, newState, metadata, occurredAt | append-only |
| `inventory_reservations` | supplier/LEFA stock ref, qty, expiresAt, status | 실제 Hold와 내부 예약 구별 |
| `inventory_movements` | part/color, type(receive/reserve/release/ship/return), qty, reference | 수량 감사 가능 |
| `shipping_addresses` | orderId, encrypted recipient/address/phone, consent/version | 최소 보존·접근제어 |
| `support_cases` | orderId, ticketType, status, dueAt, assignedTo | CS SLA |

**구현 단순화**: 초기에는 `part_identities`와 `supplier_offers` 등을 하나의 migration 안에 만들되, 서비스 레이어는 `quote / payment / procurement / fulfillment / support`로 분리. `order_events`는 나중에 추가하지 말고 처음부터 둔다.

### 7.2 기존 테이블과 연결

- `wanted_lists.id` → `purchase_quotes.wanted_list_id`.
- `revisions.id` → `purchase_quotes.revision_id` (특정 버전만 구매).
- `inventory_items`는 **고객 보유 재고**로만 사용. `supplier_offers`와 통합하지 않는다.
- 배송 완료 후 `Add to My Parts` 명시적 버튼 또는 사전 동의한 자동 추가를 통해, 주문라인과 연결된 멱등 이벤트로 보유 수량 반영. **기존 `receiveWanted()`의 전체 수량 한 번에 반영 로직을 주문 수령과 그대로 연결하면 부분배송 시 중복·과집계 위험**.
- 새로 생긴 `order_lines`는 구매 당시 BOM을 저장하므로 이후 창작자가 모델을 수정해도 변하지 않음.

### 7.3 마이그레이션 순서

1. 현행 `0005_parts.sql` 이후 `0006_suppliers_quotes.sql` — 공급자/가격/견적.
2. `0007_customer_orders_payments.sql` — 주문·결제·이벤트·주소.
3. `0008_procurement_fulfillment.sql` — 발주·입고·검수·송장·반품.
4. 기존 `wanted_lists`, `revisions` 외래키·권한 테스트; 인덱스, `NOT NULL`, Check constraints, 중복키 추가.

※ 파일명은 제안. 실제 migration 번호는 해당 시점의 최신 저장소를 확인한 후 결정.

## 8. 백엔드 모듈과 API 계약 초안

### 8.1 코드 구조 제안

```text
apps/web/src/app/
  (site)/get-parts/[id]/page.tsx
  (site)/checkout/[quoteId]/page.tsx
  (site)/orders/page.tsx
  (site)/orders/[id]/page.tsx
  api/commerce/quotes/route.ts
  api/commerce/quotes/[id]/confirm/route.ts
  api/commerce/checkout/route.ts
  api/commerce/payments/confirm/route.ts
  api/commerce/payments/webhook/route.ts
  api/commerce/orders/[id]/route.ts
  api/commerce/orders/[id]/cancel/route.ts
  api/commerce/orders/[id]/returns/route.ts
  ops/... (staff-only)
apps/api/src/lib/commerce/
  identity.ts       // 번호·색·상태 검증
  suppliers.ts      // 계약된 Feed/수동 확인
  optimizer.ts      // 견적 공급처 배분
  pricing.ts        // 정수원화·고정 견적
  payments.ts       // PG Adapter
  orders.ts         // 상태·수량 불변식
  procurement.ts    // 매입·발주
  fulfillment.ts    // QC·포장·배송
  returns.ts        // 취소·환급
packages/db/       // 신규 테이블 + migration
apps/worker/        // import/feed/confirm/order/reconcile jobs
```

### 8.2 사용자 API (예시)

| Method | Endpoint | 설명 | 주요 검증 |
|---|---|---|---|
| `POST` | `/api/commerce/quotes` | Wanted List 기반 견적 시작 | 본인 목록, 부품 정규화, CSRF |
| `GET` | `/api/commerce/quotes/:id` | 견적 상태·가격·공급 범위 | 견적 소유자 확인 |
| `POST` | `/api/commerce/quotes/:id/confirm` | 수량·공급확약 검증, Firm Quote | 가격 유효기간, unmapped=0 |
| `POST` | `/api/commerce/checkout` | Firm Quote로 임시 주문 생성 | 로그인·주소·금액·유효성 |
| `POST` | `/api/commerce/payments/confirm` | PG 승인 검증 및 주문 Paid | 주문번호, 서버 금액, paymentKey |
| `POST` | `/api/commerce/payments/webhook` | PG 알림 수신 | 서명, eventId 멱등, 후속 재조회 |
| `GET` | `/api/commerce/orders/:id` | 주문 현황·배송·환급 | 구매자 또는 staff 권한 |
| `POST` | `/api/commerce/orders/:id/cancel` | 취소 신청 | 사유, 상태·법정 처리 검토 |
| `POST` | `/api/commerce/orders/:id/returns` | 반품·누락 신청 | 수령일·증빙·수량 |

### 8.3 운영 API (staff only)

- `POST /api/ops/suppliers/:id/import-offers`: 허가된 API/CSV 등록, 파일 무결성·매핑 확인.
- `POST /api/ops/quotes/:id/approve`: 외부 실제 수량/금액/납기 확인 증빙 요구.
- `POST /api/ops/procure/:id/place`: 주문 승인 후 공급처 발주 (idempotency 필수).
- `POST /api/ops/receiving/:id/inspect`: 검수 결과, 결품·불량·대체 금지.
- `POST /api/ops/shipments/:id/dispatch`: 검수 완료 수량만 송장 발행.
- `POST /api/ops/refunds/:id/process`: 승인된 원금 기준 환불 + PG 상태 검증.
- `GET /api/ops/reconciliation`: PG 승인/환불/매입/배송·주문 대조.

### 8.4 예시 견적 응답

```json
{
  "quoteId": "uuid",
  "status": "firm",
  "currency": "KRW",
  "totalKrw": 45000,
  "expiresAt": "2026-11-29T09:00:00+09:00",
  "seller": "LEFA",
  "fulfillmentMode": "consolidated",
  "source": {"projectId": "uuid", "revisionId": "uuid", "wantedListId": "uuid"},
  "lines": [
    {"ldrawPart": "3001", "ldrawColor": 4, "condition": "new", "authenticity": "lego_original", "qty": 12, "unitPriceKrw": 190}
  ],
  "shippingKrw": 3000,
  "deliveryEstimate": {"earliest": "2026-12-02", "latest": "2026-12-09"},
  "termsVersion": "parts-sale-v1"
}
```

*숫자·날짜는 예시일 뿐 실제 상품 견적이나 배송 약속이 아님.*

## 9. PG 통합 설계 (토스페이먼츠는 구현 후보)

### 9.1 주문서형 결제 흐름

```mermaid
sequenceDiagram
 participant U as Buyer
 participant W as LEFA Web
 participant S as LEFA Server
 participant PG as PG
 participant DB as Postgres
 U->>W: firm quote 확인
 W->>S: checkout 시작
 S->>DB: awaiting_payment 주문+금액 스냅샷
 S-->>W: orderNo, amount, 결제 파라미터
 W->>PG: SDK requestPayment
 PG-->>W: 인증 결과(paymentKey, orderId, amount)
 W->>S: confirm 요청
 S->>DB: orderNo+금액+계정+만료 검증
 S->>PG: 서버키로 승인 확인(멱등키)
 PG-->>S: approved amount/status
 S->>DB: payment_event + paid (트랜잭션)
 S-->>U: 주문번호 · 결제 완료
 S->>DB: 발주 Job enqueue (outbox 기반)
```

- SDK와 서버 API는 공식 제공 기능·계약·키 종류에 맞춰 구현. **클라이언트 `amount`를 신뢰하지 말고 서버의 Order.totalKrw와 반드시 대조**.
- 승인 후 DB 쓰기에 실패하면 PG 거래 조회로 복구할 수 있게 **재조회·대사 job** 마련.
- `paymentKey`, 결제 승인 상태, amount, orderId 확인; Secret Key는 서버 환경변수에만 둠.
- `Idempotency-Key` 및 payment/order 단위 unique constraints로 중복 승인·환불 방지.
- 웹훅은 공식 서명 검증, event id 중복 검사, PG 조회로 상태 보정. 웹훅 전달 여부만으로 확정 금액을 변경하지 않는다.
- 초기 결제 수단은 카드/간편결제 우선. 가상계좌는 입금 완료 시점이 다른 비동기 결제이므로 별도 흐름 완성 뒤 활성화.
- **PG 계약 조건이 주문 후 조달·배송 리드타임·실물 사입 모델을 허용하는지 사전 협의**. 지급 주기와 환불 재원도 확인.

### 9.2 주문·결제 동시성 문제

- **이중 클릭**: 고객이 같은 quote로 `checkout`을 여러 번 요청해도 재사용 가능한 활성 order 반환.
- **동시 재고 사용**: LEFA 자사재고는 DB 예약/락. 공급처는 실제 예약 API 또는 사람이 확약한 물량만 사용.
- **견적 기한 경과**: PG 창을 띄운 상태에서 만료되면 서버 승인 전 재검증/재견적. 외부 결제 승인 후 문제가 발견되면 안전한 취소·환불 복구 경로.
- **발주 중복**: 조달 outbox 이벤트에 `orderId + allocationId` 고정 ID → 공급처별 발주 중복 방지.
- **재시도**: 일시 장애는 지수 백오프, 재시도 횟수 제한, 알림 큐; 결제 상태와 조달 상태를 섞지 않음.

## 10. 발주·입고·검수·배송 (MVP 운영)

### 10.1 조달 (Ops)

1. 신규 `paid` 주문을 운영 보드에 표시.
2. 공급처별 `ProcurementOrder` 생성. 확정된 SKU·단가·수량·입고 예정일 포함.
3. 초기에는 공급업체별 주문서를 PDF/CSV/이메일로 **사람이 보내고 승인 결과를 기록**해도 됨(자동 API는 후속).
4. 공급처의 접수확인/거절/품절/가격변동 기록; 비용 변경이 고객 가격을 바꾸지 않도록 함.
5. 공급처가 다르면 배송일을 다르게 관리, 재조달 시 고객 예상 일정 갱신.

### 10.2 입고 검수

- 발주 품번·색상·상태·정품 여부·수량 비교. 필요 시 사진과 봉투 식별코드 기록.
- 누락/불량은 `receiving_lines`에 증빙과 이슈 기록. 고객과 합의 없이 근접색·호환 브릭으로 대체 금지.
- 동일 주문 100개 가운데 98개만 입고되면 98개만 가용으로 기록; 남은 2개는 미입고로 유지.
- 소형 부품 수량은 두 사람 검수 또는 무게 검증 등 오류 방지 절차 권장(중량 추정만으로 수량 확정 금지).

### 10.3 포장·배송

- 기본은 **LEFA 집하 후 한 번 배송**. 구매자가 주문 단계에서 동의하면 여러 배송으로 나눌 수 있음.
- Packing Slip: Order No, 각 부품/색/수량, 누락 없음 체크, 검수자/포장자.
- 운송사 송장 입력 → 고객 Orders에 배송 추적 링크/출고 시간.
- 주문 품목이 모두 충족되었을 때만 주문 전체를 Delivered/Completed로 처리. 분할 배송이면 패키지별 상태 표시.

### 10.4 결품 분기

1. 공급업체 거절/누락 발견 → 자동으로 주문 `procurement_exception`.
2. LEFA 운영자가 새 합법적 공급처에 동일한 부품 재조달. 가격 증가분은 원칙적으로 LEFA가 부담.
3. 동일부품 조달 불가 시 구매자에게 **취소·전액 환불 또는 고객이 원하는 대안**을 제시. 일부만 사는 선택은 명시적 동의와 정확한 부분환불·배송비 재산정 필요.
4. 정책과 법령상 환급·통지 기한 준수. 주문 지연 상태를 무기한 방치하지 않는다.

## 11. 취소·반품·환불

| 상황 | 설계 방침 |
|---|---|
| 결제 완료, 발주 전 취소 | PG 취소 및 주문 상태·이벤트 기록 |
| 발주 후, 배송 전 취소 요청 | 법정 청약철회 및 반품·공급 취소 가능성을 검토. '사입 완료 = 무조건 환불 불가' 금지 |
| 재고 부족으로 공급 불가 | 즉시 통지 및 법정 기한에 맞춰 환급 조치; 고객 임의 추가 결제 요구 금지 |
| 배송 후 단순 변심 | 법정 철회기간·예외 및 반품 조건에 따라 처리. 단순 변심 비용은 사전 고지·적법 기준 적용 |
| 색상·품번 다름, 누락·불량 | LEFA가 접수하고 교환·환급·재배송 처리 |
| 일부 수량 환불 | 환불 대상 `order_line + qty` 기준 계산. 이미 부분 환불한 수량 중복 환불 방지 |
| PG 취소 실패/타임아웃 | `refund_pending` 유지 + 재조회·재시도·운영 경고. 성공한 척 하지 않음 |

**법률**: 전자상거래법 제15조는 선지급식 통신판매의 공급을 위한 조치와 공급 불가 때의 고지·환급 의무를 규정하고, 제17조는 일반적인 청약철회기간 및 예외를 규정한다. 조달형 상품이라는 이유만으로 소비자 권리를 일괄 배제하지 않는다. 최종 약관/운영 규칙은 법률 검토 후 확정.

## 12. 세무·법무·PG 상용화 게이트

**이 항목이 충족되기 전까지 실결제 활성화 금지.**

- [ ] 판매주체 정식 확정(상호, 사업자등록 상태, 판매자 명의, 사업장·고객센터).
- [ ] 통신판매업 신고 필요 여부 및 신고 완료/면제 확인, 표기의무 검토.
- [ ] 구매안전서비스/선지급식 거래 조건 및 PG 계약 적합성 확인.
- [ ] 결제·환불·장기 조달기간·거래업종에 대한 PG 심사 및 정산 정책 확인.
- [ ] 표시·광고·총액·배송 예상·제조/정품 상태·청약철회 안내·개인정보처리방침.
- [ ] 매입 증빙과 판매 매출의 회계·부가가치세/수입세금 처리, 반품 재고 및 손실 정책.
- [ ] 국내외 공급업체 계약·정품 확인·상표 표시·데이터 이용 허락.
- [ ] 해외 구매를 포함한다면 수입주체, 통관, 관세, KC 등 상품·포장 관련 규제 해당 여부 확인.
- [ ] **KC 안전확인 (어린이제품 안전 특별법) — 출시 차단 요소.** 어린이제품은 "만 13세 이하가 사용하는 물품 또는 그 부분품이나 부속품"(제2조제1호)이고, 완구는 안전확인대상(시행규칙 별표 2, 6번)이다. 사업자는 안전확인 표시가 없는 대상 제품을 판매하거나 판매 목적으로 수입·진열·보관할 수 없고(제24조제1항, 과태료 1천만원 이하 · 판매중지 명령), 판매중개 · 구매·수입대행도 금지된다(제30조, 과태료 500만원 이하). 국내 공급처에서 사도, 고객 대행 구조여도 해당한다. 법령에 있는 면제는 연구·개발 · 수출 · 전시회 목적뿐이고, 중고 · 낱개 부품 · 병행수입 면제는 법령 원문에서 확인되지 않았다(2026-11-29 조사).
  - [ ] 한국제품안전관리원 또는 국가기술표준원 유권해석: 해외 · 국내에서 구한 레고 정품 낱개 부품(신품 · 중고)을 성인 취미 대상으로 판매할 때 안전확인 대상인지, 대상이면 모델을 어떻게 구분하는지(부품 번호마다인지, 재질 · 종류로 묶는지). 모델이 부품 번호마다면 직접판매는 성립하지 않는다.
  - [ ] 대상이면 수입자 안전확인 신고 절차 · 비용 · 기간, 그리고 표시 방법(낱개 부품 · 포장).
  - [ ] "14세 이상 대상"으로 파는 것으로 해당을 벗어날 수 있는지 — 우회로 지적된 방식이라 유권해석 없이 기대지 않는다.
- [ ] **해외 구매 세금 · 통관:** 판매 목적이면 목록통관 · 150달러(미국 200달러) 면세가 아니라 일반수입신고이고 금액과 상관없이 과세된다. 관세사에게 레고 부품의 세번 · 실제 세율(완구 기본 8%, 세번에 따라 WTO 협정세율 0% 가능), 원산지 증빙 없는 경우의 세율, 한-EU FTA 적용 가능성, 소량 상업 수입 절차를 확인한다. 부가세 10%는 매입세액 공제 대상인지 세무 확인. 견적의 "LEFA까지 배송비"에 관부가세를 넣는 운영 규칙도 정한다.
- [ ] **BrickLink에서 사서 되파는 경로(§4.1 S3, 견적 제안):** 이용약관(2025-09-18판)은 되팔기 · 사업자 구매를 막지 않는다. 다만 ① 사이트 데이터를 제3자에게 전달하지 않는다(자기 BrickLink 상점 운영 외) — 시세를 구매자에게 그대로 보여 주지 않는다, ② 17.1은 자동 장치뿐 아니라 "수작업으로 페이지를 모니터링 · 복사"하는 것도 사전 허락 없이 금지한다 — 사지 않을 견적까지 가격을 계속 확인하는 운영은 규모가 커지기 전에 BrickLink에 문의 · 허락을 받는다, ③ 판매자에게 "선물" 표시를 요청하지 않는다(주문 취소 사유). API 약관 원문은 확인하지 못했다(페이지가 열리지 않음).
- [ ] 개인정보 보관·삭제·접근권한, 직송 공급처와의 정보 처리 계약.
- [ ] 고객 문의·배송·반품/환불 수단과 운영 가능한 담당 체계.

> **중요**: 이 문서는 법률 자문이 아니며, 정확한 사업자·세무·수입·PG 조건은 판매 방식과 공급처·상품 구성에 따라 달라짐. 공식 기관/법무·세무 전문가 확인 필요.

## 13. 안전·보안·관측성

### 13.1 권한과 보안

- Customer: 본인 Wanted / Quote / Orders만 접근. `project.viewParts` 접근권한 검증.
- Staff: 주문 접근은 역할 최소화, 대량 환불·공급업체 계좌 변경은 이중 승인 및 로그.
- Supplier: 공급 계약·정보 수신 범위만. 초기에는 자체 계정 없이 Ops가 담당해도 됨.
- PG Secret·공급업체 API Key: 서버 비밀 저장소. 브라우저·로그에 노출 금지.
- 고객 배송지: 전송 TLS, 저장 암호화·민감필드 마스킹, 불필요한 장기 보관 금지.
- 결제 HTTP API: 로그인·CSRF·rate limit·idempotency·RBAC·금액 불변 검증.
- 재고 피드: CSV 포뮬라 인젝션/외부 URL/HTML 차단, 유효성 검사, 승인된 공급처만 읽기.

### 13.2 계측·알림

- `quote_firm_rate`, `quote_to_payment`, `payment_approval_failure`, `procurement_accept_rate`, `missing_line_rate`, `on_time_ship_rate`, `refund_time`, `gross_margin_after_cost`.
- 결제 승인 성공 ↔ 주문 `paid` 미반영, 조달 지연, PG 정산 차이, 미매핑 부품, 품절, 오래된 offer는 경고.
- 공급업체 feed 동기화 시간/실패율, PG 웹훅 지연, 조달 보류 건수 측정.
- 매일 대사 job: PG 승인/취소 ↔ `payment_events` ↔ `customer_orders` ↔ 환불.

## 14. 개발 단계 / 우선순위

| 단계 | 범위 | 고객 가치 | 완료 기준 |
|---|---|---|---|
| **D0 — Foundation** | 직접판매 의사결정 반영, Supplier/Offer/Quote 스키마, 부품 매핑/검증, Ops 기본화면 | 결제 전 정확한 품목 관리 | 미매핑·오래된 가격은 결제 불가 |
| **D1 — Manual Quote MVP** | Wanted → 견적 요청 → 관리자 확정 → 고객 확정 견적, 고정총액, 주소/배송 조건 | 실제로 주문 가능한 가격 제공 | 더미 공급업체로 견적 라이프사이클 E2E |
| **D2 — Single Checkout** | PG 테스트키, 주문·결제·멱등·웹훅·취소/환급, 실패복구 | LEFA에서 한 번 결제 | 카드 승인 1건만 생성, 중복 클릭·실패복구 통과 |
| **D3 — Procurement & Fulfillment** | 내부 공급처 발주, 수동 확인, 입고 QC, 합배송, 주문 타임라인, CS | 조달부터 배송까지 추적 | 2 공급처 → 고객 주문 1건 → 실제 배송 상태 관리 |
| **D4 — Launch Gate** | 사업자/PG·약관·법률, 공급계약, 운영 대사, 경보, CS 리허설 | 안전한 소규모 실판매 | 상용 결제 조건 검토 + 시범 주문·환불 확인 |
| **D5 — Optimization** | 자동 CSV/API 피드, 공급처 수 확장, MILP, 부분 배송, 직송 | 더 싸고 빠른 조달 | 금액·수량·납기·확실성 테스트 및 지표 달성 |

### 14.1 추천 구현 작업 티켓

- `COM-001` 현재 `commerce-ia.md`의 실물 마켓 섹션을 직접판매 결정으로 개정하고, 디지털 판매 모델은 별도 문서.
- `COM-002` `PartKey` 표준화·alias·정품성·색상·상태 타입과 Validator.
- `COM-003` Supplier Feed CSV 수입 및 Offer freshness/verification UI.
- `COM-004` Quote Engine(정수 KRW 가격, 최소주문·배송비, 고정 견적, versioning).
- `COM-005` Wanted List → Quote Request 화면, 품번 확인, 일부 구매 동의.
- `COM-006` Drizzle migration: Quote / Orders / Payments / Procurement / Shipments.
- `COM-007` PG Sandbox API Adapter + 결제 상태기계·멱등 처리.
- `COM-008` OrderDetail UI + 조달 상태 및 고객 알림.
- `COM-009` Ops 구매 발주·검수·포장 UI.
- `COM-010` 취소·반품·부분환불·대사.
- `COM-011` E2E / 장애 복구 / 권한 / 보안 / 주문 중복 테스트.
- `COM-012` 공급업체 계약·PG 상용화·전자상거래법 체크리스트.

### 14.2 GitHub 이슈 분할 제안

```text
EPIC: PARTS-DIRECT-RETAIL
  A. identity-and-catalog
  B. supplier-adapters-and-ops
  C. quote-engine-and-ui
  D. checkout-and-payments
  E. procurement-and-qc
  F. shipping-and-order-tracking
  G. returns-and-refunds
  H. legal-compliance-and-launch
```

## 15. 검증 시나리오 / Acceptance Criteria

| ID | 시나리오 | 통과 기준 |
|---|---|---|
| T01 | MOC 200부품, 내 부품 40개 | 부족 수량만 견적에 포함, 동일품/색만 차감 |
| T02 | `needsCheck` 포함 | 해당 줄 구매 막음, 사용자가 정확한 제품 선택 가능 |
| T03 | 공급처 A 30개/B 70개 | 고객 주문 100개 1건, 내부 발주 2건으로 배분 |
| T04 | 공급처 A 재고가 29개로 변경 | Firm Quote 발행 전 재검증, 불확실하면 견적 요청 상태 |
| T05 | 견적 확정 후 공급가 상승 | 고객 결제금액 자동 증액 없음 |
| T06 | 고객 Checkout 빠른 3회 클릭 | 결제 승인·고객 주문 1건만 확정 |
| T07 | PG 성공, DB 기록 장애 | 재조회·대사로 복구; 누락된 돈·주문 없음 |
| T08 | 동일 PG 웹훅 5회 수신 | `payment_events` 1건 논리 처리, 발주 중복 없음 |
| T09 | 공급처 배송 98/100 | 검수에 98·결품 2, 고객 주문 '완료' 금지 |
| T10 | 고객 거절한 대체품 | 자동 대체·출고 불가 |
| T11 | 공급처 하나 완전 결품 | 대체 조달/취소·환불 경로와 고객 고지 작동 |
| T12 | 부분환불 재요청 | 동일 주문라인/수량 2회 환급 불가 |
| T13 | 다른 사용자 Order ID 접근 | 403/404, 주소·전화 노출 없음 |
| T14 | 한 주문이 2개 박스로 출고 | 운송장·배송 완료 상태가 각 박스별로 표시 |
| T15 | 배송 후 My Parts 추가 | 실제 수령·확인한 수량만 한 번 더해짐 |
| T16 | 창작자가 모델 업데이트 | 과거 주문 BOM/금액/품목 불변 |
| T17 | 이미 만료된 Offer | Firm Quote 불가, 정확한 오류 안내 |
| T18 | 운영자가 잘못 입고한 품번 | QC에서 차단, 출고 불가 |
| T19 | 장기간 배송 지연 | 알림·CS·취소/환급 지원, 기한 관리 |
| T20 | 앱/worker 재시작 중 발주 | outbox 재처리해도 공급처 발주 1회 |

## 16. 운영 정책 초안 (확정 필요)

| 정책 | 시작 제안 | 이유 |
|---|---|---|
| 판매 범위 | 한국 국내 배송만 | 통관·환율·CS 제약을 먼저 줄임 |
| 부품 품질 | 정품 / 신품 우선, 중고는 명시적 선택 | 예측 가능한 품질 |
| 공급사 | 실제 계약 또는 서면 거래조건 확정된 2~3곳 | 공급 안정성 |
| 조달 방식 | LEFA 집하·검수·합배송 | 조달처가 달라도 품질 일관성 |
| 견적 방식 | 수동 확정 견적 우선 | 판매 전 재고/가격 리스크 완화 |
| 가격 표시 | 확정 견적에서 총액·운송비·출고 예측 고지 | 결제 후 추가금 분쟁 방지 |
| 상품 교체 | 정확한 동일품 외 대체 불가(예외 고객 사전 동의) | 브릭 호환성·색차 방지 |
| 고객지원 | 주문상세 내 문의·취소·반품 | 일원화 |
| My Parts 자동 반영 | 기본 '수령 후 추가' 버튼 | 실제 수령과 구매를 구분 |

## 17. 리스크와 완화

| 위험 | 발생 방식 | 대응 |
|---|---|---|
| 마진 역전 | 구매 후 공급가 상승·배송비 과다 | 견적 단가 확정, 완충비, 적자 알림, 한도 |
| 조달 실패 | 판매처가 재고를 보장하지 않음 | 확인된 공급처 사용, 수동 견적, 즉시 대체·환급 |
| 유사 부품 오배송 | 번호/색 매핑 오류 | 강한 PartKey, QC, 대체 승인 필요 |
| 배송 지연 | 여러 공급처 입고일 다름 | 집하형 예상 범위, 진행 상황 고지 |
| 중복 결제/환불 | 네트워크 재시도 | 멱등키, 웹훅 로그, PG 대사 |
| 법적 책임 누락 | 구매대행처럼 표기해 판매자 책임 회피 | LEFA 직접판매자 표시, 법정 권리 안내 |
| 운영 부담 | 소량 SKU 수천 개, 검수 시간 증가 | 최소 주문 가치·SKU 상한, 자동분류, 포장 체계 |
| 데이터 이용 위반 | 미허가 공급처 API/스크래핑 | 제휴 계약 우선, 허용 범위 기록 |
| 개인정보 유출 | 배송지 과도한 공유 | 집하형 우선, 암호화, 권한 제한 |
| 돈 흐름 부족 | PG 정산보다 공급처 선결제 빠름 | 운전자금·현금흐름 시뮬레이션, 주문 한도 |

## 18. 직접판매를 시작하기 전 미결정 사항

- [ ] **LEFA 명의 판매주체**(개인/법인), 사업자/PG 심사·정산계좌.
- [ ] 초기 2~3개 국내 부품 공급업체의 계약 가능 여부와 제공 데이터 형태.
- [ ] 공정한 정품·중고·호환품 판매 정책 및 표시 규칙.
- [ ] 1차 주문의 최소/최대 금액, 최대 SKU 종류와 부품 수, 입고·검수 리드타임.
- [ ] 직접 배송 / 합배송의 운영 가능 여부, 포장·반품 주소.
- [ ] 확정 견적 유효기간과 내부 공급확약/예약 방식.
- [ ] 초기 결제수단과 취소·부분환불 제공 범위 (PG 심사 내용).
- [ ] 디지털 설명서 판매를 LEFA 직접판매로 할지, 창작자 판매·플랫폼 중개로 할지(별도 의사결정).

## 19. 참고 링크 (2026-11-28 확인)

### 내부 코드
- LEFA 저장소: https://github.com/LEFA-org/lefa
- Litor 저장소: https://github.com/LEFA-org/litor
- 현재 Commerce IA: https://github.com/LEFA-org/lefa/blob/main/docs/commerce-ia.md
- 현재 DB: https://github.com/LEFA-org/lefa/blob/main/packages/db/src/schema.ts
- 현재 Build This: https://github.com/LEFA-org/lefa/blob/main/apps/web/src/components/parts/BuildThis.tsx
- 현재 Wanted List: https://github.com/LEFA-org/lefa/blob/main/apps/web/src/app/(site)/library/wanted/%5Bid%5D/page.tsx
- BOM/Compare: https://github.com/LEFA-org/lefa/blob/main/apps/api/src/lib/parts/compare.ts

### 외부 공식 근거
- 전자상거래법 제13조(판매자·거래조건 고지): https://www.law.go.kr/LSW/lsLinkCommonInfo.do?lsJoLnkSeq=1034118649
- 전자상거래법 제15조(공급·공급 곤란 시 조치): https://www.law.go.kr/lsLinkCommonInfo.do?lsJoLnkSeq=1029561795
- 전자상거래법 제17조(청약철회): https://www.law.go.kr/lsLinkCommonInfo.do?chrClsCd=010202&lsJoLnkSeq=1027063337
- 전자상거래법 제24조(구매안전): https://www.law.go.kr/LSW/lsLinkCommonInfo.do?lsJoLnkSeq=1031806415
- 정부24 통신판매업 신고: https://www.gov.kr/mw/AA020InfoCappView.do?CappBizCD=11300000006&HighCtg=
- 토스페이먼츠 V2 주문서형 결제: https://docs.tosspayments.com/guides/v2/payment-widget/integration
- 토스페이먼츠 웹훅: https://docs.tosspayments.com/guides/v2/webhook
- 토스페이먼츠 멱등·보안: https://docs.tosspayments.com/reference/using-api/security-trust
- BrickLink API 약관: https://www.bricklink.com/help.asp?helpID=2436

---

## 최종 한 문장

> **LEFA는 한 번의 결제로 MOC에 필요한 부품을 직접 판매하고, 여러 공급처 조달은 내부 업무로 숨기되, 고객에게는 확정 가격·상품 정확성·배송 일정·환불 책임을 투명하게 제공한다.**
