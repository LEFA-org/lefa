// 구매 계획 비용 모델(배송 · 결제 수수료 · 세금)의 설정표. 모두 TBD — 사람이 정하지 않았고, unverified 표시가 있는 값은 원문으로 확인하지 못했다.
// 조사일 2026-12-24 (docs: ~/Downloads/LEFA-3plan-알고리즘-설계.md 3절). 틀린 숫자를 비용처럼 보이면 신뢰 문제라 화면은 "참고"로만 쓴다.

export type ParcelModel = 'perSeller' | 'consolidated';

export type CostConfig = {
  /** 소포 모델. perSeller = 판매자마다 도착국으로 직접 발송(합산 안 됨), consolidated = 배송대행 합배송(문턱을 모든 판매자 부품 합에 한 번) */
  parcelModel: ParcelModel;
  paymentFee: {
    /** 결제액 × 이 비율. 구매자가 내는 해외 결제 · 환전 수수료로 가정. TBD · unverified (카드사 해외 수수료율이 정해지면 바꾼다) */
    rate: number;
    /** 주문(판매자)마다 붙는 고정액, USD. TBD */
    fixedPerOrderUsd: number;
  };
  /** 판매자가 실제 견적을 주지 않을 때 쓰는 추정 배송비 (소포 1개, 판매자 국가 → 도착국). 금액은 USD. TBD — 모두 어림값 */
  shipEstimate: {
    byDest: Record<string, Record<string, number>>;
    /** 도착국 행이 없거나 그 행에 판매자 국가가 없을 때 */
    fallbackUsd: number;
  };
  tax: {
    KR: {
      /** 면세 문턱(물품가격, 배송비 제외), USD, 소포별. 이하면 면세. 관세청 2026-01-08 https://m.korea.kr/news/policyNewsView.do?newsId=148957712 — 소포별/판매자별/일별 구분은 원문에 없다(unverified). 하향 논의가 있어 확정 아님 */
      dutyFreeUsd: number;
      /** 미국발 목록통관 문턱, USD. 특송만(우편은 150)이라는 안내는 비공식(unverified). 판매자 국가가 US면 적용(원산지 대신 쓰는 근사) */
      dutyFreeUsOriginUsd: number;
      /** 관세율(완구 HS 9503). unverified — 기본세율 · 한미 FTA 양허를 확인하지 못했다 */
      dutyRate: number;
      /** 부가세율 (물품 + 운임 + 관세에 부과). 표준세율, 원문 미확인(unverified) */
      vatRate: number;
    };
    US: {
      /** 소액 면세(de minimis)는 중단 상태라 문턱이 없다(CBP 임시 최종규칙 2026-06-24, 원문 미열람 · unverified). 쪼개도 세금이 줄지 않는다.
       *  원산지(판매자 국가 코드) → 추가 관세율. 비어 있으면 그 판매자는 tax = null("세금 미포함"). 나라별 값 · 완구 예외는 unverified라 비워 둔다 */
      originRate: Record<string, number>;
      /** 품목 기본세율(완구 9503). unverified */
      mfnRate: number;
      /** 통관 수수료(소포마다 고정), USD. 슬롯만 — TBD */
      brokerageFlatUsd: number;
    };
  };
};

export const COST_CONFIG: CostConfig = {
  parcelModel: 'perSeller',
  paymentFee: { rate: 0.03, fixedPerOrderUsd: 0 },
  shipEstimate: {
    byDest: {
      KR: { KR: 4, JP: 12, CN: 14, HK: 14, TW: 14, US: 26, CA: 28, GB: 30, DE: 30, FR: 30, NL: 30, PL: 30, DK: 32 },
      US: { US: 6, CA: 14, MX: 14, GB: 28, DE: 28, FR: 28, NL: 28, PL: 28, DK: 30, JP: 26, KR: 26, CN: 24, HK: 24, TW: 24 },
    },
    fallbackUsd: 30,
  },
  tax: {
    KR: { dutyFreeUsd: 150, dutyFreeUsOriginUsd: 200, dutyRate: 0.08, vatRate: 0.1 },
    US: { originRate: {}, mfnRate: 0, brokerageFlatUsd: 0 },
  },
};

/** 도착국이 이 목록이면 세금을 계산한다. 그 외 도착국은 tax = null("세금 미포함") */
export const TAX_DESTINATIONS = ['KR', 'US'] as const;
