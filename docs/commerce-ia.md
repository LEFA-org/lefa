# LEFA 커머스 IA — 판매 · 마켓

작업 범위: **판매**(디지털 설명서 · 모델 파일)와 **마켓**(만들고 싶은 작품의 부족한 부품을 LEFA 안에서 한 번에 사기).
포즈 분석(WASM)과 설명서 제작 도구는 이 범위에 넣지 않는다.

## 0. 결정
| | 결정 | 이유 |
|---|---|---|
| 판매 대상 | 디지털만 — PDF 설명서, 모델 파일(`.io` `.litor` `.ldr`), 부품 목록 | 배송 · 재고 · 반품이 없다. 예전 S6(실물 키트)은 다시 하지 않는다 |
| 마켓 경험 | 발견 → 보유 부품 차감 → 최저가 조합 → **LEFA 결제 한 번** → 판매처별 배송 추적 → 받으면 내 부품에 반영 | 사용자는 LEFA만 쓴다 |
| LEFA의 위치 | **통신판매중개자**. 상품을 팔지 않는다. 판매자(창작자 · 부품 판매처)가 판다 | 상품 · 배송 책임이 LEFA로 오지 않는다 |
| 돈의 흐름 | PG의 **에스크로 + 지급대행(분할 정산)**. LEFA 계좌에 구매 대금이 머물지 않는다 | 전자금융업 등록 · 대금 보관 위험을 피한다 |
| 첫 시장 | 한국, KRW. UI는 영어 그대로. 통화 · PG는 어댑터 뒤에 | 예전 S5 결정(사업자 · 통신판매업 정보)을 다시 쓴다 |
| 부품 공급 | ① **LEFA 파트너 스토어**(허가된 재고 피드 · API) — LEFA에서 결제 ② 파트너에 없는 부품 — **외부 Wanted List로 넘김**(BrickLink XML 등) | 허가 없는 수집(스크래핑) · 대리 구매를 하지 않는다 |

## 1. 피해를 막는 규칙
사용자 · 판매자 · LEFA 어느 쪽에도 손해가 가지 않게, 화면과 데이터가 이 규칙을 강제한다.

| # | 규칙 | 화면에서 |
|---|---|---|
| G1 | **재고가 확인된 줄만 결제한다.** 결제 직전에 판매처 API로 수량 · 가격을 다시 묻고 15분 동안 잡아 둔다(Hold) | 확인 못 한 줄은 결제에서 빠지고 이유가 보인다 |
| G2 | **못 보낸 줄은 자동 환불.** 판매처가 48시간 안에 주문을 받지 않거나 일부만 보내면 그 줄만 바로 취소 · 환불 | 주문 상세에 줄별 상태 · 환불 금액 |
| G3 | **구매 확정 전엔 판매자에게 정산하지 않는다.** 배송 완료 → 구매자 확정, 아니면 7일 뒤 자동 확정 | 주문 상세의 "Confirm received", 남은 날 |
| G4 | **추정은 추정이라고 쓴다.** 배송비 추정, 가격 확인 시각, 부품 ID 매핑 신뢰도 | 숫자 옆 "est." · "checked 3 min ago" · 확인 필요 표시 |
| G5 | **애매한 부품은 자동으로 사지 않는다.** 매핑이 불확실하거나 대체 색 · 대체 부품이면 사용자가 고른다 | Missing 목록의 "Needs your choice" |
| G6 | **판매자를 밝힌다.** 사업자 판매자는 상호 · 사업자번호 · 통신판매업 번호, LEFA는 중개자임을 고지 | 결제 화면 · 영수증 · 스토어 페이지 |
| G7 | **권리가 확인된 작품만 유료.** 원작 · 공동 창작 · 라이선스 증빙. 공식 세트 복제 · 남의 MOC는 막는다 | 판매 설정의 권리 확인, 막히면 이유 |
| G8 | **디지털 청약철회 제한은 미리 알리고 동의받는다.** 미리보기를 주고, 다운로드 전엔 환불 가능 | 구매 시트의 동의 체크, 미리보기 페이지 |
| G9 | **가격이 바뀌면 결제 전에 다시 보여 준다.** Hold 때 가격이 올랐으면 차액을 보여 주고 다시 동의받는다 | Checkout의 "Prices changed" |
| G10 | **판매자 정산 정보는 PG에만.** LEFA는 마스킹된 참조만 저장 | 판매자 설정 |

## 2. 사이트맵 (IA V3에 더하는 것 · **굵게**)
```
Explore
  Gallery 필터: + **Instructions: Free / Paid**
Project /projects/[id]
  Overview: + **Instructions 상자 (Free · Paid 가격 · Preview · Buy)**
  Parts:    + **Build this 패널 — I have / Missing 전환, "Get missing parts"**
  Instructions(3D 단계): 유료 작품은 미리보기 단계까지만
**Parts /parts**                       부품 검색 · 부품 상세(색별 시세 · 파트너 재고)
**Cart /cart**                         한 장바구니 — 디지털 상품 + 부품(판매처별 묶음)
**Get parts /get-parts/[listId]**      Wanted List → 최저가 조합(시나리오) → Cart
**Checkout /checkout**                 배송지 · 결제 · 판매처별 주문 미리보기 · 고지
**Orders /orders, /orders/[id]**       주문 · 판매처별 배송 · 구매 확정 · 문제 신고
Library
  + **Purchases**                      산 설명서 · 파일 (다운로드)
  + **My parts**                       보유 부품 (가져오기 · 편집 · 받은 주문 자동 반영)
  + **Wanted lists**                   프로젝트에서 만든 목록 · 직접 만든 목록
Studio
  Projects/[id]: + **Sell instructions 섹션 — 파일 · 가격 · 미리보기 · 권리 확인**
  + **Sales**                          판매 설정(판매자 등록) · 판매 내역 · 환불 · 정산
**Store /store** (파트너 스토어 콘솔)   스토어 등록 · 재고 피드 · 받은 주문 · 배송 · 정산
Ops (내부)                             판매자 · 스토어 심사, 권리 심사, 분쟁 중재
```

## 3. 핵심 흐름
**F1 설명서 사기**
Project Overview → Instructions 상자 "Buy ₩4,900" → 구매 시트(미리보기 · 판매자 · 청약철회 제한 동의) → Cart(또는 바로 결제) → Checkout → 완료 → Library › Purchases에서 다운로드.

**F2 이 작품 만들기 (마켓의 중심)**
Project › Parts → Build this: "I have" 기준으로 Missing 계산(My parts 차감)
→ "Get missing parts" → Wanted List 생성 → **최저가 조합**
  - 시나리오: Cheapest total · Fewest stores · Fastest delivery
  - 파트너 스토어로 채울 수 있는 줄 / 없는 줄(외부로 넘김) 분리
  - 줄마다 Needs your choice(대체 색 · 매핑 불확실) 해결
→ Cart(스토어별 묶음, 배송비 · 최소 주문 금액) → Checkout(G1 Hold, G9 가격 변동) → 결제 한 번
→ Orders: 스토어별 하위 주문(접수 → 발송 → 배송 완료) → Confirm received → **My parts에 자동 반영**.
→ 외부로 넘긴 줄: BrickLink Wanted List XML 내려받기 / 복사. 받은 뒤 "Mark as received"로 My parts 반영.

**F3 내 부품 넣기**
Library › My parts → Import: BrickLink XML · Rebrickable CSV · LEFA 프로젝트("I built this") · 직접 추가 → 매핑 확인(불확실한 줄만) → 저장.

**F4 창작자가 설명서 팔기**
Studio › Sales › 판매 시작(본인 · 사업자 정보 · 정산 계좌는 PG 페이지에서 · 약관) → 심사
→ Studio › Project › Sell instructions: 파일 올리기 · 가격 · 미리보기 단계 · 권리 확인(G7) → 공개.

**F5 파트너 스토어**
Store 등록(사업자 · 통신판매업 · 반품지 · 배송 정책 · 정산은 PG) → 심사 → 재고 연결(API / CSV 피드, 주기)
→ 받은 주문: 48시간 안에 수락(G2) → 송장 입력 → 구매 확정 후 정산(G3).

**F6 문제가 생기면**
스토어가 못 보냄 → 그 줄 자동 환불(G2). 잘못 온 부품 · 누락 → Orders › Report a problem(사진 · 줄 선택) → 스토어 응답 3일 → 안 되면 LEFA 중재.

## 4. 화면 목록 (디자인 ID)
| ID | 화면 | 핵심 내용 |
|---|---|---|
| K01 | Project · Instructions 상자 | Free/Paid, 가격, 미리보기, 판매자, "Buy" · "Owned — Download" |
| K02 | 설명서 구매 시트 | 무엇을 받는지(파일 · 단계 수 · 부품 수), 미리보기, 청약철회 제한 동의, Add to cart / Buy now |
| K03 | Project · Parts · Build this | I have / Missing 전환, 보유 차감 결과(have · missing · needs choice), "Get missing parts" |
| K04 | Get parts · 최저가 조합 | 시나리오 3개 비교, 스토어별 묶음, 외부로 넘길 줄, Needs your choice, 가격 확인 시각 |
| K05 | Cart | 디지털 상품 + 스토어별 부품 묶음, 배송비 · 최소 주문, 합계 |
| K06 | Checkout | 배송지, 결제 수단, 스토어별 주문 미리보기, 판매자 고지 · 중개자 고지, Hold 남은 시간, 가격 변동 |
| K07 | Order detail | 하위 주문별 상태 · 송장, 자동 환불된 줄, Confirm received, Report a problem, My parts 반영 |
| K08 | Library · My parts | 보유 부품 표, Import, 프로젝트별 "Can build" 비율 |
| K09 | Library · Purchases | 산 설명서 · 파일, 다운로드, 버전 업데이트 |
| K10 | Studio · Sales 시작(판매자 등록) | 단계: 본인/사업자 → 정산(PG) → 약관 → 심사 중 |
| K11 | Studio · Sell instructions | 파일, 가격, 미리보기 범위, 권리 확인, 판매 상태 |
| K12 | Studio · Sales · 판매 내역 · 정산 | 주문, 환불, 정산 예정 · 완료 |
| K20 | Store · 받은 주문 | 48시간 수락, 송장, 부분 발송 |
| K21 | Store · 재고 연결 | API / 피드 상태, 마지막 동기화, 매핑 오류 |

디자인: Figma `mypj_v2 › product › lefa` 섹션의 "Commerce · sell + market (K)" 줄(다크 블록 맨 아래, 같은 높이 오른쪽에 라이트).
- 1줄: K01 · K02 · K03 · K04 · K05 · K06 · K07 · K10
- 2줄: K08 · K09 · K11 · K12 · K20 · K21
- 3줄(모바일): KM01 Build this · KM02 Get missing parts · KM03 Checkout · KM04 Order · KM05 Buy sheet

## 5. 데이터 (스케치)
```
PartIdentity(id, ldraw, bricklink, rebrickable)   ColorIdentity(id, ldraw, bricklink, rebrickable)
PartAlias(source, external_id → part_id, confidence)
Inventory(user, part, color, qty, condition)       WantedList(id, owner, project?, revision?)  WantedLine(list, part, color, qty, choice?)
Store(id, business, verified, shipping_policy, feed_kind, last_sync)   Offer(store, part, color, qty, condition, unit_price, checked_at)
Product(id, project, kind=instructions|model|parts_list, files, price, preview_steps, rights_state)
Cart(user) CartLine(kind=product|offer, ref, qty)
Order(id, buyer, total, pg_payment)  SubOrder(order, seller_kind=creator|store, seller, state, shipping, tracking, escrow_state)
OrderLine(sub_order, ref, qty, unit_price, state=held|confirmed|refunded|shipped|received)
Entitlement(user, product, granted_at, downloaded_at)   Hold(offer, qty, expires_at)
Ledger(append-only) Payout(seller, amount, pg_ref)   Dispute(sub_order, lines, state)
```
상태 · 금액 규칙은 예전 S5(`legacy-s7`의 `0009_creator_commerce.sql` — 정수 금액, 멱등 결제 이벤트, 원장, 판매 게이트)를 따른다.

## 6. 순서
| 단계 | 내용 | 돈이 움직이나 |
|---|---|---|
| M0 | 부품 ID 매핑 · My parts · Build this · Wanted List · 외부 내보내기 | 아니오 — 위험 없이 바로 쓸모 |
| M1 | 디지털 판매(판매자 등록 · 권리 확인 · 결제 · 다운로드 · 정산) | 예 |
| M2 | 파트너 스토어 · 최저가 조합 · 한 번 결제 · 에스크로 · 자동 환불 | 예 |
| M3 | 가격 알림 · 재고 복구 알림 · Litor 팔레트에 "내 부품만" | 아니오 |

## 6-1. M0 구현 상태 (2026-11-28)
- **카탈로그:** `pnpm parts:catalog`가 LDraw 라이브러리에서 부품 이름 · BrickLink 번호(`!KEYWORDS BrickLink`) · 옮겨진 번호(`~Moved to`) · 색(LDConfig)을 읽어 `.storage/catalog/ldraw.json`에 둔다. 매핑 표를 손으로 만들지 않는다.
- **색:** LDraw ↔ BrickLink 색 번호는 `apps/web/src/lib/parts/colors.ts`(50색). LDConfig의 LEGO 색 번호 주석으로 대조했다 — 179(Silver Flip-flop)를 Flat Silver로 잘못 짝지었던 것을 315로 고쳤다. BrickLink 번호까지 공식으로 맞춰 보려면 `REBRICKABLE_API_KEY=… node scripts/verify-bricklink-colors.mjs`. 표에 없는 색은 내보낼 때 `Check:`.
- **Rebrickable 색:** Rebrickable 번호는 LDraw 코드와 다른 것이 있어(326→330 등) `rebrickable-colors.ts`로 바꾼다(`scripts/gen-rebrickable-colors.mjs`로 colors.csv에서 만든다). 짝이 없는 번호는 확인 필요.
- **내 부품**(Library › My parts): BrickLink XML · Rebrickable CSV 가져오기, 직접 추가, 수량 · 삭제, "I built this". 짝이 확실하지 않은 줄은 Needs a check — 후보를 골라 확정하기 전엔 계산에서 빠진다.
- **Build this**(Project › Parts): 가진 것 · 모자란 것 · 확인할 것, 보기 전환, BrickLink XML 내려받기, Save as Wanted List.
- **Wanted List**(Library › Wanted lists): 줄별 필요 · 받은 수량 · 지금 가진 수량, BrickLink XML · CSV 내보내기, "I got these" → 내 부품에 더한다.
- **부품 페이지** `/parts`: LDraw 번호 · BrickLink 번호 · 이름으로 찾기, 부품 상세(내 부품에 더하기 · Wanted List에 더하기 · BrickLink/Rebrickable 링크), 옛 번호는 새 번호로 안내.
- **Wanted List 줄별 받은 수량:** 늘리면 내 부품에 더하고 줄이면 뺀다.
- **아직:** 내 부품의 프로젝트별 "쓰는 중" 구분, 부품이 어느 프로젝트에 쓰였는지 찾기.

## 7. 열린 질문
- PG: 에스크로 + 지급대행을 함께 주는 곳(토스페이먼츠 등)과 계약 조건, 수수료.
- 파트너 스토어 첫 후보와 재고 API 형태. BrickLink · BrickOwl의 API 약관에서 가격 조회 · 연동이 어디까지 허용되는지 법무 확인.
- 디지털 상품 가격 하한 · 상한, 플랫폼 수수료(예전 안: 15% + PG 3.3%).
