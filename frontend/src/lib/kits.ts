// S6 Partner Kits wording: kit / instructions-only / parts-only are always told apart.
export const CONTENTS_LABEL = { full_kit: '완성 키트 (부품 + 설명서)', parts_pack: '부품 팩 (설명서 미포함)' } as const;
export const ORIGIN_LABEL = { genuine_lego: '레고 정품 부품', compatible: '호환 부품 (레고 정품 아님)', mixed: '정품·호환 부품 혼합' } as const;
export const SELLER_OF_RECORD_LABEL = { partner: '제휴 판매사가 직접 판매', lefa: 'LEFA가 직접 판매' } as const;
export const SUPPORT_SCOPE_LABEL: Record<string, string> = { partner: '제휴 판매사', lefa: 'LEFA', shared: '제휴 판매사·LEFA 공동' };
export const SHIPMENT_STATE_LABEL: Record<string, string> = {
  preparing: '포장 준비', packed: '포장 완료', shipped: '배송 중', delivered: '배송 완료', returned: '반품됨', cancelled: '취소됨',
};
export const SUPPORT_ISSUE_LABEL: Record<string, string> = {
  missing_part: '부품이 빠졌어요', damaged: '부품이 파손됐어요', wrong_part: '다른 부품이 왔어요', not_delivered: '배송이 안 왔어요', build_error: '조립 중 문제', other: '기타',
};
export const SUPPORT_STATE_LABEL: Record<string, string> = { open: '접수됨', investigating: '확인 중', replacement_sent: '부품 재발송', refunded: '환불', closed: '종료' };
/** Not LEGO-endorsed: the brand is never used as if it were LEFA's (PRD S6 §3). */
export const BRAND_NOTICE = 'LEGO®는 LEGO Group의 상표입니다. 이 키트는 LEGO Group이 만들거나 승인한 상품이 아닙니다.';
