# LEFA 커머스 IA — 부품 직접판매 · 디지털 판매

> 2026-11-28 개정. **실물 부품은 LEFA가 직접 판다**(구매자 ↔ LEFA, LEFA ↔ 공급업체). 원본 명세: [`parts-direct-sales-prd.md`](parts-direct-sales-prd.md).
> 이전 판의 "통신판매중개 + 파트너 스토어 + 에스크로 분할정산"은 실물 부품에 대해 **폐기**했다. 디지털 설명서 판매 방식은 별도로 결정한다(§5).

## 0. 결정
| | 결정 |
|---|---|
| 판매자 | **LEFA**. 판매 약관 · 가격 · 배송 · CS · 환불 책임을 LEFA가 진다 |
| 결제 | 구매자는 LEFA 주문서에서 한 번 결제. 공급업체에는 LEFA가 따로 발주 · 지급 |
| 주문 | 고객 주문 1건 → 내부 조달 주문(ProcurementOrder) 여러 건. 고객에게 공급업체를 판매자로 보이지 않는다 |
| 견적 | **수동 확정 견적(MANUAL_FIRM)이 기본** — 견적 요청 → 운영자가 공급 수량 · 원가 확인 → 확정 견적 → 결제 |
| 배송 | LEFA 집하 · 검수 · 합배송이 기본 |
| 공급 | 계약된 공급업체(S1)부터. BrickLink 체크아웃 복제 · 우회, 허가 없는 수집은 하지 않는다 |
| 시장 | 한국 국내 배송, KRW 정수 |
| 상품 | LEGO 정품의 정확한 부품 · 색 · 상태 · 수량. 기본은 신품, 중고는 명시적 선택. 비슷한 부품으로 자동 대체 금지 |
| 실결제 | **출시 게이트(PRD §12)를 통과하기 전까지 막는다.** 지금은 테스트 결제(sandbox)만 |

## 1. 불변식 (PRD §2 요약)
1. 한 번 결제, 고객 주문번호 하나. 2. LEFA가 판매자임을 숨기지 않는다. 3. 확정된 수량 · 가격만 결제. 4. 결제 금액은 고객 동의 없이 늘지 않는다(공급가 상승은 LEFA 부담 또는 무료 취소). 5. 주문 품목은 결제 시점의 스냅샷으로 고정. 6. 같은 부품 · 색 · 상태만 같은 상품 — `needsCheck` 줄은 결제 불가. 7. 확인되지 않은 재고 · 가격을 확정처럼 보이지 않는다(가짜 15분 홀드 없음). 8. 결제 · 환불 · 웹훅은 멱등. 9. 주소는 최소 공유. 10. 금액은 KRW 정수, 원가 항목을 나눠 기록. 11. "샀지만 아직 안 받은 부품"은 내 부품이 아니다. 12. 덜 온 주문을 조용히 완료하지 않는다.

## 2. 사이트맵 (기존 IA V3에 더하는 것)
```
Project › Parts › Build this ……… [Get parts from LEFA]
Library › Wanted lists › 목록 …… [Get parts from LEFA]
/get-parts/[wantedListId]          부품 확인(DC02) → 견적 요청 · 확정 견적(DC03·DC04)
/checkout/[quoteId]                배송지 · 판매자 LEFA 고지 · 결제(DC05)
/orders, /orders/[id]              주문 목록(DC09) · 상세 타임라인(DC06·DC07) · 취소(DC08) · 받은 부품을 내 부품에
/ops (staff 전용)                  견적 검토 · 공급업체 · 공급 제안 · 조달 · 입고 검수 · 배송 · 환불
```
메인 내비게이션은 늘리지 않는다. 계정 메뉴에 Orders 하나, Ops는 staff에게만.

## 3. 화면 (Figma ID)
| ID | 화면 | 상태 |
|---|---|---|
| DC01 | Project Parts의 Get parts | 부족 0 · 확인 필요 있음 · 준비됨 |
| DC02 | 부품 확인 | 모두 확인됨 · 막힘(needsCheck) |
| DC03 | 구매 계획 · 견적 요청 | 요청 전 · 검토 중 |
| DC04 | 견적 | 확정 · 만료 · 부분 공급(동의 필요) |
| DC05 | 결제 | 준비 · 결제 중 · 실패 |
| DC06 · DC07 | 주문 완료 · 주문 상세 | 결제됨 · 조달 중 · 검수 · 배송 · 일부 결품 · 완료 |
| DC08 | 취소 · 환불 | 요청 · 검토 · 완료 |
| DC09 | 주문 목록 | 없음 · 진행 중 · 완료 |
| OPS01 | 공급업체 · 공급 제안 | 확인됨 · 오래됨 · 중지 |
| OPS02 | 견적 검토 | 대기 · 확정 · 거절 |
| OPS03 | 조달 보드 | 작성 · 발주 · 확인 · 실패 |
| OPS04 | 입고 · 검수 | 대기 · 일치 · 부족 |
| OPS05 | 포장 · 배송 | 포장 · 발송 · 배송 완료 |
| OPS06 | 결제 · 환불 대사 | 일치 · 경고 |

이전 판의 K04(최저가 조합) · K05(장바구니) · K06(결제) · K07(주문 상세) · K20 · K21(파트너 스토어)은 이 표로 대체한다.

## 4. 단계
| 단계 | 범위 | 상태 |
|---|---|---|
| M0 | 부품 카탈로그 · 내 부품 · Build this · Wanted List · 내보내기 | 완료 |
| D0 | 공급업체 · 공급 제안 · 견적 스키마, 부품 키 검증, Ops 기본 | 완료 (테스트 모드) |
| D1 | 견적 요청 → 운영자 확정 → 확정 견적 | 완료 (테스트 모드) |
| D2 | 결제(sandbox 어댑터) · 멱등 · 취소/환불 | 완료 (테스트 모드) |
| D3 | 발주 · 입고 검수 · 합배송 · 주문 타임라인 · 받은 부품 반영 | 완료 (테스트 모드) |
| D4 | 출시 게이트: 사업자 · 통신판매 · PG 심사 · 약관 · 공급 계약 · CS | 사업 결정 필요 |
| D5 | 공급 피드 자동화 · 최적화(MILP) · 분할/직송 | 나중 |

## 5. 디지털 설명서 판매 (별도 결정)
K01 · K02 · K09 · K10 · K11 · K12(설명서 판매 · 구매 · 판매자 정산) 디자인은 유지하되, **창작자 판매 + 플랫폼 중개**로 할지 **LEFA 직접판매**로 할지 정하기 전까지 구현하지 않는다. 직접판매 모델을 디지털에 자동으로 넓히지 않는다.

## 6. M0 구현 상태 (2026-11-28)
- **카탈로그:** `pnpm parts:catalog`가 LDraw 라이브러리에서 부품 이름 · BrickLink 번호(`!KEYWORDS BrickLink`) · 옮겨진 번호(`~Moved to`) · 색(LDConfig)을 읽어 `.storage/catalog/ldraw.json`에 둔다.
- **색:** LDraw ↔ BrickLink 색 번호(`apps/api/src/lib/parts/colors.ts`, 50색)는 LDConfig의 LEGO 색 번호로 대조했다. Rebrickable 번호는 `rebrickable-colors.ts`로 바꾼다. 공식 대조: `REBRICKABLE_API_KEY=… node scripts/verify-bricklink-colors.mjs`.
- **내 부품 · Build this · Wanted List · `/parts`** — 가져오기, 직접 추가, 확인 필요 처리, 부족분 계산, BrickLink XML · CSV 내보내기, 줄별 받은 수량.

## 7. D0–D3 구현 상태 (2026-11-28, 테스트 모드)
- **스키마:** `0006_direct_sales` — suppliers · supplier_offers · purchase_quotes(+lines · allocations) · customer_orders(+lines · events) · payments · payment_events · refunds · procurement_orders(+lines) · shipments(+lines). `users.role`(`member` · `staff`).
- **규칙:** `apps/api/src/lib/commerce/` — `allocate.ts`(정확 일치 · 최저가 + 공급처 합치기), `pricing.ts`(마진 35% · 10원 올림 · 배송 3,500원 · 5만원 이상 무료 · 견적 24시간), `service.ts`(상태 전이 · 멱등 · 환불), `payments.ts`(sandbox만. `COMMERCE_LIVE=1`이어도 출시 게이트 전에는 막힌다).
- **화면:** Build this · Wanted List의 *Get parts from Lefa* → `/get-parts/[id]` → `/checkout/[quoteId]` → `/orders/[id]`. 계정 메뉴에 Orders, staff에게 Ops(`/ops/quotes` · `/ops/orders` · `/ops/suppliers`).
- **시드:** `ops@lefa.local`(staff) · 테스트 공급업체 2곳(가짜 데이터).
- **테스트:** `apps/api/test/commerce.test.ts`(배분 · 가격), `commerce.int.test.ts`(lefa_test에서 PRD T02 · T03 · T06 · T08 · T09 · T12 · T13 · T15 · T17 · T20), e2e의 견적 → 결제 → 조달 → 배송 → 내 부품 흐름.
- **Figma:** `lefa` 섹션의 "Parts direct sale (DC · OPS)" 줄 — DC01–DC09 · OPS01–OPS06 · 모바일 DCM01–DCM04, 다크 · 라이트. 마켓 화면(K04–K07 · K20 · K21 · KM02–04)은 지웠다.
- **알림:** 운영자가 견적을 확정하면 `quote_ready`, 거절하면 `quote_rejected` 알림이 구매자에게 간다(같은 트랜잭션, 운영자 메모를 인용). 누르면 `/get-parts/[wantedListId]`.
- **운영 추가:** 다른 공급처로 재발주(`reorderShortfall`), 결제 · 환불 대사(`/ops/payments` — 불일치가 풀리기 전에는 발주를 막는다), 공급업체 추가 · 일시 중지.
- **남은 것:** 출시 게이트(D4).

## 7a. BrickLink 제안 견적 (2026-11-29, 테스트 모드)
계약 공급업체가 아직 없으므로, 운영자가 BrickLink에서 일반 구매자로 사서 LEFA가 되파는 경로(PRD §4.1 S3)를 운영자 손으로 돌린다. **BrickLink API에는 다른 상점의 재고를 찾거나 주문하는 기능이 없다** — 상점 선택 · 주문은 운영자가 BrickLink Easy Buy로 하고, LEFA는 스크래핑하지 않는다.
- **흐름:** 구매자 견적 요청 → 운영자 `/ops/quotes/[id]?mode=bricklink`에서 견적 XML을 BrickLink Wanted List로 올려 제안마다 Easy Buy로 맞춰 본다(전체 국가 · 한국만 · 중고 허용) → 제안마다 장바구니 금액 · LEFA까지 배송비 · 일수, 줄마다 새것/중고/없음을 넣고 보낸다 → 구매자는 `/get-parts/[id]`에서 **Lowest price · Fastest · Used parts OK** 중 하나를 골라 결제 → 결제 뒤 BrickLink 공급처(`suppliers.kind = 'bricklink'`, 하나만) 발주 하나가 생기고, 발주 XML을 받아 BrickLink에서 산 뒤 주문 번호를 적는다. 그 뒤 검수 · 배송은 기존과 같다.
- **가격:** 구매자 부품값 = (장바구니 + 집하 배송) × 1.35, 줄 단가는 BrickLink 시세 × 수량 비율로 나눠 10원 올림(시세가 없으면 계약 공급처 단가, 그것도 없으면 아는 값의 가운데 · 균등). 결제 금액은 줄 합계. 견적 24시간, 그 뒤 가격이 오르면 LEFA 부담.
- **스키마:** `0012_quote_options` — `quote_options` · `quote_option_lines` · `market_prices`, `purchase_quotes.sourcing`, `customer_orders.option_key · lead_days`, `suppliers.kind`.
- **BrickLink API:** 시세(Price Guide)만 읽는다. 키 `BRICKLINK_CONSUMER_KEY · _SECRET · BRICKLINK_TOKEN · _SECRET`(고정 IP 등록)가 없으면 꺼져 있고 시세 없이 동작한다. 실제 키로는 아직 확인하지 않았다.
- **코드:** `lib/commerce/options.ts`(가격 · 도착일), `quote-options.ts`(저장 · 보내기 · 시세), `lib/bricklink.ts`(OAuth 1.0a), `routes/ops-bricklink.ts`(견적 · 발주 XML).
- **Figma:** DC04 Choose an option · Used parts OK, DCM02 Choose an option, OPS02 Quote review · Options.
- **테스트:** `options.test.ts`(가격 · 도착일 · OAuth 서명), `quote-options.int.test.ts`(제안 → 선택 → 결제 → BrickLink 발주), e2e "quote options from BrickLink".
- **확인 결과 (2026-11-29):** BrickLink 이용약관은 되팔기를 막지 않는다(데이터 반출 · 수작업 모니터링 조항은 주의). 판매 목적 수입은 일반수입신고로 관세(완구 기본 8%) · 부가세 10%. **KC 안전확인(어린이제품 안전 특별법)이 직접판매 전체의 출시 차단 요소** — 레고 부품도 대상이고 표시 없이 판매 · 수입 · 구매대행할 수 없다. 자세한 것과 해야 할 확인은 PRD §12 체크리스트.

## 8. 열린 질문 (PRD §18)
- LEFA 판매 주체(개인/법인) · 사업자 · 통신판매업 · PG 심사와 정산 계좌.
- 첫 국내 공급업체 2~3곳과 데이터 형태(CSV · API · 수동 확약).
- 정품 · 중고 · 호환품 정책, 최소 · 최대 주문 금액과 부품 종류 수, 견적 유효기간.
- **KC 안전확인:** 낱개 레고 부품이 안전확인 대상인지, 모델 구분은 어떻게 되는지 — 유권해석이 나오기 전에는 실판매를 열지 않는다 (PRD §12).
- 디지털 설명서를 직접판매로 할지 중개로 할지.
