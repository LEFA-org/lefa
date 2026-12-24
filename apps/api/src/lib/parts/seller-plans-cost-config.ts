// 구매 계획 비용 모델(배송 · 결제 수수료 · 세금)의 설정표. 숫자의 근거: ~/Downloads/LEFA-세금-배송-수수료-실값.md (조사일 2026-12-24, 환율 ECB 2026-12-23).
// 값마다 출처 한 줄과 상태를 적었다 — verified = 원문을 직접 열어 확인, partial = 검색 요약 · 2차 자료, unverified = 확인하지 못한 추정, assumption = 가정.
// 틀린 숫자를 비용처럼 보이면 신뢰 문제라 화면은 "참고"로만 쓴다. unverified 값은 바뀔 수 있다.

export type ParcelModel = 'perSeller' | 'consolidated';
/** verified = 원문 확인, partial = 2차 자료, unverified = 확인하지 못한 추정(다른 경로 값을 빌린 것 포함) */
export type Verified = 'verified' | 'partial' | 'unverified';

/** 판매자가 견적을 주지 않을 때 쓰는 추정 경로 하나 (판매자 국가 > 도착국, 소포 1개). 금액은 USD: base + per100g × (무게 g / 100), maxG 이하에서만 */
export type ShipRoute = { base: number; per100g: number; maxG: number; verified: Verified; basis: string };

export type CostConfig = {
  /** 소포 모델. perSeller = 판매자마다 도착국으로 직접 발송(합산 안 됨), consolidated = 배송대행 합배송(문턱을 모든 판매자 부품 합에 한 번) */
  parcelModel: ParcelModel;
  paymentFee: {
    /** 결제액 × 이 비율(부품 + 채움 + 배송). 판매자 통화와 구매자 결제 통화가 다를 때만. BrickLink가 구매자에게 받는 수수료는 없다(verified, https://www.bricklink.com/help.asp?helpID=38).
     *  3%는 카드 해외결제 약 1.2~1.3%(partial)와 PayPal 환전 3~4%(partial)의 중간 가정(assumption) */
    rate: number;
    /** rate가 어떤 값인가: 'assumption' = 가정(위 설명), 'verified' = 확인된 값. 화면은 assumption이면 "가정"으로 표시한다 */
    basis: 'assumption' | 'verified';
    /** 주문(판매자)마다 붙는 고정액, USD. 구매자 쪽 고정 수수료는 찾지 못했다(0) */
    fixedPerOrderUsd: number;
    /** true면 판매자 통화 = 결제(계획) 통화인 주문은 수수료 0. 판매자의 통화는 알 수 없어 판매자 국가의 통용 통화로 어림한다(assumption) */
    onlyWhenCurrencyDiffers: boolean;
    /** 판매자 국가 → 통용 통화. 목록에 없는 나라는 통화가 다르다고 보고 수수료를 붙인다(보수적) */
    homeCurrency: Record<string, string>;
  };
  /** 판매자가 실제 견적을 주지 않을 때 쓰는 추정 배송비. 조사일 2026-12-24 */
  shipEstimate: {
    /** 'FROM>TO' → 경로. 27개: verified 5 · partial 2 · unverified 20 (원문 우체국 요금표를 열지 못한 경로는 다른 경로 값을 빌렸다 — 30~50% 높을 수 있어 "대략"으로만 쓴다) */
    routes: Record<string, ShipRoute>;
    /** 주문의 부품 개수를 모르는 옛 입력에서 무게를 모를 때 쓰는 소포 무게(g). 표의 1 kg 지점 (assumption) */
    defaultWeightG: number;
    /** 무게를 모르는 부품의 개당 기본 무게(g) — 레고 부품은 대부분 1~3 g (TBD · unverified). 무게를 아는 부품은 실제 무게를 쓴다 */
    defaultPieceG: number;
    /** 포장 기본 무게(g)를 추정 소포마다 더한다 (TBD · unverified) */
    packagingG: number;
    /** 경로표에 없는 판매자 국가의 대표 경로(지역 매핑): 판매자 국가 → 표에 있는 국가. 이 매핑을 쓰면 shipRoute는 'fallback' (unverified — 같은 지역이면 요금이 비슷하다는 가정) */
    regionRep: Record<string, string>;
    /** 경로가 없거나 무게가 maxG를 넘을 때(문서: 이 경로 값을 쓰지 말고 폴백), USD. 옛 어림값 그대로 — unverified */
    fallbackUsd: number;
  };
  tax: {
    KR: {
      /** 면세 문턱(물품가격 기준), USD. 관세청 2026-01-08 https://m.korea.kr/news/policyNewsView.do?newsId=148957712 — verified(2026-12까지 변경 공지 없음). 하향 논의는 unverified.
       *  비교 금액 = 물품가격(발송국 안의 세금 · 운임 · 보험 포함, 한국으로 오는 국제운송비는 구분되면 제외) — 우리는 부품 금액만 비교한다(verified). 넘으면 공제 없이 전체 과세(verified).
       *  소포별인지 사람별 하루 합산인지는 원문에 없다 → 소포별로 두고 "합산될 수 있음"으로 안내(unverified) */
      dutyFreeUsd: number;
      /** 미국발 목록통관 문턱, USD (관세청 같은 문서의 "미국 200달러", verified). 우편에도 적용되는지는 unverified. 판매자 국가가 US면 적용(원산지 대신 쓰는 근사) */
      dutyFreeUsOriginUsd: number;
      /** 관세율(완구 HS 9503.00-3300) 기본세율 8% — 보수적 값. 같은 줄의 WTO 양허 0%가 실제 부과일 수 있다(대안 0). 출처: 국내관세율 상세목록 2025판을 옮긴 https://seenthis.kr/hscode/1196 — unverified(관세청 원문 열람 실패).
       *  한미 · 한EU FTA 협정세율은 개인 직구에 원산지증명서가 없어 적용 안 한다고 본다(unverified) */
      dutyRate: number;
      /** 부가세율 10% (과세가격 = 물품 + 운임 + 보험 + 관세). 통설, 법령 원문 미확인 — unverified. 개별소비세 · 교육세는 완구에 없다고 본다(2차 자료, unverified) */
      vatRate: number;
    };
    US: {
      /** 소액 면세(de minimis) 중단이라 문턱이 없다: 우편 2026-07-24 · 그 밖 2026-06-24 시행(Federal Register 2026-12669 · 12670, verified). 쪼개도 세금이 줄지 않는다.
       *  판매자 국가 → 추가 관세율(Section 301 강제노동 수입금지 조치, 2026-07-24~, USTR · EY · Global Trade Alert, verified — 12월 현재 변경은 "찾지 못함").
       *  판매자 국가를 원산지 대용으로 쓰는 것은 근거가 약하다(독일 판매자가 중국산을 팔면 12.5%) — 그래서 결과의 taxNote는 'estimated_origin'(추정 · 판매자 국가 기준). 목록에 없는 나라는 tax = null("세금 미포함").
       *  과세표준에 배송비(운임)를 넣는 것은 (unverified: 운임 포함 여부) — 코드는 (물품 + 운임)에 곱한다.
       *  CA · MX는 USMCA 요건 물품 면제가 있으나 개인 중고 부품은 증빙이 어려워 적용 안 한다(unverified). CN은 기존 Section 301 완구 +0~7.5%가 겹칠 수 있으나 원문 미확인이라 더하지 않는다(unverified) */
      originRate: Record<string, number>;
      /** 품목 기본세율(HTS 9503.00 MFN Free 0%). USITC 원문 확인 실패 — unverified. 완구 면제(Annex II)도 확인 못 해 적용된다고 가정(unverified) */
      mfnRate: number;
      /** 통관 수수료(소포마다 고정), USD. 우편 통관은 MPF 면제(19 CFR 24.23(c)(1)(v), verified), 수취인이 따로 내는 대행 수수료는 찾지 못했다(unverified) → 0. 주(州) 판매세는 모델링하지 않는다 */
      brokerageFlatUsd: number;
    };
  };
};

export const COST_CONFIG: CostConfig = {
  parcelModel: 'perSeller',
  paymentFee: {
    rate: 0.03, basis: 'assumption', fixedPerOrderUsd: 0, onlyWhenCurrencyDiffers: true,
    homeCurrency: { US: 'USD', DE: 'EUR', FR: 'EUR', NL: 'EUR', FI: 'EUR', GB: 'GBP', JP: 'JPY', KR: 'KRW', CA: 'CAD', AU: 'AUD', MX: 'MXN', CN: 'CNY', HK: 'HKD', TW: 'TWD', PL: 'PLN', CZ: 'CZK', HU: 'HUF', DK: 'DKK' },
  },
  shipEstimate: {
    routes: {
      'US>US': { base: 10.87, per100g: 0.413, maxG: 2268, verified: 'verified', basis: 'USPS Ground Advantage retail zone 5' },
      'US>KR': { base: 26.28, per100g: 2.317, maxG: 1814, verified: 'verified', basis: 'USPS FCPIS price group 18' },
      'KR>US': { base: 3.12, per100g: 1.531, maxG: 2000, verified: 'verified', basis: 'Korea Post K-Packet 고시 2026-46' },
      'DE>KR': { base: 21.35, per100g: 0, maxG: 2000, verified: 'verified', basis: 'DHL Paeckchen M zone 3 EUR19.99 flat <=2kg' },
      'DE>US': { base: 24.55, per100g: 0, maxG: 2000, verified: 'verified', basis: 'DHL Paeckchen M zone 7 EUR22.99 flat <=2kg' },
      'KR>KR': { base: 2.99, per100g: 0, maxG: 3000, verified: 'partial', basis: 'Korea Post registered parcel <=3kg KRW4000 (secondary source 2026-10-30)' },
      'HU>US': { base: 24.55, per100g: 0, maxG: 2000, verified: 'unverified', basis: 'proxy = DE>US flat' },
      'CZ>US': { base: 24.55, per100g: 0, maxG: 2000, verified: 'unverified', basis: 'proxy = DE>US flat' },
      'DK>US': { base: 29.46, per100g: 0, maxG: 2000, verified: 'unverified', basis: 'proxy = DE>US x1.2 (USPS group ratio DK/DE ~1.2)' },
      'FI>US': { base: 29.46, per100g: 0, maxG: 2000, verified: 'unverified', basis: 'proxy = DE>US x1.2' },
      'GB>US': { base: 26.42, per100g: 2.126, maxG: 1814, verified: 'unverified', basis: 'proxy = USPS symmetric US>GB fit' },
      'CA>US': { base: 22.64, per100g: 1.418, maxG: 1814, verified: 'unverified', basis: 'proxy = USPS symmetric US>CA fit' },
      'MX>US': { base: 22.16, per100g: 1.611, maxG: 1814, verified: 'unverified', basis: 'proxy = USPS symmetric US>MX fit' },
      'JP>US': { base: 28.25, per100g: 2.49, maxG: 1814, verified: 'unverified', basis: 'proxy = USPS symmetric US>JP fit' },
      'CN>US': { base: 25.45, per100g: 2.286, maxG: 1814, verified: 'unverified', basis: 'proxy = USPS symmetric US>CN fit' },
      'HK>US': { base: 26.28, per100g: 2.317, maxG: 1814, verified: 'unverified', basis: 'proxy = USPS symmetric US>HK fit' },
      'AU>US': { base: 9.52, per100g: 1.631, maxG: 2000, verified: 'unverified', basis: 'Australia Post Intl Standard zone3 A$39.75(1kg)/A$64.85(2kg), undated table; 2-pt fit' },
      'HU>KR': { base: 21.35, per100g: 0, maxG: 2000, verified: 'unverified', basis: 'proxy = DE>KR flat' },
      'CZ>KR': { base: 21.35, per100g: 0, maxG: 2000, verified: 'unverified', basis: 'proxy = DE>KR flat' },
      'DK>KR': { base: 25.62, per100g: 0, maxG: 2000, verified: 'unverified', basis: 'proxy = DE>KR x1.2' },
      'FI>KR': { base: 25.62, per100g: 0, maxG: 2000, verified: 'unverified', basis: 'proxy = DE>KR x1.2' },
      'GB>KR': { base: 26.28, per100g: 2.317, maxG: 1814, verified: 'unverified', basis: 'proxy = USPS US>KR fit (price into KR from far origin)' },
      'CA>KR': { base: 26.28, per100g: 2.317, maxG: 1814, verified: 'unverified', basis: 'proxy = USPS US>KR fit (price into KR from far origin)' },
      'AU>KR': { base: 26.28, per100g: 2.317, maxG: 1814, verified: 'unverified', basis: 'proxy = USPS US>KR fit (price into KR from far origin)' },
      'JP>KR': { base: 8.81, per100g: 0.406, maxG: 2000, verified: 'partial', basis: 'Japan Post parcel airmail zone1 1kg JPY2050 / 2kg JPY2750 (search snippet), 300g extrapolated' },
      'CN>KR': { base: 3.89, per100g: 0.624, maxG: 2000, verified: 'unverified', basis: 'proxy = K-Packet KR>CN reverse' },
      'HK>KR': { base: 3.45, per100g: 0.554, maxG: 2000, verified: 'unverified', basis: 'proxy = K-Packet KR>HK reverse' },
    },
    defaultWeightG: 1000,
    defaultPieceG: 1.5,
    packagingG: 50,
    // EU · 유럽 → DE, 동아시아 · 동남아 → HK(JP는 표에 있다), 오세아니아 → AU, 북 · 중남미 → CA / MX (모두 unverified)
    regionRep: {
      FR: 'DE', NL: 'DE', PL: 'DE', AT: 'DE', BE: 'DE', ES: 'DE', IT: 'DE', SE: 'DK', NO: 'DK', IE: 'GB', PT: 'DE', GR: 'DE', SK: 'CZ', SI: 'DE', RO: 'HU', BG: 'HU', HR: 'HU', LT: 'DE', LV: 'DE', EE: 'FI', LU: 'DE', CH: 'DE', RS: 'HU', UA: 'DE', TR: 'DE',
      TW: 'HK', SG: 'HK', TH: 'HK', MY: 'HK', PH: 'HK', ID: 'HK', VN: 'HK', IN: 'HK', MO: 'HK',
      NZ: 'AU', BR: 'MX', AR: 'MX', CL: 'MX', CO: 'MX', PE: 'MX',
    },
    fallbackUsd: 30,
  },
  tax: {
    KR: { dutyFreeUsd: 150, dutyFreeUsOriginUsd: 200, dutyRate: 0.08, vatRate: 0.1 },
    US: {
      originRate: { US: 0, DE: 0.1, HU: 0.1, CZ: 0.1, DK: 0.1, FI: 0.1, GB: 0.1, CA: 0.1, MX: 0.1, JP: 0.125, KR: 0.125, CN: 0.125, HK: 0.125, AU: 0.125 },
      mfnRate: 0,
      brokerageFlatUsd: 0,
    },
  },
};

/** 도착국이 이 목록이면 세금을 계산한다. 그 외 도착국은 tax = null("세금 미포함") */
export const TAX_DESTINATIONS = ['KR', 'US'] as const;
